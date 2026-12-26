import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lockFile } from "../../../lib/file-lock.ts";
import { compareEquipmentSnapshots, createEquipmentSnapshotStore, equipmentArtifactKey, equipmentSnapshotDigest, EquipmentSnapshotError } from "./snapshot-store.ts";
import { matchEquipmentSnapshot } from "./snapshot-command.ts";
import type { PanelAvatar, PanelSnapshot, PanelCatalog } from "./model.ts";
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
