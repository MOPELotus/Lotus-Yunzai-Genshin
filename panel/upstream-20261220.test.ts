import { expect, test } from "bun:test";
import { matchGenshinPanel, type PanelSnapshot } from "./model.ts";
import { buildPanelStatistics, summarizeCharacterGold } from "./statistics.ts";
import { readPanelTheme } from "./theme.ts";
import { readPanelPreset } from "./lolomi/presets.ts";
import { characterRules, usefulAttr } from "./miao/character-artifact-rules.ts";
import { characterDamageRules } from "./miao/damage/character-rules.ts";
import type { RuleContext, RuleBuff } from "./miao/damage/rule-types.ts";
import { resolveCharacterRoles } from "./miao/character-filter.js";
import { scorePanelArtifacts } from "./artifact-score.ts";

const theme = await readPanelTheme();
const original = await readPanelPreset("jx", theme);

test("expanded filters preserve archive/UID grammar and only the planning command adds unowned characters", () => {
  for (const prefix of ["#练度统计", "#角色列表", "#面板练度统计"]) {
    expect(matchGenshinPanel(`${prefix} 冰伤杯 档案2`)).toMatchObject({ profileId: 2, statisticsFilter: { query: "冰伤杯", includeUnowned: false } });
    expect(matchGenshinPanel(`${prefix} 123456789`)).toMatchObject({ uid: "123456789" });
  }
  expect(matchGenshinPanel("#角色 璃月 护盾 档案3")).toMatchObject({ profileId: 3, statisticsFilter: { includeUnowned: true } });
});

test("region exceptions and recommended main affixes use actual metadata, not equipped item names", async () => {
  const liyue = await buildPanelStatistics(original, theme, undefined, false, undefined, { elements: [], query: "璃月 护盾" });
  expect(liyue.some(row => row.avatar.name === "钟离")).toBeTrue();
  expect(liyue.some(row => row.avatar.name === "迪奥娜")).toBeFalse();
  const snezhnaya = await buildPanelStatistics(original, theme, undefined, false, undefined, { elements: [], query: "至冬" });
  expect(snezhnaya.some(row => row.avatar.name === "达达利亚")).toBeTrue();
  const hp = await buildPanelStatistics(original, theme, undefined, false, undefined, { elements: [], query: "生命头" });
  expect(hp.some(row => row.avatar.name === "钟离")).toBeTrue();
});

test("unowned rows remain explicit, deduplicated and outside the gold totals", async () => {
  const zhongli = Object.values(original.avatars).find(avatar => avatar.name === "钟离")!;
  const sparse: PanelSnapshot = { ...original, avatars: { [zhongli.id]: zhongli } };
  const rows = await buildPanelStatistics(sparse, theme, undefined, false, undefined, { elements: [], query: "五星", includeUnowned: true });
  expect(rows.length).toBeGreaterThan(20);
  expect(rows.filter(row => !row.isUnowned)).toHaveLength(1);
  expect(rows.filter(row => [10000117,10000118].includes(row.avatar.id)).length).toBeLessThanOrEqual(1);
  expect(rows.every(row => !row.isUnowned || (!row.weapon && !row.rating && row.avatar.cons === 0))).toBeTrue();
  expect(summarizeCharacterGold(rows)).toEqual(summarizeCharacterGold(rows.filter(row => !row.isUnowned)));
  const owned = await buildPanelStatistics(sparse, theme, undefined, false, undefined, { elements: [], query: "五星" });
  expect(owned).toHaveLength(1);
});

test("constellation capabilities use the owned constellation and reset unowned characters to zero", () => {
  const character = { name: "合成角色", detail: { cons: { 2: { desc: ["为队伍中所有角色恢复生命值。"] } } } };
  expect(resolveCharacterRoles({ cons: 1 }, character, {}).survival.has("heal")).toBeFalse();
  expect(resolveCharacterRoles({ cons: 2 }, character, {}).survival.has("heal")).toBeTrue();
  expect(resolveCharacterRoles({ cons: 6, isUnowned: true }, character, {}).survival.has("heal")).toBeFalse();
});

test("Anastasya talent uses four crit stacks and independently counts cryo/electro teammates", () => {
  const buff = characterDamageRules["安娜丝塔夏"]!().buffs![0] as RuleBuff;
  const evaluate = (key: string, cons: number, params = {}) => (buff.data![key] as (ctx: RuleContext) => number)({ cons, params } as RuleContext);
  expect(evaluate("cdmg", 0)).toBe(48);
  expect(evaluate("atkPct", 0)).toBe(0);
  expect(evaluate("atkPct", 1)).toBe(30);
  expect(evaluate("mastery", 1)).toBe(120);
  expect(evaluate("cdmg", 4)).toBeCloseTo(62.4);
  expect(evaluate("atkPct", 4, { cryoNums: 3, electroNums: 1 })).toBeCloseTo(58.5);
  expect(evaluate("mastery", 4, { cryoNums: 3, electroNums: 1 })).toBe(78);
  expect(usefulAttr["安娜丝塔夏"].recharge).toBe(50);
});

test("Danica scoring changes only at the actual constellation and crit thresholds", () => {
  const score = (cons: number, cpct: number, cdmg: number) => characterRules["达妮卡"]!({
    cons, attr: { cpct, cdmg }, def: (attrWeight: unknown, title: string[]) => ({ attrWeight, title }),
  } as never);
  expect(score(0, 60, 119).attrWeight).toMatchObject({ recharge: 100, cpct: 0, mastery: 0 });
  expect(score(1, 60, 119).attrWeight).toMatchObject({ recharge: 50, cpct: 0 });
  expect(score(1, 60, 120).attrWeight).toMatchObject({ recharge: 50, cpct: 100, cdmg: 100, atk: 75, mastery: 75 });
});

test("Danica can derive scoring attributes without a legacy damage formula or recorded final stats", async () => {
  const avatar = Object.values(original.avatars).find(avatar => avatar.name === "达妮卡")!;
  const result = await scorePanelArtifacts({ ...avatar, _lotus: undefined }, theme);
  expect(result.rating?.total).toBeGreaterThan(0);
  expect(result.missing).toBeUndefined();
  expect(result.rating?.weights.cpct?.weight).toBe(100);
});
