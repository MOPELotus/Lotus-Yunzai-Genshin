import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { createRoleJsonArchive, type AcquireRoleArchiveLock } from "@lotus-yunzai/storage";
import { createTranslator } from "../../../packages/i18n/index.ts";
import messages from "../i18n/zh-CN.json";
import { object, propertyLabels, readPanel, talentKeys, whole, type PanelArtifact, type PanelAvatar, type PanelCatalog, type PanelSnapshot } from "./model.ts";
import { readTravelerEnhancedProudSkills } from "./enhanced-passives.ts";

type ScopedOwner = NonNullable<Parameters<typeof createRoleJsonArchive>[2]>["scopedOwner"];
const t = createTranslator("genshin", messages.messages);
export const snapshotLimits = { manual: 50, auto: 5 } as const;
export interface EquipmentSnapshot {
  readonly id: string;
  readonly name: string;
  readonly kind: keyof typeof snapshotLimits;
  readonly createdAt: number;
  readonly boundary: number;
  readonly digest: string;
  readonly panel: PanelSnapshot;
}

export class EquipmentSnapshotError extends Error {
  constructor(readonly code: "full" | "name" | "corrupt" | "empty") { super(`equipment-snapshot-${code}`); }
}
const validName = (name: string) => name.length >= 1 && [...name].length <= 20 && !/[\p{C}\s/\\]/u.test(name);
const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable) : object(value)
  ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, stable(v)])) : value;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");

/** Only persist the normalized panel fields; request objects and credentials never enter the history. */
export function equipmentSnapshotPanel(panel: PanelSnapshot): PanelSnapshot {
  const avatars = Object.fromEntries(Object.entries(panel.avatars).filter(([, avatar]) =>
    !["change", "customize", "share"].includes(avatar._source)).map(([id, avatar]) => [id, {
      id: avatar.id, name: avatar.name, elem: avatar.elem, level: avatar.level, star: avatar.star,
      fetter: avatar.fetter, promote: avatar.promote, costume: avatar.costume, cons: avatar.cons,
      talent: { ...avatar.talent }, refreshedTalent: avatar.refreshedTalent && { ...avatar.refreshedTalent },
      enhancedProudSkillList: readTravelerEnhancedProudSkills(avatar.id, avatar.enhancedProudSkillList),
      weapon: avatar.weapon && { name: avatar.weapon.name, level: avatar.weapon.level,
        promote: avatar.weapon.promote, affix: avatar.weapon.affix },
      artis: Object.fromEntries(Object.entries(avatar.artis).map(([slot, piece]) => [slot, {
        name: piece.name, set: piece.set, level: piece.level, star: piece.star, mainId: piece.mainId,
        attrIds: [...piece.attrIds], scoreReady: piece.scoreReady,
        properties: piece.properties?.map(row => ({ key: row.key, value: row.value, base: row.base, plus: row.plus })),
      }])), _source: avatar._source, _time: avatar._time,
      _talent: avatar._talent, _lotus: avatar._lotus && { properties: avatar._lotus.properties?.map(row =>
        ({ key: row.key, value: row.value, base: row.base, plus: row.plus })) },
    }]));
  return { uid: panel.uid, _profile: panel._profile, _mys: panel._mys, rosterFace: panel.rosterFace, avatars };
}

// Ignore collection timestamps: repeated reads of the same equipment do not use an automatic slot.
export function equipmentSnapshotDigest(panel: PanelSnapshot) {
  return hash(Object.fromEntries(Object.entries(equipmentSnapshotPanel(panel).avatars).map(([id, avatar]) =>
    [id, { ...avatar, _time: undefined, _talent: undefined, _source: undefined }])));
}

function decode(value: unknown, uid: string, catalog: PanelCatalog): EquipmentSnapshot[] {
  if (value === null) return [];
  const root = object(value);
  if (root?.version !== 1 || root.uid !== uid || !Array.isArray(root.entries) || root.entries.length > 55) throw new EquipmentSnapshotError("corrupt");
  const ids = new Set<string>();
  return root.entries.map(raw => {
    const row = object(raw), panel = readPanel(uid, row?.panel, catalog);
    if (!row || typeof row.id !== "string" || !/^[a-f0-9-]{36}$/u.test(row.id) ||
      typeof row.name !== "string" || !validName(row.name) || (row.kind !== "manual" && row.kind !== "auto") ||
      typeof row.createdAt !== "number" || !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 ||
      typeof row.boundary !== "number" || !Number.isSafeInteger(row.boundary) || row.boundary < 0 ||
      typeof row.digest !== "string" || !/^[a-f0-9]{64}$/u.test(row.digest) || !panel) throw new EquipmentSnapshotError("corrupt");
    if (ids.has(row.id)) throw new EquipmentSnapshotError("corrupt");
    ids.add(row.id);
    const savedAvatars = object(object(row.panel)?.avatars);
    const avatars = Object.fromEntries(Object.entries(panel.avatars).map(([id, avatar]) => {
      const saved = object(savedAvatars?.[id]), levels = object(saved?.refreshedTalent);
      const refreshedTalent = levels && Object.fromEntries(talentKeys.flatMap(key => {
        const level = whole(levels[key], 20);
        return level === undefined ? [] : [[key, level]];
      }));
      return [id, { ...avatar, refreshedTalent }];
    }));
    return { id: row.id, name: row.name, kind: row.kind, createdAt: row.createdAt,
      boundary: row.boundary, digest: row.digest, panel: { ...panel, avatars } } as EquipmentSnapshot;
  });
}

export function createEquipmentSnapshotStore(directory: string, lock: AcquireRoleArchiveLock, scopedOwner?: ScopedOwner) {
  const archive = createRoleJsonArchive(join(directory, "equipment-history"), lock, {
    subject: t("panel.snapshot.subject"), lockSuffix: "equipment-snapshots", maxBytes: 64 * 1024 * 1024, rejectNull: true, scopedOwner,
  });
  return {
    async list(qq: string, uid: string, catalog: PanelCatalog, boundary: number) {
      return decode(await archive.read(qq, uid), uid, catalog).filter(row => row.boundary === boundary);
    },
    async save(qq: string, panel: PanelSnapshot, catalog: PanelCatalog, boundary: number, kind: EquipmentSnapshot["kind"],
      name: string, createdAt: number, verify: () => Promise<void>) {
      if (!validName(name)) throw new EquipmentSnapshotError("name");
      const clean = equipmentSnapshotPanel(panel);
      if (!Object.keys(clean.avatars).length) throw new EquipmentSnapshotError("empty");
      const digest = equipmentSnapshotDigest(clean);
      return archive.update<EquipmentSnapshot>({ qq, uid: panel.uid }, verify, raw => {
        const entries = decode(raw, panel.uid, catalog).filter(row => row.boundary === boundary);
        const latestAuto = entries.find(row => row.kind === "auto");
        if (kind === "auto" && latestAuto?.digest === digest) return { result: latestAuto };
        if (kind === "manual" && entries.filter(row => row.kind === "manual").length >= snapshotLimits.manual) throw new EquipmentSnapshotError("full");
        const next = { id: randomUUID(), name, kind, createdAt, boundary, digest, panel: clean } satisfies EquipmentSnapshot;
        let autos = 0;
        const kept = [next, ...entries].filter(row => row.kind === "manual" || ++autos <= snapshotLimits.auto);
        return { document: { version: 1, uid: panel.uid, entries: kept }, result: next };
      });
    },
    async remove(qq: string, uid: string, catalog: PanelCatalog, boundary: number, ids: readonly string[], verify: () => Promise<void>) {
      return archive.update({ qq, uid }, verify, raw => {
        const entries = decode(raw, uid, catalog).filter(row => row.boundary === boundary);
        const keep = entries.filter(row => !ids.includes(row.id));
        return { document: { version: 1, uid, entries: keep }, result: entries.length - keep.length };
      });
    },
    async clear(qq: string, uid: string, verify: () => Promise<void>) {
      return archive.update({ qq, uid }, verify, () => ({ document: { version: 1, uid, entries: [] }, result: undefined }));
    },
  };
}

const normalizedNumber = (value: string) => {
  const numeric = Number(value.replace(/%$/u, ""));
  return Number.isFinite(numeric) ? `${Math.round(numeric * 1000) / 1000}${value.endsWith("%") ? "%" : ""}` : value;
};
/** Attribute equality is a candidate match, not a unique physical item identity. */
export function equipmentArtifactKey(piece: PanelArtifact | undefined) {
  return piece && hash({ name: piece.name, set: piece.set, level: piece.level, star: piece.star, mainId: piece.mainId,
    attrIds: [...piece.attrIds].sort(), properties: piece.properties?.map(row => ({ key: row.key, value: normalizedNumber(row.value) }))
      .sort((a, b) => a.key.localeCompare(b.key)) });
}
const weaponKey = (avatar: PanelAvatar) => avatar.weapon && hash(avatar.weapon);
const weaponDescription = (avatar: PanelAvatar) => avatar.weapon &&
  `${avatar.weapon.name} · Lv.${avatar.weapon.level ?? "?"} · R${avatar.weapon.affix ?? "?"}`;
const artifactDescription = (piece: PanelArtifact | undefined) => piece &&
  [`${piece.name} · ${piece.star}★ +${piece.level}`, ...(piece.properties?.map(row =>
    `${propertyLabels[row.key] ?? row.key} ${row.value}`) ?? []), ...(piece.properties?.length ? [] : piece.attrIds)].join(" · ");
export interface EquipmentDifference {
  readonly avatar: PanelAvatar;
  readonly slot: "weapon" | "1" | "2" | "3" | "4" | "5";
  readonly before?: string;
  readonly after?: string;
  readonly matchingOwners: readonly string[];
}
export function compareEquipmentSnapshots(before: PanelSnapshot, after: PanelSnapshot): EquipmentDifference[] {
  if (before.uid !== after.uid) throw new TypeError("equipment-snapshot-uid");
  const changes: EquipmentDifference[] = [];
  for (const [id, avatar] of Object.entries(before.avatars)) {
    const current = after.avatars[id];
    if (!current) continue;
    for (const slot of ["weapon", "1", "2", "3", "4", "5"] as const) {
      const from = slot === "weapon" ? weaponKey(avatar) : equipmentArtifactKey(avatar.artis[slot]);
      const to = slot === "weapon" ? weaponKey(current) : equipmentArtifactKey(current.artis[slot]);
      if (from === to) continue;
      const owners = from ? Object.values(after.avatars).filter(row => from === (slot === "weapon" ? weaponKey(row) : equipmentArtifactKey(row.artis[slot])))
        .map(row => row.name) : [];
      changes.push({ avatar, slot, before: slot === "weapon" ? weaponDescription(avatar) : artifactDescription(avatar.artis[slot]),
        after: slot === "weapon" ? weaponDescription(current) : artifactDescription(current.artis[slot]), matchingOwners: owners });
    }
  }
  return changes;
}
