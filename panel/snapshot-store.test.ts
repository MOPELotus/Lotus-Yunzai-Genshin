import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lockFile } from "../../../lib/file-lock.ts";
import { cleanSnapshotArtifacts, compareEquipmentSnapshots, createEquipmentSnapshotStore, equipmentArtifactKey, equipmentSnapshotDigest,
  equipmentSnapshotPanel, isSnapshotGhostArtifact } from "./snapshot-store.ts";
import { matchEquipmentSnapshot } from "./snapshot-command.ts";
import { readPanel, type PanelAvatar, type PanelSnapshot, type PanelCatalog } from "./model.ts";
const uid = "100123456", id = "10000046";
const catalog: PanelCatalog = { characters: {}, artifacts: new Map(), artifactSets: new Map() };
const avatar: PanelAvatar = { id: Number(id), name: "胡桃", level: 90, elem: "pyro", talent: { a: 10, e: 10, q: 10 },
  refreshedTalent: { e: 9 }, weapon: { name: "护摩之杖", level: 90, promote: 6, affix: 1 },
  artis: { "1": { name: "魔女的炎之花", set: "炽烈的炎之魔女", star: 4, level: 16, mainId: 14001, attrIds: ["401021", "401031"],
    properties: [{ key: "cpct", value: "3.1100%" }] } }, _source: "enka", _time: 1000 };
const panel: PanelSnapshot = { uid, _profile: 1000, avatars: { [id]: avatar } };
async function fixture(run: (store: ReturnType<typeof createEquipmentSnapshotStore>, dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "lotus-equipment-snapshot-"));
  try { await run(createEquipmentSnapshotStore(dir, lockFile), dir); }
  finally { await rm(dir, { recursive: true, force: true }); }
}
test("snapshot persists normalized equipment, four-star levels and refreshed talent without request secrets", async () => {
  await fixture(async (store, dir) => {
    const unsafe = { ...panel, cookie: "must-not-save", avatars: { [id]: { ...avatar, secret: "must-not-save" } } };
    const saved = await store.save("42", unsafe, catalog, 0, "manual", "before", 2000, async () => {});
    const rows = await store.list("42", uid, catalog, 0);
    expect(rows[0]?.id).toBe(saved.id);
    expect(rows[0]?.panel.avatars[id]?.artis["1"]?.level).toBe(16);
    expect(rows[0]?.panel.avatars[id]?.refreshedTalent).toEqual({ e: 9 });
    expect(await store.list("43", uid, catalog, 0)).toEqual([]);
    expect(await store.list("42", uid, catalog, 1)).toEqual([]);
    expect(await readFile(join(dir, "equipment-history", "42", `${uid}.json`), "utf8")).not.toContain("must-not-save");
    expect(await store.remove("42", uid, catalog, 0, [saved.id], async () => {})).toBe(1);
    expect(await store.list("42", uid, catalog, 0)).toEqual([]);
  });
});
test("manual and automatic retention use separate limits; unchanged auto deduplicates", async () => {
  await fixture(async store => {
    for (let n = 0; n < 50; n++) await store.save("42", panel, catalog, 0, "manual", `manual-${n}`, 2000 + n, async () => {});
    await expect(store.save("42", panel, catalog, 0, "manual", "overflow", 3000, async () => {})).rejects.toMatchObject({ code: "full" });
    for (let n = 0; n < 7; n++) await store.save("42", { ...panel, avatars: { [id]: { ...avatar, level: 90 + n } } }, catalog, 0, "auto", `auto-${n}`, 3000 + n, async () => {});
    await store.save("42", { ...panel, avatars: { [id]: { ...avatar, level: 96, _time: 9000 } } }, catalog, 0, "auto", "same", 9000, async () => {});
    const rows = await store.list("42", uid, catalog, 0);
    expect(rows.filter(row => row.kind === "manual")).toHaveLength(50);
    expect(rows.filter(row => row.kind === "auto")).toHaveLength(5);
    expect(rows[0]?.name).toBe("auto-6");
    expect(equipmentSnapshotDigest(panel)).toBe(equipmentSnapshotDigest({ ...panel, _profile: 5000, avatars: { [id]: { ...avatar, _time: 6000 } } }));
  });
});
test("revision failure and concurrent writes preserve atomic history", async () => {
  await fixture(async store => {
    let checks = 0;
    await expect(store.save("42", panel, catalog, 0, "manual", "blocked", 2000, async () => { if (++checks >= 3) throw Error("revoked"); })).rejects.toThrow("revoked");
    expect(await store.list("42", uid, catalog, 0)).toEqual([]);
    await Promise.all(Array.from({ length: 5 }, (_, n) => store.save("42", panel, catalog, 0, "manual", `concurrent-${n}`, n, async () => {})));
    expect(await store.list("42", uid, catalog, 0)).toHaveLength(5);
    await store.clear("42", uid, async () => {});
    expect(await store.list("42", uid, catalog, 0)).toEqual([]);
  });
});
test("equipment comparison handles removed slots, stat precision and ambiguous destinations", () => {
  const piece = avatar.artis["1"]!;
  expect(equipmentArtifactKey(piece)).toBe(equipmentArtifactKey({ ...piece, attrIds: [...piece.attrIds].reverse(), properties: [{ key: "cpct", value: "3.11%" }] }));
  const other = { ...avatar, id: 10000077, name: "瑶瑶" };
  const after = { ...panel, avatars: { [id]: { ...avatar, artis: {} }, "10000077": other, "10000078": { ...other, id: 10000078, name: "其他" } } };
  const changes = compareEquipmentSnapshots(panel, after);
  expect(changes).toHaveLength(1);
  expect(changes[0]?.slot).toBe("1");
  expect(changes[0]?.after).toBeUndefined();
  expect(changes[0]?.matchingOwners).toEqual(["瑶瑶", "其他"]);
  expect(changes[0]?.before).toContain("4★ +16");
  expect(() => compareEquipmentSnapshots(panel, { ...panel, uid: "100123457" })).toThrow("equipment-snapshot-uid");
});
test("snapshot grammar is anchored and never accepts UID or unnamed bulk deletion", () => {
  expect(matchEquipmentSnapshot("#保存装备快照 初始 档案2")).toEqual({ kind: "save", name: "初始", profileId: 2 });
  expect(matchEquipmentSnapshot("#原神装备快照")).toMatchObject({ kind: "list" });
  expect(matchEquipmentSnapshot("#装备快照 aaaaaaaa 胡桃圣遗物")).toMatchObject({ kind: "view", mode: "artifacts" });
  expect(matchEquipmentSnapshot("#装备快照对比 aaaaaaaa 当前")).toMatchObject({ kind: "diff", to: undefined });
  for (const input of ["#删除全部装备快照", "#删除装备快照", "#装备快照 100123456", "#装备快照对比 aaaaaaaa extra", "#装备快照 档案0", "#装备快照 档案256"]) expect(matchEquipmentSnapshot(input)).toBeUndefined();
});

test("invalid names, temporary equipment and revoked scopes never enter history", async () => {
  await fixture(async store => {
    await expect(store.save("42", panel, catalog, 0, "manual", "../bad", 1, async () => {})).rejects.toMatchObject({ code: "name" });
    await expect(store.save("42", { ...panel, avatars: { [id]: { ...avatar, _source: "change" } } }, catalog, 0, "manual", "trial", 1, async () => {})).rejects.toMatchObject({ code: "empty" });
  });
  const dir = await mkdtemp(join(tmpdir(), "lotus-equipment-scope-"));
  try {
    const owner = `qqbot_${"a".repeat(64)}`;
    let live = true;
    const store = createEquipmentSnapshotStore(dir, lockFile, { owner, current: () => live });
    await store.save(owner, panel, catalog, 0, "manual", "private", 1, async () => {});
    await expect(store.list("42", uid, catalog, 0)).rejects.toThrow();
    live = false;
    await expect(store.list(owner, uid, catalog, 0)).rejects.toThrow("scoped-archive-revoked");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("snapshot cleanup respects rarity and upgrade roll limits without mutating current artifacts", () => {
  const piece = avatar.artis["1"]!;
  for (const [star, level, count, ghost] of [
    [5, 0, 4, false], [5, 0, 5, true], [4, 0, 3, false], [4, 0, 4, true],
    [4, 16, 7, false], [4, 16, 8, true], [5, 20, 9, false], [5, 20, 10, true],
  ] as const) {
    const artifact = { ...piece, star, level, attrIds: Array(count).fill("501204") };
    expect(isSnapshotGhostArtifact(artifact)).toBe(ghost);
    expect(Object.keys(cleanSnapshotArtifacts({ "1": artifact }))).toEqual(ghost ? [] : ["1"]);
    expect(artifact.attrIds).toHaveLength(count);
  }
  const ghost = { ...piece, star: 5, level: 0, attrIds: Array(9).fill("501204") };
  const current = { ...panel, avatars: { [id]: { ...avatar, artis: { "1": ghost } } } };
  const normalized = equipmentSnapshotPanel(current);
  expect(normalized.avatars[id]?.artis).toEqual({});
  expect(current.avatars[id]?.artis["1"]).toBe(ghost);
});

test("ghost slots compare as empty and cannot become equipment destinations", () => {
  const piece = avatar.artis["1"]!;
  const ghost = { ...piece, star: 5, level: 0, attrIds: Array(9).fill("501204") };
  const empty = { ...panel, avatars: { [id]: { ...avatar, artis: {} } } };
  const stale = { ...panel, avatars: { [id]: { ...avatar, artis: { "1": ghost } } } };
  expect(equipmentArtifactKey(ghost)).toBeUndefined();
  expect(equipmentSnapshotDigest(stale)).toBe(equipmentSnapshotDigest(empty));
  expect(compareEquipmentSnapshots(stale, empty)).toEqual([]);
  expect(compareEquipmentSnapshots(empty, stale)).toEqual([]);
  const removed = compareEquipmentSnapshots(panel, stale);
  expect(removed).toHaveLength(1);
  expect(removed[0]?.before).toContain(piece.name);
  expect(removed[0]?.after).toBeUndefined();
  expect(removed[0]?.matchingOwners).toEqual([]);
  const equipped = compareEquipmentSnapshots(stale, panel);
  expect(equipped[0]?.before).toBeUndefined();
  expect(equipped[0]?.after).toContain(piece.name);
});

test("existing history cleans legacy ghost slots and recomputes its automatic deduplication digest", async () => {
  await fixture(async (store, dir) => {
    const ghost = { ...avatar.artis["1"]!, star: 5, level: 0, attrIds: Array(9).fill("501204") };
    const legacy = readPanel(uid, { ...panel, avatars: { [id]: { ...avatar, artis: { "1": ghost } } } }, catalog)!;
    const entry = await store.save("42", panel, catalog, 0, "auto", "old", 2000, async () => {});
    const path = join(dir, "equipment-history", "42", `${uid}.json`);
    const raw = JSON.parse(await readFile(path, "utf8"));
    raw.entries[0].panel = legacy;
    raw.entries[0].panel.avatars[id].refreshedTalent = { e: 9 };
    raw.entries[0].digest = "0".repeat(64);
    await writeFile(path, JSON.stringify(raw));
    const bytes = await readFile(path, "utf8");
    const rows = await store.list("42", uid, catalog, 0);
    expect(rows[0]?.panel.avatars[id]?.artis).toEqual({});
    expect(rows[0]?.panel.avatars[id]?.refreshedTalent).toEqual({ e: 9 });
    expect(rows[0]?.digest).not.toBe("0".repeat(64));
    expect(await readFile(path, "utf8")).toBe(bytes);
    const cleaned = rows[0]!.panel;
    const same = await store.save("42", cleaned, catalog, 0, "auto", "same", 3000, async () => {});
    expect(same.id).toBe(entry.id);
    expect(await store.list("42", uid, catalog, 0)).toHaveLength(1);
  });
});

test("automatic capture respects independent settings while manual snapshots remain available", async () => {
  await fixture(async (_store, dir) => {
    let enabled = true, automatic = false;
    const store = createEquipmentSnapshotStore(dir, lockFile, undefined,
      { enabled: () => enabled, autoSaveEnabled: () => automatic });
    expect(await store.capture("42", panel, catalog, 0, "off", 2000, async () => {})).toBeUndefined();
    expect(await store.list("42", uid, catalog, 0)).toEqual([]);
    const manual = await store.save("42", panel, catalog, 0, "manual", "manual", 2001, async () => {});
    expect(manual.kind).toBe("manual");
    automatic = true;
    const captures = await Promise.all(Array.from({ length: 4 }, () => store.capture("42", panel, catalog, 0, "auto", 2002, async () => {})));
    expect(new Set(captures.map(row => row!.id)).size).toBe(1);
    expect((await store.list("42", uid, catalog, 0)).filter(row => row.kind === "auto")).toHaveLength(1);
    enabled = false;
    await expect(store.save("42", panel, catalog, 0, "manual", "blocked", 2003, async () => {})).rejects.toMatchObject({ code: "disabled" });
    await expect(store.remove("42", uid, catalog, 0, [manual.id], async () => {})).rejects.toMatchObject({ code: "disabled" });
    await store.clear("42", uid, async () => {});
    expect(await store.list("42", uid, catalog, 0)).toEqual([]);
  });
});

test("capture rechecks the operation gate under the archive lock and preserves history on final revocation", async () => {
  await fixture(async (_store, dir) => {
    let operationEnabled = true, revokeOnLock = true;
    const store = createEquipmentSnapshotStore(dir, async (...args) => {
      const lock = await lockFile(...args);
      if (revokeOnLock) operationEnabled = false;
      return lock;
    });
    expect(await store.capture("42", panel, catalog, 0, "raced", 2000, async () => {}, { enabled: () => operationEnabled })).toBeUndefined();
    expect(await store.list("42", uid, catalog, 0)).toEqual([]);
    revokeOnLock = false;
    operationEnabled = true;
    for (let index = 0; index < 5; index++) {
      await store.capture("42", { ...panel, avatars: { [id]: { ...avatar, level: 90 + index } } }, catalog, 0, `auto-${index}`, 2001 + index, async () => {});
    }
    const file = join(dir, "equipment-history", "42", `${uid}.json`), before = await readFile(file, "utf8");
    let verified = 0;
    expect(await store.capture("42", { ...panel, avatars: { [id]: { ...avatar, level: 99 } } }, catalog, 0, "late", 2010,
      async () => { if (++verified === 3) operationEnabled = false; }, { enabled: () => operationEnabled })).toBeUndefined();
    expect(verified).toBe(3);
    expect(await readFile(file, "utf8")).toBe(before);
    expect((await store.list("42", uid, catalog, 0)).filter(row => row.kind === "auto")).toHaveLength(5);
  });
});
