import { normalizePublicServiceName } from "../../../packages/http/public-service-url.ts";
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
  constructor(readonly code: "full" | "name" | "corrupt" | "empty" | "disabled") { super(`equipment-snapshot-${code}`); }
}
export interface EquipmentSnapshotGuards {
  readonly enabled?: () => boolean | Promise<boolean>;
  readonly autoSaveEnabled?: () => boolean | Promise<boolean>;
}
const validName = (name: string) => name.length >= 1 && [...name].length <= 20 && !/[\p{C}\s/\\]/u.test(name);
const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable) : object(value)
  ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, stable(v)])) : value;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");

// Legacy Miao exports can retain an upgraded piece's rolls after its slot is emptied.
// The initial roll count is at most rarity - 1; upgrades add one roll every four levels.
export function isSnapshotGhostArtifact(piece: PanelArtifact | undefined): boolean {
  return !!piece && piece.attrIds.length > Math.max(1, piece.star - 1) + Math.floor(piece.level / 4);
}
export function cleanSnapshotArtifacts(artifacts: PanelAvatar["artis"]): PanelAvatar["artis"] {
  return Object.fromEntries(Object.entries(artifacts).filter(([, piece]) => !isSnapshotGhostArtifact(piece)));
}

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
      artis: Object.fromEntries(Object.entries(cleanSnapshotArtifacts(avatar.artis)).map(([slot, piece]) => [slot, {
        name: piece.name, set: piece.set, level: piece.level, star: piece.star, mainId: piece.mainId,
        attrIds: [...piece.attrIds], scoreReady: piece.scoreReady,
        properties: piece.properties?.map(row => ({ key: row.key, value: row.value, base: row.base, plus: row.plus })),
      }])), _source: avatar._source, _time: avatar._time,
      _talent: avatar._talent, _lotus: avatar._lotus && { sourceName: avatar._source === "customGs" ? normalizePublicServiceName(avatar._lotus.sourceName, "") : undefined,
        properties: avatar._lotus.properties?.map(row =>
        ({ key: row.key, value: row.value, base: row.base, plus: row.plus })) },
    }]));
  return { uid: panel.uid, _profile: panel._profile, _mys: panel._mys, rosterFace: panel.rosterFace, avatars };
}

// Ignore collection timestamps: repeated reads of the same equipment do not use an automatic slot.
export function equipmentSnapshotDigest(panel: PanelSnapshot) {
  return hash(Object.fromEntries(Object.entries(equipmentSnapshotPanel(panel).avatars).map(([id, avatar]) =>
    [id, { ...avatar, _time: undefined, _talent: undefined, _source: undefined,
      _lotus: avatar._lotus && { properties: avatar._lotus.properties } }])));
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
    const hadGhost = Object.values(panel.avatars).some(avatar => Object.values(avatar.artis).some(isSnapshotGhostArtifact));
    const avatars = Object.fromEntries(Object.entries(panel.avatars).map(([id, avatar]) => {
      const saved = object(savedAvatars?.[id]), levels = object(saved?.refreshedTalent);
      const refreshedTalent = levels && Object.fromEntries(talentKeys.flatMap(key => {
        const level = whole(levels[key], 20);
        return level === undefined ? [] : [[key, level]];
      }));
      return [id, { ...avatar, artis: cleanSnapshotArtifacts(avatar.artis), refreshedTalent }];
    }));
    const historical = { ...panel, avatars };
    return { id: row.id, name: row.name, kind: row.kind, createdAt: row.createdAt,
      boundary: row.boundary, digest: hadGhost ? equipmentSnapshotDigest(historical) : row.digest, panel: historical } as EquipmentSnapshot;
  });
}

export function createEquipmentSnapshotStore(directory: string, lock: AcquireRoleArchiveLock, scopedOwner?: ScopedOwner,
  guards: EquipmentSnapshotGuards = {}) {
  const archive = createRoleJsonArchive(join(directory, "equipment-history"), lock, {
    subject: t("panel.snapshot.subject"), lockSuffix: "equipment-snapshots", maxBytes: 64 * 1024 * 1024, rejectNull: true, scopedOwner,
  });
  async function assertEnabled(kind: EquipmentSnapshot["kind"], operation: EquipmentSnapshotGuards) {
    for (const policy of [guards, operation]) {
      if (policy.enabled && await policy.enabled() !== true || kind === "auto" && policy.autoSaveEnabled && await policy.autoSaveEnabled() !== true) {
        throw new EquipmentSnapshotError("disabled");
      }
    }
  }
  function guarded(kind: EquipmentSnapshot["kind"], operation: EquipmentSnapshotGuards, verify: () => Promise<void>) {
    return async () => { await verify(); await assertEnabled(kind, operation); };
  }
  async function save(qq: string, panel: PanelSnapshot, catalog: PanelCatalog, boundary: number, kind: EquipmentSnapshot["kind"],
    name: string, createdAt: number, verify: () => Promise<void>, operation: EquipmentSnapshotGuards = {}) {
      await assertEnabled(kind, operation);
      if (!validName(name)) throw new EquipmentSnapshotError("name");
      const clean = equipmentSnapshotPanel(panel);
      if (!Object.keys(clean.avatars).length) throw new EquipmentSnapshotError("empty");
      const digest = equipmentSnapshotDigest(clean);
      return archive.update<EquipmentSnapshot>({ qq, uid: panel.uid }, guarded(kind, operation, verify), async raw => {
        await assertEnabled(kind, operation);
        const entries = decode(raw, panel.uid, catalog).filter(row => row.boundary === boundary);
        const latestAuto = entries.find(row => row.kind === "auto");
        if (kind === "auto" && latestAuto?.digest === digest) return { result: latestAuto };
        if (kind === "manual" && entries.filter(row => row.kind === "manual").length >= snapshotLimits.manual) throw new EquipmentSnapshotError("full");
        const next = { id: randomUUID(), name, kind, createdAt, boundary, digest, panel: clean } satisfies EquipmentSnapshot;
        let autos = 0;
        const kept = [next, ...entries].filter(row => row.kind === "manual" || ++autos <= snapshotLimits.auto);
        return { document: { version: 1, uid: panel.uid, entries: kept }, result: next };
      });
  }
  return {
    async list(qq: string, uid: string, catalog: PanelCatalog, boundary: number) {
      return decode(await archive.read(qq, uid), uid, catalog).filter(row => row.boundary === boundary);
    },
    save,
    async capture(qq: string, panel: PanelSnapshot, catalog: PanelCatalog, boundary: number, name: string,
      createdAt: number, verify: () => Promise<void>, operation: EquipmentSnapshotGuards = {}): Promise<EquipmentSnapshot | undefined> {
      try { return await save(qq, panel, catalog, boundary, "auto", name, createdAt, verify, operation); }
      catch (error) {
        if (error instanceof EquipmentSnapshotError && error.code === "disabled") return;
        throw error;
      }
    },
    async remove(qq: string, uid: string, catalog: PanelCatalog, boundary: number, ids: readonly string[], verify: () => Promise<void>,
      operation: EquipmentSnapshotGuards = {}) {
      await assertEnabled("manual", operation);
      return archive.update({ qq, uid }, guarded("manual", operation, verify), async raw => {
        await assertEnabled("manual", operation);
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
  return piece && !isSnapshotGhostArtifact(piece) ? hash({ name: piece.name, set: piece.set, level: piece.level, star: piece.star, mainId: piece.mainId,
    attrIds: [...piece.attrIds].sort(), properties: piece.properties?.map(row => ({ key: row.key, value: normalizedNumber(row.value) }))
      .sort((a, b) => a.key.localeCompare(b.key)) }) : undefined;
}
const weaponKey = (avatar: PanelAvatar) => avatar.weapon && hash(avatar.weapon);
const weaponDescription = (avatar: PanelAvatar) => avatar.weapon &&
  `${avatar.weapon.name} · Lv.${avatar.weapon.level ?? "?"} · R${avatar.weapon.affix ?? "?"}`;
const artifactDescription = (piece: PanelArtifact | undefined) => piece && !isSnapshotGhostArtifact(piece) ?
  [`${piece.name} · ${piece.star}★ +${piece.level}`, ...(piece.properties?.map(row =>
    `${propertyLabels[row.key] ?? row.key} ${row.value}`) ?? []), ...(piece.properties?.length ? [] : piece.attrIds)].join(" · ") : undefined;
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
