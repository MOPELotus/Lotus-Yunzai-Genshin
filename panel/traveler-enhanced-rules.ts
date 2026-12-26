import { readTravelerEnhancedProudSkills } from "./enhanced-passives.ts";
import type { PanelAvatar } from "./model.ts";
import type { CharacterRule, DamageResult, RuleContext, RuleDetail, RuleFormula } from "./miao/damage/rule-types.ts";

export const travelerEnhancedProudSkillIds = Object.freeze({
  anemo: 75101, geo: 95101, electro: 105101, dendro: 115101, hydro: 65101, pyro: 55101, cryo: 85101,
});
type Element = keyof typeof travelerEnhancedProudSkillIds;
type Avatar = Pick<PanelAvatar, "id" | "elem" | "enhancedProudSkillList">;
export type TravelerEnhancedLabels = Readonly<Record<
  "anemoCharged" | "anemoPyro" | "anemoHydro" | "anemoElectro" | "anemoCryo" | "geoCharged" |
  "electroCharged" | "electroAftershock" | "dendroCharged" | "dendroLotus" | "hydroChargedHigh" |
  "hydroChargedLow" | "hydroHeal" | "pyroCharged" | "cryoCharged" | "cryoStellarSwirl" |
  "assumeAnemo" | "assumeAnemoSwordwind" | "assumeGeo" | "assumeElectro" | "assumeDendro" | "assumeHydro" | "assumePyro" | "assumeCryo", string>>;

// Independently expressed numeric facts. Mapping/ability evidence is pinned to
// AnimeGameData 660786898272e87b5c80560aa4b1e0f6b7cd908c. The common resonance
// attributes and unrelated permanent quest rewards are deliberately outside this resolver.
const bonusPerHit: Readonly<Record<Element, number>> = {
  anemo: 60, geo: 120, electro: 100, dendro: 80, hydro: 150, pyro: 200, cryo: 140,
};
// All six ordinary-attack groups for each gender have the same %6/%7 values.
// These percentages retain the pinned client table precision rather than the
// rounded Lumine-only values in the inherited display metadata.
const girlChargedHits: readonly (readonly [number, number])[] = [
  [55.9, 72.24], [60.45, 78.12], [65, 84], [71.5, 92.4], [76.05, 98.28],
  [81.25, 105], [88.4, 114.24], [95.55, 123.48], [102.7, 132.72], [110.5, 142.8],
  [118.3, 152.88], [126.1, 162.96], [133.9, 173.04], [141.7, 183.12], [149.5, 193.2],
];
const boyChargedHits: readonly (readonly [number, number])[] = [
  [55.9, 60.716], [60.45, 65.658], [65, 70.6], [71.5, 77.66], [76.05, 82.602],
  [81.25, 88.25], [88.4, 96.016], [95.55, 103.782], [102.7, 111.548], [110.5, 120.02],
  [118.3, 128.492], [126.1, 136.964], [133.9, 145.436], [141.7, 153.908], [149.5, 162.38],
];
const sourceRules = new WeakMap<CharacterRule, CharacterRule>();

// Compatibility export for callers that inspected the initial limited rollout.
export const unimplementedTravelerEnhancedRows = Object.freeze([] as const);

function activeEnhancedId(avatar: Avatar) {
  if (avatar.id !== 10000005 && avatar.id !== 10000007) return;
  const id = travelerEnhancedProudSkillIds[avatar.elem as Element];
  const ids = readTravelerEnhancedProudSkills(avatar.id, avatar.enhancedProudSkillList);
  return id && ids?.includes(id) ? id : undefined;
}

function chargedHits(id: number, context: RuleContext) {
  const talents = context.talent as typeof context.talent & { talentLevel?: { a?: { level?: number } } };
  const level = talents.talentLevel?.a?.level;
  const table = id === 10000005 ? boyChargedHits : girlChargedHits;
  if (!Number.isInteger(level) || level === undefined || level < 1 || level > table.length) {
    throw new TypeError("traveler-enhanced-ordinary-talent");
  }
  return table[level - 1]!;
}

function sumHits(hits: readonly DamageResult[]): DamageResult {
  const avg = hits.reduce((total, hit) => total + hit.avg, 0);
  return hits.every(hit => typeof hit.dmg === "number")
    ? { avg, dmg: hits.reduce((total, hit) => total + hit.dmg!, 0) } : { avg };
}

function charged(id: number, bonus: number, skill = "a2", stellar?: "stellarConduct" | "starSwirlCryo"): RuleFormula["dmg"] {
  return (context, calculator) => {
    const ratios = chargedHits(id, context);
    // Each hit gets its own ordinary multiplier, enhancement, flat damage and
    // charged-attack modifiers. A single combined call would lose per-hit effects.
    return sumHits(ratios.map(ratio => stellar
      ? calculator.basic(context.calc(context.attr.atk) * (ratio + bonus) / 100, "", stellar)
      : calculator(ratio + bonus, skill)));
  };
}

function plainFormula(detail: RuleDetail): detail is RuleFormula {
  return typeof detail !== "function";
}

function enabledFormula(detail: RuleDetail | undefined) {
  return detail !== undefined && (typeof detail === "function" || (!detail.isStatic && !!detail.dmg));
}

/** Preserve source indices; the caller chooses how disabled rows appear in output. */
export function resolveTravelerEnhancedRule<T extends CharacterRule>(avatar: Avatar, rule: T, labels: TravelerEnhancedLabels): T {
  // Reapplying with a different avatar/state starts from the inherited rule,
  // never from previously appended or gated callbacks.
  const inherited = sourceRules.get(rule);
  if (inherited) return resolveTravelerEnhancedRule(avatar, inherited as T, labels);
  const active = activeEnhancedId(avatar);
  const element = avatar.elem as Element;
  const noticeKey = ({ anemo: "assumeAnemo", geo: "assumeGeo", electro: "assumeElectro", dendro: "assumeDendro",
    hydro: "assumeHydro", pyro: "assumePyro", cryo: "assumeCryo" } as const)[element];
  const notice = noticeKey ? labels[noticeKey] : undefined;
  const details: RuleDetail[] = rule.details.map(detail => {
    if (!plainFormula(detail) || !detail.enhancedProudSkillId) return detail;
    if (detail.enhancedProudSkillId !== active) return { ...detail, dmg: undefined };
    // The inherited Cryo special entry is the stellar branch of this charged
    // action, not an extra hit to add to the ordinary Cryo branch below.
    return element === "cryo" && detail.enhancedProudSkillId === travelerEnhancedProudSkillIds.cryo
      ? { ...detail, enhancedNotice: notice, dmg: charged(avatar.id, bonusPerHit.cryo, "a2", "stellarConduct") }
      : detail;
  });
  const fallback = () => Math.max(0, details.findIndex(detail => enabledFormula(detail) &&
    (!plainFormula(detail) || !detail.enhancedProudSkillId)));
  const preferred = rule.defDmgIdx;
  let defDmgIdx = preferred;
  if (typeof preferred === "number" && !enabledFormula(details[preferred])) defDmgIdx = fallback();
  else if (typeof preferred === "function") defDmgIdx = context => {
    const index = preferred(context);
    return enabledFormula(details[index]) ? index : fallback();
  };
  if (active) {
    const row = (key: keyof TravelerEnhancedLabels, dmg: RuleFormula["dmg"], params?: Record<string, unknown>): RuleFormula => ({
      title: labels[key], enhancedProudSkillId: active, enhancedNotice: notice, params, dmg,
    });
    const mainKey = ({ anemo: "anemoCharged", geo: "geoCharged", electro: "electroCharged", dendro: "dendroCharged",
      hydro: "hydroChargedLow", pyro: "pyroCharged", cryo: "cryoCharged" } as const)[element];
    details.push(row(mainKey, charged(avatar.id, bonusPerHit[element], element === "pyro" ? "a2,nightsoul" : "a2")));
    if (element === "anemo") {
      // A consumed elemental blade produces one separate charged-attack hit.
      // The caller projects the hit's elemental attributes while preserving
      // the Traveler's own Wind identity and the explicit scenario conditions.
      for (const [key, hitElement] of [["anemoPyro", "pyro"], ["anemoHydro", "hydro"],
        ["anemoElectro", "electro"], ["anemoCryo", "cryo"]] as const) {
        details.push({ ...row(key, (_context, calculator) => calculator(50, "a2"),
          { targetAura: hitElement, swirledElement: hitElement, absorbedElement: hitElement, reactionElements: ["anemo", hitElement] }),
          hitElement, enhancedNotice: labels.assumeAnemoSwordwind });
      }
    }
    if (element === "electro") details.push(row("electroAftershock", (_context, calculator) => calculator(200, "a2")));
    if (element === "dendro") details.push(row("dendroLotus", (_context, calculator) => calculator(120, "a2")));
    if (element === "hydro") {
      details.push(row("hydroChargedHigh", charged(avatar.id, bonusPerHit.hydro + 100)));
      details.push(row("hydroHeal", (context, calculator) => calculator.heal(context.calc(context.attr.hp) * 0.25)));
    }
    if (element === "cryo") details.push(row("cryoStellarSwirl", charged(avatar.id, bonusPerHit.cryo, "a2", "starSwirlCryo"), { Stellar: true }));
  }
  const resolved = { ...rule, details, ...(defDmgIdx !== undefined && { defDmgIdx }) };
  sourceRules.set(resolved, rule);
  return resolved;
}
