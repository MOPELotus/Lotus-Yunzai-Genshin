import { beforeAll, expect, test } from "bun:test";
import { estimatePanelDamage, readOriginalPanelNumbers, type DamageEstimate } from "./damage.ts";
import { readPanelPreset } from "./lolomi/presets.ts";
import { buildConstellationChange } from "./equipment-change.ts";
import { readPanelTheme } from "./theme.ts";
import { originalProfileData } from "./original-profile.ts";
import { travelerEnhancedProudSkillIds } from "./traveler-enhanced-rules.ts";
import type { PanelAvatar } from "./model.ts";
import catalog from "../i18n/zh-CN.json";

let theme: Awaited<ReturnType<typeof readPanelTheme>>;
let equipment: PanelAvatar;
beforeAll(async () => {
  theme = await readPanelTheme();
  const preset = await readPanelPreset("jx", theme);
  equipment = Object.values(preset.avatars).find(avatar => avatar.name === "行秋")!;
  expect(equipment?.weapon).toBeDefined();
});
function traveler(element: string, ids: readonly number[] | undefined, id = 10000007): PanelAvatar {
  return { ...equipment, id, name: id === 10000005 ? "空" : "荧", elem: element, level: 90, promote: 6,
    cons: 0, talent: { a: 10, e: 10, q: 10 }, refreshedTalent: undefined, _lotus: undefined,
    _source: "enka", enhancedProudSkillList: ids };
}
function success(result: DamageEstimate) {
  if (!("rows" in result)) throw new Error(result.message);
  return result;
}
const mainLabels = { anemo: "anemoCharged", geo: "geoCharged", electro: "electroCharged", dendro: "dendroCharged",
  hydro: "hydroChargedLow", pyro: "pyroCharged", cryo: "cryoCharged" } as const;
const label = (key: string) => catalog.messages[`panel.traveler-enhanced.${key}` as keyof typeof catalog.messages];

for (const [element, id] of Object.entries(travelerEnhancedProudSkillIds)) {
  test(`real damage inputs activate only the reported ${element} enhancement and retain ordinary calculations`, async () => {
    const active = success(await estimatePanelDamage(traveler(element, [id]), theme, undefined, 90, { includeComparison: false }));
    const expected = label(mainLabels[element as keyof typeof mainLabels]);
    const row = active.rows.find(row => row.title === expected);
    expect(row?.unavailable).toBeUndefined();
    expect(row?.average).toBeGreaterThan(0);
    expect(row?.buffs.some(value => value.includes("15"))).toBe(true);
    expect(row?.buffs.some(value => value.startsWith("触发条件："))).toBe(true);
    expect(row?.buffs.some(value => value === label("attributeAssumptions"))).toBe(true);
    const ordinary = active.rows.filter(row => !row.buffs.some(value => value.startsWith("触发条件：")));
    for (const ids of [undefined, [], [2_000_000_000], [element === "cryo" ? 75101 : 85101]]) {
      const inactive = success(await estimatePanelDamage(traveler(element, ids), theme, undefined, 90, { includeComparison: false }));
      expect(inactive.rows.some(row => row.title === expected)).toBe(false);
      for (const row of ordinary) {
        const previous = inactive.rows.find(value => value.title === row.title);
        expect(previous?.average).toEqual(row.average);
        expect(previous?.crit).toEqual(row.crit);
      }
    }
  });
}

test("Cryo missing unlock data has an available ordinary ranking result and the activated stellar branch stays distinct", async () => {
  for (const ids of [undefined, [], [85101]]) {
    const result = success(await estimatePanelDamage(traveler("cryo", ids), theme, undefined, 90,
      { includeComparison: false, ranking: true }));
    expect(result.rows[result.selected]?.unavailable).toBeUndefined();
    expect(result.rows[result.selected]?.average).toBeGreaterThan(0);
  }
  const result = success(await estimatePanelDamage(traveler("cryo", [85101]), theme, undefined, 90, { includeComparison: false }));
  expect(result.rows.filter(row => row.title.includes("冰凝"))).toHaveLength(3);
  expect(result.rows.find(row => row.title === label("cryoStellarSwirl"))?.average).toBeGreaterThan(0);
});

test("the real calculation path uses distinct male and female charged bases in both engine selections", async () => {
  for (const useMiao of [false, true]) {
    const female = success(await estimatePanelDamage(traveler("electro", [105101]), theme, undefined, 90,
      { includeComparison: false, useMiao }));
    const male = success(await estimatePanelDamage(traveler("electro", [105101], 10000005), theme, undefined, 90,
      { includeComparison: false, useMiao }));
    const title = label("electroCharged");
    const femaleRow = female.rows.find(row => row.title === title)!, maleRow = male.rows.find(row => row.title === title)!;
    expect(femaleRow.average).toBeGreaterThan(Number(maleRow.average));
    const chase = label("electroAftershock");
    expect(female.rows.find(row => row.title === chase)?.average).toEqual(male.rows.find(row => row.title === chase)?.average);
  }
});

test("the ID list adds no inferred resonance or quest attributes and survives a temporary trial", async () => {
  const active = traveler("cryo", [85101]);
  const normal = await readOriginalPanelNumbers(traveler("cryo", []), theme);
  expect(await readOriginalPanelNumbers(active, theme)).toEqual(normal);
  // The production trial pipeline deliberately drops transient recorded properties.
  const change = buildConstellationChange(active, 1, theme);
  if (!("avatar" in change)) throw new Error(change.message);
  const trial = change.avatar;
  expect(trial.enhancedProudSkillList).toEqual([85101]);
  const result = success(await estimatePanelDamage(trial, theme, undefined, 90, { includeComparison: false }));
  expect(result.rows.find(row => row.title === label("cryoCharged"))?.average).toBeGreaterThan(0);
});

test("the shared traveler metadata cannot replace the actual male or female display name", async () => {
  for (const id of [10000005, 10000007]) {
    const avatar = traveler("cryo", [85101], id);
    const profile = await originalProfileData({ uid: "100123456", avatars: { [id]: avatar } }, avatar, theme);
    expect(profile?.data.name).toBe(avatar.name);
    expect(profile?.data.abbr).toBe(avatar.name);
  }
});
