import { expect, spyOn, test } from "bun:test";
import { estimatePanelDamage, type DamageEstimate } from "./damage.ts";
import { characterDamageRules } from "./miao/damage/character-rules.ts";
import { nativeRules } from "./lolomi/sources.ts";
import * as scenes from "./calculation/scenes.ts";
import type { CharacterRule, RuleDetail } from "./miao/damage/rule-types.ts";
import type { PanelAvatar } from "./model.ts";
import { readPanelTheme } from "./theme.ts";

const theme = await readPanelTheme();
const avatar: PanelAvatar = {
  id: 10000147, name: "达妮卡", elem: "electro", level: 20, promote: 0, cons: 6, _source: "enka",
  talent: { a: 1, e: 1, q: 1 }, weapon: { name: "松籁响起之时", level: 20, promote: 0, affix: 1 },
  artis: { 1: { name: "宗室之花", set: "昔日宗室之仪", mainId: 10001, star: 5, level: 0, attrIds: [] } },
};
const createMiao = characterDamageRules["达妮卡"]!;
const loadNative = nativeRules["达妮卡"]!;
function rows(result: DamageEstimate) {
  if (!("rows" in result)) throw new Error(result.message);
  return result;
}
const estimate = (useMiao = false) => estimatePanelDamage(avatar, theme, undefined, 103,
  { useMiao, includeComparison: false }).then(rows);
function secondary(details: readonly RuleDetail[], createdBy = "冰翼") {
  return spyOn(characterDamageRules, "达妮卡").mockImplementation(() => ({ ...createMiao(), details, createdBy }));
}

test("unified damage credits both actual rule contributors while Miao-only results retain their author", async () => {
  const unified = await estimate();
  const miao = await estimate(true);
  expect(unified.engine).toBe("unified");
  expect(unified.rows).toHaveLength(21);
  expect(unified.ruleAuthors).toEqual(["洛洛米", "冰翼"]);
  expect(unified.rows.some(row => row.title === "清扫者站场15秒总伤")).toBe(true);
  expect(miao.engine).toBe("miao");
  expect(miao.rows).toHaveLength(7);
  expect(miao.ruleAuthors).toEqual(["冰翼"]);
  for (const row of miao.rows) {
    expect(unified.rows.find(entry => entry.title === row.title)).toEqual(row);
  }
});

test("the original native author fallback remains when the secondary rule contributes no rows", async () => {
  const spy = secondary([], "unused secondary author");
  try {
    const model = await estimate();
    expect(model.rows).toHaveLength(14);
    expect(model.ruleAuthors).toEqual(["洛洛米"]);
  } finally { spy.mockRestore(); }
});

for (const [name, detail] of [
  ["static", { title: "static fixture", isStatic: true, dmg: () => ({ avg: 1 }) }],
  ["gated", { title: "gated fixture", check: () => false, dmg: () => ({ avg: 1 }) }],
  ["unavailable", { title: "unavailable fixture", dmg: () => ({}) }],
  ["failed", { title: "failed fixture", dmg: () => { throw new Error("fixture failed"); } }],
] as const satisfies readonly (readonly [string, RuleDetail])[]) {
  test(`${name} secondary damage rows do not add an author without a usable result`, async () => {
    const spy = secondary([detail], "unused secondary author");
    try {
      const model = await estimate();
      expect(model.ruleAuthors).toEqual(["洛洛米"]);
      expect(model.rows.filter(row => !row.unavailable)).toHaveLength(14);
    } finally { spy.mockRestore(); }
  });
}

for (const [name, value, average] of [
  ["zero", { avg: 0 }, 0],
  ["percentage", { avg: "0%" }, "0%"],
  ["narrative", { type: "text", avg: "synthetic narrative" }, "synthetic narrative"],
] as const) {
  test(`usable ${name} results credit their author and deduplicate names across contexts`, async () => {
    const spy = secondary([{ title: "contributing fixture", dmg: () => value }], " 冰翼 & 洛洛米 & 冰翼 & 喵喵 ");
    try {
      const model = await estimate();
      expect(model.ruleAuthors).toEqual(["洛洛米", "冰翼"]);
      expect(model.rows.find(row => row.title === "contributing fixture")).toMatchObject({ average });
    } finally { spy.mockRestore(); }
  });
}

test("a secondary scene removed by existing deduplication adds no extra author", async () => {
  const spy = spyOn(scenes, "calculationSceneKey").mockReturnValue("same synthetic scene");
  try {
    const model = await estimate();
    expect(model.rows).toHaveLength(14);
    expect(model.ruleAuthors).toEqual(["洛洛米"]);
  } finally { spy.mockRestore(); }
});

test("filtering all Miao author names retains the original empty-author behavior", async () => {
  const spy = secondary(createMiao().details, " 喵喵 & 喵喵 ");
  try {
    const model = await estimate(true);
    expect(model.rows).toHaveLength(7);
    expect(model.ruleAuthors).toEqual([]);
  } finally { spy.mockRestore(); }
});

test("an unused primary rule is not credited when only its secondary produces displayed results", async () => {
  const spy = spyOn(nativeRules, "达妮卡").mockImplementation(async () => ({
    ...await loadNative() as CharacterRule, details: [], createdBy: "unused primary author",
  }));
  try {
    const model = await estimate();
    expect(model.engine).toBe("unified");
    expect(model.rows).toHaveLength(7);
    expect(model.ruleAuthors).toEqual(["冰翼"]);
  } finally { spy.mockRestore(); }
});
