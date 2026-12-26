import { expect, test } from "bun:test";
import attributes from "./calculation/attributes.ts";
import AttributeValue from "./calculation/attribute-value.ts";
import { createDamageCalculator } from "./calculation/api.ts";
import { characterDamageRules } from "./miao/damage/character-rules.ts";
import MiaoCalc from "./miao/damage/DmgCalc.ts";
import type { CharacterRule, DamageResult, RuleContext, RuleFormula } from "./miao/damage/rule-types.ts";
import { resolveTravelerEnhancedRule, travelerEnhancedProudSkillIds, unimplementedTravelerEnhancedRows,
  type TravelerEnhancedLabels } from "./traveler-enhanced-rules.ts";

const labelKeys = ["anemoCharged", "anemoPyro", "anemoHydro", "anemoElectro", "anemoCryo", "geoCharged", "electroCharged",
  "electroAftershock", "dendroCharged", "dendroLotus", "hydroChargedHigh", "hydroChargedLow", "hydroHeal", "pyroCharged",
  "cryoCharged", "cryoStellarSwirl", "assumeAnemo", "assumeAnemoSwordwind", "assumeGeo", "assumeElectro", "assumeDendro", "assumeHydro", "assumePyro", "assumeCryo"] as const;
const labels = Object.fromEntries(labelKeys.map(key => [key, key])) as TravelerEnhancedLabels;
type Element = keyof typeof travelerEnhancedProudSkillIds;
const elements = Object.keys(travelerEnhancedProudSkillIds) as Element[];
const inherited = (elem: Element) => characterDamageRules[`旅行者/${elem}`]!();
const source = (elem: Element, id = 10000007, enhancedProudSkillList: readonly number[] | undefined = [travelerEnhancedProudSkillIds[elem]]) =>
  ({ id, elem, enhancedProudSkillList });

function fixture(elem: Element, level = 1) {
  const attr = attributes.getAttr({ attr: { atk: 1000, atkBase: 1000, hp: 10_000, hpBase: 10_000, mastery: 0,
    cpct: 50, cdmg: 100, heal: 20, dmg: 25, staticAttr: { dmg: { plus: 25 } } }, weapon: { affix: 1 }, char: { elem }, game: "gs" });
  Object.assign(attr.a2 as object, { plus: 123, dmg: 40 });
  Object.assign(attr.nightsoul as object, { dmg: 30 });
  const params = {};
  const talent = { a: { "重击伤害2": [999, 999] }, e: {}, q: {}, talentLevel: { a: { original: level, level } } };
  const ds = { ...attributes.getDs(attr, { characterName: "fixture", level: 90, cons: 0, trees: {} }, params),
    talent, weapon: { name: "fixture", affix: 1 }, artis: {}, currentTalent: "" } as RuleContext;
  const scope = { attr, ds, params, game: "gs" as const, level: 90, enemyLv: 103 };
  const calculator = createDamageCalculator(scope);
  return { ds, calculator, scope };
}
function row(rule: CharacterRule, title: string) {
  const entry = rule.details.find(detail => typeof detail !== "function" && detail.title === title) as RuleFormula | undefined;
  expect(entry?.dmg).toBeDefined();
  return entry!;
}
function readDamageResult(value: unknown): DamageResult {
  if (!value || typeof value !== "object" || !("avg" in value) || typeof value.avg !== "number" || !Number.isFinite(value.avg)) {
    throw new TypeError("fixture-numeric-damage-result");
  }
  const dmg = "dmg" in value ? value.dmg : undefined;
  if (dmg !== undefined && (typeof dmg !== "number" || !Number.isFinite(dmg))) throw new TypeError("fixture-critical-damage-result");
  return { avg: value.avg, ...(dmg !== undefined && { dmg }) };
}
function result(rule: CharacterRule, title: string, elem: Element, level = 1) {
  const { ds, calculator } = fixture(elem, level);
  const definition = row(rule, title), sourceParams = definition.params;
  const params = (typeof sourceParams === "function" ? sourceParams(ds) : sourceParams) ?? {};
  return readDamageResult(definition.dmg!({ ...ds, params }, calculator.withParams(params)));
}

test("only a matching reported enhanced ID on an actual Traveler enables added rows", () => {
  for (const elem of elements) {
    const original = inherited(elem);
    for (const id of [10000005, 10000007]) {
      const resolved = resolveTravelerEnhancedRule(source(elem, id), original, labels);
      expect(resolved.details.length).toBeGreaterThan(original.details.length);
      expect(resolved.buffs).toBe(original.buffs);
      expect(original.details.length).toBe(inherited(elem).details.length);
    }
    const foreign = elements.find(other => other !== elem)!;
    for (const avatar of [{ ...source(elem), enhancedProudSkillList: undefined }, source(elem, 10000007, []), source(elem, 10000007, [999999]),
      source(elem, 10000007, [travelerEnhancedProudSkillIds[foreign]]), source(elem, 20000000), source(elem, 10000089)]) {
      const resolved = resolveTravelerEnhancedRule(avatar, original, labels);
      expect(resolved.details).toHaveLength(original.details.length);
      expect(resolved.buffs).toBe(original.buffs);
    }
  }
});

test("invalid lists fail closed and duplicate/unknown IDs never add duplicate effects", () => {
  const original = inherited("electro");
  const normal = resolveTravelerEnhancedRule(source("electro"), original, labels);
  for (const list of [[105101, 105101], [999999, 105101]]) {
    expect(resolveTravelerEnhancedRule(source("electro", 10000007, list), original, labels).details).toHaveLength(normal.details.length);
  }
  for (const value of [[105101, -1], ["105101"], Array(33).fill(105101)]) {
    const avatar = { ...source("electro"), enhancedProudSkillList: value } as unknown as ReturnType<typeof source>;
    expect(resolveTravelerEnhancedRule(avatar, original, labels).details).toHaveLength(original.details.length);
  }
});

test("unreported/empty Cryo keeps row positions and redirects ranking away from the gated old special", () => {
  const original = inherited("cryo"), specialIndex = 2;
  expect((original.details[specialIndex] as RuleFormula).enhancedProudSkillId).toBe(85101);
  expect(original.defDmgIdx).toBe(specialIndex);
  for (const list of [undefined, [], [105101], [999999]]) {
    const resolved = resolveTravelerEnhancedRule({ id: 10000007, elem: "cryo", enhancedProudSkillList: list }, original, labels);
    expect(resolved.details).toHaveLength(original.details.length);
    expect((resolved.details[specialIndex] as RuleFormula).dmg).toBeUndefined();
    expect(resolved.details[3]).toBe(original.details[3]);
    expect(resolved.defDmgIdx).toBe(0);
    expect((resolved.details[resolved.defDmgIdx as number] as RuleFormula).dmg).toBeDefined();
  }
  const functional = resolveTravelerEnhancedRule({ id: 10000005, elem: "cryo", enhancedProudSkillList: [] },
    { ...original, defDmgIdx: () => specialIndex }, labels);
  expect(typeof functional.defDmgIdx).toBe("function");
  expect((functional.defDmgIdx as (context: RuleContext) => number)(fixture("cryo").ds)).toBe(0);
  expect((original.details[specialIndex] as RuleFormula).dmg).toBeDefined();
});

test("ordinary non-Cryo rows, default selections, static and dynamic buffs retain their inherited identity", () => {
  for (const elem of elements.filter(value => value !== "cryo")) {
    const original = inherited(elem);
    const resolved = resolveTravelerEnhancedRule(source(elem), original, labels);
    expect(resolved.defDmgIdx).toBe(original.defDmgIdx);
    for (const [index, detail] of original.details.entries()) expect(resolved.details[index]).toBe(detail);
    expect(resolved.defParams).toBe(original.defParams);
    expect(resolved.buffs).toBe(original.buffs);
  }
});

test("resolving a previously resolved rule neither duplicates entries nor retains another avatar's state", () => {
  for (const elem of elements) {
    const original = inherited(elem);
    const first = resolveTravelerEnhancedRule(source(elem), original, labels);
    const again = resolveTravelerEnhancedRule(source(elem), first, labels);
    expect(again.details).toHaveLength(first.details.length);
    const disabled = resolveTravelerEnhancedRule({ ...source(elem), enhancedProudSkillList: [] }, first, labels);
    expect(disabled.details).toHaveLength(original.details.length);
    const restored = resolveTravelerEnhancedRule(source(elem, 10000005), disabled, labels);
    expect(restored.details).toHaveLength(first.details.length);
    expect(result(restored, mainKeys[elem], elem).avg).toBeLessThan(result(first, mainKeys[elem], elem).avg);
  }
});

const mainKeys: Record<Element, keyof TravelerEnhancedLabels> = { anemo: "anemoCharged", geo: "geoCharged", electro: "electroCharged",
  dendro: "dendroCharged", hydro: "hydroChargedLow", pyro: "pyroCharged", cryo: "cryoCharged" };
const extra: Record<Element, number> = { anemo: 60, geo: 120, electro: 100, dendro: 80, hydro: 150, pyro: 200, cryo: 140 };
test("all seven complete charges use gender-specific ordinary bases plus the bonus on each hit", () => {
  const ordinary = { 10000005: { 1: [55.9, 60.716], 10: [110.5, 120.02] },
    10000007: { 1: [55.9, 72.24], 10: [110.5, 142.8] } };
  for (const elem of elements) for (const id of [10000005, 10000007] as const) for (const level of [1, 10] as const) {
    const resolved = resolveTravelerEnhancedRule(source(elem, id), inherited(elem), labels);
    const output = result(resolved, mainKeys[elem], elem, level);
    const ratio = ordinary[id][level].reduce((sum, value) => sum + value + extra[elem], 0);
    const multiplier = (1 + 0.25 + 0.4 + (elem === "pyro" ? 0.3 : 0)) * 0.9 * 190 / 393;
    const base = 1000 * ratio / 100 + 2 * 123;
    expect(output.avg).toBeCloseTo(base * multiplier * 1.5, 8);
    expect(output.dmg).toBeCloseTo(base * multiplier * 2, 8);
    expect(row(resolved, mainKeys[elem]).enhancedNotice).toBe(labels[`assume${elem[0]!.toUpperCase()}${elem.slice(1)}` as keyof TravelerEnhancedLabels]);
  }
});

test("enhanced base selection does not reuse rounded display multipliers and rejects invalid talent levels", () => {
  for (const id of [10000005, 10000007]) {
    const rule = resolveTravelerEnhancedRule(source("electro", id), inherited("electro"), labels);
    for (const level of [0, 16, Number.NaN]) expect(() => result(rule, "electroCharged", "electro", level)).toThrow("traveler-enhanced-ordinary-talent");
    expect(result(rule, "electroCharged", "electro", 15).avg).toBeGreaterThan(0);
  }
});

test("aftershock and one lotus are independent single charged hits rather than assumed rotations", () => {
  for (const [elem, key, ratio] of [["electro", "electroAftershock", 200], ["dendro", "dendroLotus", 120]] as const) {
    const rule = resolveTravelerEnhancedRule(source(elem), inherited(elem), labels);
    const multiplier = (1 + 0.25 + 0.4) * 0.9 * 190 / 393;
    expect(result(rule, key, elem).avg).toBeCloseTo((1000 * ratio / 100 + 123) * multiplier * 1.5, 8);
  }
});

test("Hydro high/low scenarios preserve both hits, one high-HP bonus and a single independent heal", () => {
  const original = inherited("hydro"), rule = resolveTravelerEnhancedRule(source("hydro"), original, labels);
  const low = result(rule, "hydroChargedLow", "hydro"), high = result(rule, "hydroChargedHigh", "hydro");
  const multiplier = (1 + 0.25 + 0.4) * 0.9 * 190 / 393;
  expect(high.avg - low.avg).toBeCloseTo(2 * 1000 * multiplier * 1.5, 8);
  expect(result(rule, "hydroHeal", "hydro")).toEqual({ avg: 3000 });
  expect(rule.buffs).toBe(original.buffs);
});

test("Cryo ordinary and inherited stellar special remain separate alternatives without A4's ordinary-attack bonus", () => {
  const original = inherited("cryo"), rule = resolveTravelerEnhancedRule(source("cryo"), original, labels);
  expect(rule.defDmgIdx).toBe(2);
  expect(rule.details).toHaveLength(original.details.length + 2);
  const { ds, calculator } = fixture("cryo");
  const special = rule.details[2] as RuleFormula;
  const actual = readDamageResult(special.dmg!(ds, calculator));
  const first = calculator.basic(1000 * (55.9 + 140) / 100, "", "stellarConduct");
  const second = calculator.basic(1000 * (72.24 + 140) / 100, "", "stellarConduct");
  expect(actual.avg).toBeCloseTo(first.avg + second.avg, 10);
  expect(actual.dmg).toBeCloseTo(first.dmg! + second.dmg!, 10);
  const sourceParams = row(rule, "cryoCharged").params;
  const params = typeof sourceParams === "function" ? sourceParams(ds) : sourceParams;
  expect(params?.Stellar).not.toBe(true);
  expect((original.details[2] as RuleFormula).dmg).not.toBe(special.dmg);
});

test("canonical Cryo stellar swirl works through both actual Miao APIs with isolated tier and attribute forks", () => {
  const { scope } = fixture("cryo");
  const calculator = MiaoCalc.getDmgFn(scope);
  const original = calculator.basic(1000, "", "starSwirlCryo");
  expect(original.avg).toBeCloseTo(1000 * 3 * 0.9 * 1.5, 10);
  for (const [tier, factor] of [[1, 2], [2, 2], [3, 3], [6, 3]] as const) {
    const params = { starSwirlWindLV: tier };
    const child = calculator.withParams(params);
    expect(child.basic(1000, "", "starSwirlCryo").avg).toBeCloseTo(1000 * factor * 0.9 * 1.5, 10);
    const direct = MiaoCalc.calcRet({ pctNum: 0, talent: "", ele: "starSwirlCryo", basicNum: 1000,
      mode: "basic", dynamicData: false, params }, scope);
    expect(direct).toEqual(child.basic(1000, "", "starSwirlCryo"));
    expect(calculator.basic(1000, "", "starSwirlCryo")).toEqual(original);
  }
  for (const value of [undefined, "unknown", Number.NaN]) {
    expect(calculator.withParams({ starSwirlWindLV: value }).basic(1000, "", "starSwirlCryo")).toEqual(original);
  }
  const boosted = calculator.withAttr({ mastery: AttributeValue.create({ base: 200, plus: 0, pct: 0, inc: 0 }), fykx: 20 });
  expect(boosted.basic(1000, "", "starSwirlCryo").avg).toBeCloseTo(1000 * (1 + 6 * 200 / 2200) * 3 * 1.05 * 1.5, 8);
  expect(calculator.basic(1000, "", "starSwirlCryo")).toEqual(original);
  // The existing Miao Conduct default is twelve layers (factor 2), retained independently.
  expect(calculator.basic(1000, "", "stellarConduct").avg).toBeCloseTo(1000 * 2 * 0.9 * 1.5, 10);
});

test("enhanced Cryo stellar-swirl charge is a separate two-hit Miao scenario and requires the explicit ID", () => {
  for (const id of [10000005, 10000007] as const) {
    const rule = resolveTravelerEnhancedRule(source("cryo", id), inherited("cryo"), labels);
    const definition = row(rule, "cryoStellarSwirl");
    const { ds, scope } = fixture("cryo");
    const params = typeof definition.params === "function" ? definition.params(ds) : definition.params;
    expect(params?.Stellar).toBe(true);
    const actual = readDamageResult(definition.dmg!({ ...ds, params: params ?? {} }, MiaoCalc.getDmgFn(scope).withParams(params)));
    const ordinary = id === 10000005 ? 55.9 + 60.716 : 55.9 + 72.24;
    expect(actual.avg).toBeCloseTo(1000 * (ordinary + 280) / 100 * 3 * 0.9 * 1.5, 8);
    expect(actual.dmg).toBeCloseTo(1000 * (ordinary + 280) / 100 * 3 * 0.9 * 2, 8);
    expect(rule.defDmgIdx).toBe(2);
  }
  for (const enhancedProudSkillList of [undefined, [], [105101], [999999]]) {
    const rule = resolveTravelerEnhancedRule({ id: 10000007, elem: "cryo", enhancedProudSkillList }, inherited("cryo"), labels);
    expect(rule.details.some(detail => typeof detail !== "function" && detail.title === "cryoStellarSwirl")).toBe(false);
  }
});

const swordWindRows = [["anemoPyro", "pyro"], ["anemoHydro", "hydro"], ["anemoElectro", "electro"], ["anemoCryo", "cryo"]] as const;

test("four Anemo sword winds require the reported Wind enhancement and remain independent single-hit scenarios", () => {
  const original = inherited("anemo");
  expect(unimplementedTravelerEnhancedRows).toEqual([]);
  for (const id of [10000005, 10000007]) {
    const rule = resolveTravelerEnhancedRule(source("anemo", id), original, labels);
    expect(rule.details).toHaveLength(original.details.length + 5);
    for (const [key, hitElement] of swordWindRows) {
      const definition = row(rule, key);
      expect(definition.enhancedProudSkillId).toBe(75101);
      expect(definition.enhancedNotice).toBe(labels.assumeAnemoSwordwind);
      expect(definition.hitElement).toBe(hitElement);
      expect(definition.params).toEqual({ targetAura: hitElement, swirledElement: hitElement, absorbedElement: hitElement,
        reactionElements: ["anemo", hitElement] });
    }
    expect(rule.defDmgIdx).toBe(original.defDmgIdx);
    expect(rule.buffs).toBe(original.buffs);
  }
  for (const avatar of [{ ...source("anemo"), enhancedProudSkillList: undefined }, source("anemo", 10000007, []),
    source("anemo", 10000007, [999999]), source("anemo", 10000007, [85101]), source("anemo", 20000000),
    source("anemo", 10000089), { ...source("anemo"), elem: "cryo" }]) {
    const rule = resolveTravelerEnhancedRule(avatar, original, labels);
    for (const [key] of swordWindRows) expect(rule.details.some(detail => typeof detail !== "function" && detail.title === key)).toBe(false);
  }
});

test("each projected sword wind is exactly one 50-percent charged direct hit without reaction or owner-mode mutation", () => {
  const rule = resolveTravelerEnhancedRule(source("anemo"), inherited("anemo"), labels);
  for (const [key] of swordWindRows) {
    const definition = row(rule, key);
    const { ds, scope } = fixture("anemo");
    const sourceParams = definition.params;
    const params = (typeof sourceParams === "function" ? sourceParams(ds) : sourceParams) ?? {};
    const beforeParams = JSON.stringify(params), beforeElement = ds.element;
    const calculator = MiaoCalc.getDmgFn(scope).withParams(params);
    const calls: unknown[][] = [];
    const traced = new Proxy(calculator, { apply(target, receiver, args) {
      calls.push(args);
      return Reflect.apply(target, receiver, args);
    } });
    const actual = readDamageResult(definition.dmg!({ ...ds, params }, traced));
    expect(calls).toEqual([[50, "a2"]]);
    const multiplier = (1 + 0.25 + 0.4) * 0.9 * 190 / 393;
    expect(actual.avg).toBeCloseTo((1000 * 0.5 + 123) * multiplier * 1.5, 8);
    expect(actual.dmg).toBeCloseTo((1000 * 0.5 + 123) * multiplier * 2, 8);
    const highMastery = calculator.withAttr({ mastery: AttributeValue.create({ base: 1000 }) });
    expect(readDamageResult(definition.dmg!({ ...ds, params }, highMastery))).toEqual(actual);
    expect(ds.element).toBe(beforeElement);
    expect(ds.element).toBe("风");
    expect(JSON.stringify(params)).toBe(beforeParams);
    expect(params.q).toBeUndefined();
    expect(params.crystalElement).toBeUndefined();
    expect(params.Stellar).toBeUndefined();
    expect(params.Nightsoul).toBeUndefined();
  }
});

test("colored sword-wind parameters are distinct and do not leak into the Wind body or another element's modes", () => {
  const rule = resolveTravelerEnhancedRule(source("anemo"), inherited("anemo"), labels);
  const { ds, calculator } = fixture("anemo");
  const body = row(rule, "anemoCharged");
  const bodyBefore = readDamageResult(body.dmg!(ds, calculator));
  const params = swordWindRows.map(([key]) => row(rule, key).params);
  expect(new Set(params).size).toBe(4);
  for (const [key] of swordWindRows) {
    const definition = row(rule, key), sourceParams = definition.params;
    const scenario = (typeof sourceParams === "function" ? sourceParams(ds) : sourceParams) ?? {};
    const before = JSON.stringify(scenario);
    definition.dmg!({ ...ds, params: scenario }, calculator.withParams(scenario));
    expect(JSON.stringify(scenario)).toBe(before);
    expect(readDamageResult(body.dmg!(ds, calculator))).toEqual(bodyBefore);
  }
  expect(body.params).toBeUndefined();
  expect(body.hitElement).toBeUndefined();
  expect(body.enhancedNotice).toBe(labels.assumeAnemo);
  const cryo = resolveTravelerEnhancedRule(source("cryo"), inherited("cryo"), labels);
  for (const [key] of swordWindRows) expect(cryo.details.some(detail => typeof detail !== "function" && detail.title === key)).toBe(false);
});
