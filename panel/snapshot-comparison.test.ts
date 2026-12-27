import { expect, test } from "bun:test";
import type { DamageRow, DamageSummary } from "./damage.ts";
import type { PanelAvatar } from "./model.ts";
import { compareSnapshotAvatars, compareSnapshotDamage, snapshotAttributeValues, snapshotDamageKey } from "./snapshot-comparison.ts";
import { readPanelTheme } from "./theme.ts";

const summary = (rows: readonly DamageRow[], other: Partial<DamageSummary> = {}): DamageSummary => ({
  rows, engine: "unified", enemyLevel: 103, enemyName: "fixture", ruleAuthors: [], ...other,
});
const row = (title: string, average?: number | string, crit?: number | string, other: Partial<DamageRow> = {}): DamageRow =>
  ({ title, average, crit, buffs: [], ...other });

test("snapshot damage compares reordered semantic rows and preserves genuine zero baselines", () => {
  const result = compareSnapshotDamage(summary([row("A", 0, 10), row("B", 20, 40)]), summary([row("B", 25, 30), row("A", 0, 15)]));
  expect(result).toEqual([
    { key: snapshotDamageKey("B", undefined, 0), title: "B", unit: undefined, beforeCrit: 40, afterCrit: 30, critDelta: -10,
      beforeAverage: 20, afterAverage: 25, averageDelta: 5 },
    { key: snapshotDamageKey("A", undefined, 0), title: "A", unit: undefined, beforeCrit: 10, afterCrit: 15, critDelta: 5,
      beforeAverage: 0, afterAverage: 0, averageDelta: 0 },
  ]);
});

test("snapshot damage separates units and repeated titles and omits changed duplicate counts", () => {
  const before = summary([row("same", 10), row("same", 100, undefined, { unit: "%" }), row("same", 20), row("removed", 5)]);
  const after = summary([row("same", 150, undefined, { unit: "%" }), row("same", 15), row("same", 28), row("new", 70)]);
  expect(compareSnapshotDamage(before, after).map(entry => [entry.key, entry.averageDelta])).toEqual([
    [snapshotDamageKey("same", "%", 0), 50], [snapshotDamageKey("same", undefined, 0), 5], [snapshotDamageKey("same", undefined, 1), 8],
  ]);
  expect(compareSnapshotDamage(before, summary([row("same", 500)]))).toEqual([]);
});

test("snapshot damage never assigns numeric changes to unavailable, narrative, nonfinite or absent values", () => {
  const before = summary([row("text", "100%", "old"), row("missing"), row("blocked", 10, 20, { unavailable: true }),
    row("finite", 5, 8), row("overflow", -Number.MAX_VALUE)]);
  const after = summary([row("text", "200%", "new"), row("missing", 10), row("blocked", 15, 30),
    row("finite", Infinity, NaN), row("overflow", Number.MAX_VALUE)]);
  expect(compareSnapshotDamage(before, after)).toEqual([]);
  expect(compareSnapshotDamage(summary([row("part", undefined, 3)]), summary([row("part", 9, 7)])))
    .toEqual([{ key: snapshotDamageKey("part", undefined, 0), title: "part", unit: undefined,
      beforeCrit: 3, afterCrit: 7, critDelta: 4 }]);
});

test("snapshot damage requires the same engine and target settings and isolates constellation rows", () => {
  const before = summary([row("A", 10)], { constellation: [row("A", 100)] });
  const after = summary([row("A", 20)], { constellation: [row("A", 130)] });
  expect(compareSnapshotDamage(before, after).map(entry => [entry.key, entry.averageDelta]))
    .toEqual([[snapshotDamageKey("A", undefined, 0), 10], [snapshotDamageKey("A", undefined, 0, "constellation"), 30]]);
  for (const change of [{ engine: "miao" as const }, { enemyLevel: 104 }, { enemyName: "other" }]) {
    expect(compareSnapshotDamage(before, { ...after, ...change })).toEqual([]);
  }
  expect(compareSnapshotDamage(undefined, after)).toEqual([]);
});

const recordedAvatar: PanelAvatar = { id: 99999999, name: "fixture", elem: "pyro", level: 1,
  talent: {}, artis: {}, _source: "enka", _lotus: { properties: [
    { key: "hp", value: "12,345" }, { key: "atk", value: "1,100.5" }, { key: "mastery", value: "—" },
    { key: "cpct", value: "50％" }, { key: "cdmg", value: "100%" }, { key: "pyro", value: "46.6%" }, { key: "phy", value: "58.3%" },
  ] } };

test("snapshot attribute selection matches visible physical/elemental choices and percent units", () => {
  expect(snapshotAttributeValues(recordedAvatar, undefined)).toEqual({ hp: 12345, atk: 1100.5, cpct: 50, cdmg: 100, dmg: 58.3 });
  expect(snapshotAttributeValues(recordedAvatar, { values: { hp: 15000, atk: 900, dmg: 62, phy: 46, cpct: 0 }, base: {} }))
    .toEqual({ hp: 15000, atk: 900, cpct: 0, cdmg: 100, dmg: 62 });
  expect(snapshotAttributeValues(recordedAvatar, { values: { hp: Infinity, dmg: 20, phy: 65 }, base: {} }).hp).toBeUndefined();
  expect(snapshotAttributeValues(recordedAvatar, { values: { dmg: 20, phy: 65 }, base: {} }).dmg).toBe(65);
});

const theme = await readPanelTheme();
const danica: PanelAvatar = { id: 10000147, name: "达妮卡", elem: "electro", level: 20, promote: 0, cons: 2, _source: "enka",
  talent: { a: 1, e: 1, q: 1 }, weapon: { name: "松籁响起之时", level: 20, promote: 0, affix: 1 },
  artis: { 1: { name: "宗室之花", set: "昔日宗室之仪", mainId: 10001, star: 5, level: 0, attrIds: [] } } };
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

test("real snapshot comparison recalculates both equipment states without changing their archives", async () => {
  const before = freeze(structuredClone(danica));
  const after = freeze({ ...structuredClone(danica), weapon: { ...danica.weapon!, level: 40, promote: 1 } });
  const serialized = JSON.stringify([before, after]);
  const result = await compareSnapshotAvatars(before, after, theme, { enemyLevel: 101 });
  expect(result.enemyLevel).toBe(101);
  expect(result.attributes.find(entry => entry.key === "atk")?.delta).toBeGreaterThan(0);
  expect(result.attributes.find(entry => entry.key === "cpct")?.percent).toBe(true);
  expect(result.damage.length).toBeGreaterThan(0);
  expect(result.damage.some(entry => (entry.averageDelta ?? 0) > 0)).toBe(true);
  expect(JSON.stringify([before, after])).toBe(serialized);
  const identical = await compareSnapshotAvatars(before, before, theme);
  expect(identical.enemyLevel).toBe(103);
  expect((await compareSnapshotAvatars(before, before, theme, { enemyLevel: 104 })).enemyLevel).toBe(104);
  expect(identical.attributes.every(entry => entry.delta === 0)).toBe(true);
  expect(identical.damage.every(entry => entry.averageDelta === undefined || entry.averageDelta === 0)).toBe(true);
  expect(identical.artifactScore).toEqual({ before: 0, after: 0, delta: 0 });
});

test("real artifact totals are scored independently for each archived equipment state", async () => {
  const before: PanelAvatar = { ...danica, id: 10000149, name: "安娜丝塔夏", elem: "cryo", level: 90, promote: 6, cons: 0,
    weapon: { name: "银昼", level: 90, promote: 6, affix: 1 }, artis: { 4: { name: "宗室银瓮", set: "昔日宗室之仪",
      level: 20, star: 5, mainId: 15007, attrIds: ["501201"] } } };
  const after = { ...before, artis: { 4: { ...before.artis["4"]!, attrIds: ["501201", "501224"] } } };
  const result = (await compareSnapshotAvatars(before, after, theme)).artifactScore;
  expect(result?.before).toBeGreaterThan(0);
  expect(result?.after).toBeGreaterThan(result?.before ?? 0);
  expect(result?.delta).toBeCloseTo(result!.after - result!.before, 9);
});

test("missing computed metadata preserves only known recorded attributes and never fabricates scores or damage", async () => {
  const after = { ...recordedAvatar, _lotus: { properties: [{ key: "hp", value: "12,445" }, { key: "cpct", value: "60%" }] } };
  const result = await compareSnapshotAvatars(recordedAvatar, after, theme);
  expect(result.attributes).toEqual([
    { key: "hp", before: 12345, after: 12445, delta: 100, percent: false },
    { key: "cpct", before: 50, after: 60, delta: 10, percent: true },
  ]);
  expect(result.artifactScore).toBeUndefined();
  expect(result.damage).toEqual([]);
});

test("mismatched identities and cancellation stop snapshot calculation before use", async () => {
  await expect(compareSnapshotAvatars(danica, { ...danica, id: danica.id + 1 }, theme)).rejects.toThrow("avatar-mismatch");
  await expect(compareSnapshotAvatars(danica, { ...danica, elem: "pyro" }, theme)).rejects.toThrow("avatar-mismatch");
  const controller = new AbortController(); controller.abort(new Error("snapshot-stopped"));
  await expect(compareSnapshotAvatars(danica, danica, theme, { signal: controller.signal })).rejects.toThrow("snapshot-stopped");
});
