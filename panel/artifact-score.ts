import { createTranslator as createTextTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import { lolomiArtifactWeights } from "./lolomi/artifact-weights.ts";
import { lolomiArtifactRules } from "./lolomi/artifact-rules.ts";
import { damageSettings } from "./lolomi/config.ts";
import characterMetadata from "./miao/character-artifact-base.json";
import { readLegacyArtifactRuleProperties } from "./damage.ts";
import type { PanelTheme } from "./theme.ts";
import weaponMetadata from "./miao/weapon-artifact-bonus.json";
import { characterRules, usefulAttr } from "./miao/character-artifact-rules.ts";
import { attrPct, basicNum } from "./miao/artifact-tables.ts";
import { artifactStatRecord, propertyLabels, type PanelArtifact, type PanelAvatar } from "./model.ts";

const elements = new Set(["pyro", "electro", "hydro", "cryo", "geo", "anemo", "dendro"]);
const scalars: Readonly<Record<string, number>> = attrPct;
const rankSteps = ["D", "C", "B", "A", "S", "SS", "SSS", "ACE", "MAX"];
const edges = [7, 14, 21, 28, 35, 42, 49, 56, 70];
const mainCandidates: Readonly<Record<number, readonly string[]>> = {
  3: ["atk", "def", "hp", "mastery", "recharge"],
  4: ["atk", "def", "hp", "mastery", "dmg", "phy"],
  5: ["atk", "def", "hp", "mastery", "heal", "cpct", "cdmg"],
};
const subCandidates = ["atk", "atkPlus", "def", "defPlus", "hp", "hpPlus", "mastery", "recharge", "cpct", "cdmg"];
const baseAlias: Readonly<Record<string, string>> = { hpPlus: "hp", atkPlus: "atk", defPlus: "def" };
const characters: Readonly<Record<string, { name: string; abbr: string; baseAttr: Weights }>> = characterMetadata;
const weapons: Readonly<Record<string, string>> = weaponMetadata;
const setNames: Readonly<Record<string, string>> = { 绝缘: $t("panel.artifact-score.text_b81aad62fc"), 冰套: $t("panel.artifact-score.text_fb6076acb2") };
const supportedWeapons: Readonly<Record<string, { attr: string; abbr?: string; max?: number; min?: number }>> = {
  磐岩结绿: { attr: "hp", abbr: $t("panel.artifact-score.text_1c115562a4"), max: 30, min: 15 },
  猎人之径: { attr: "mastery" },
  薙草之稻光: { attr: "recharge", abbr: $t("panel.artifact-score.text_d7b3caeb1f") },
  护摩之杖: { attr: "hp", abbr: $t("panel.artifact-score.text_fd2937281e"), max: 18, min: 10 },
};

type Weights = Readonly<Record<string, number>>;
interface RuleResult { readonly title: string; readonly attrWeight: Weights }
interface RuleInputs {
  readonly attr: Weights & { readonly cpct: number; readonly cdmg: number; readonly recharge: number };
  readonly cons: number;
  readonly elem: string;
  readonly artis: { is(check: string, slot?: string | number): boolean };
  readonly weapon: { readonly name: string; readonly bonusKey: string };
  def(weight?: Weights, title?: string[]): RuleResult;
  rule(title: string, weight: Weights): RuleResult;
}
export type ArtifactScoringRule = (inputs: RuleInputs) => RuleResult;
const rules = characterRules as unknown as Readonly<Record<string, ArtifactScoringRule>>;

interface Attribute { readonly key: string; readonly value: number }
interface RatingInput {
  readonly main: Attribute;
  readonly subs: readonly (Attribute & { readonly rolls: number })[];
}
interface Weight { readonly weight: number; readonly mark: number; readonly fixWeight: number }
interface RatedArtifact {
  readonly score: number;
  readonly rank?: string;
  readonly scale: number;
  readonly coefficient: number;
  readonly mainDisplayPoints?: number;
  readonly main: Attribute;
  readonly subs: readonly (Attribute & { readonly rolls: number; readonly contribution: number })[];
}
interface ArtifactRating {
  readonly title: string;
  readonly total: number;
  readonly rank?: string;
  readonly weights: Readonly<Record<string, Weight>>;
  readonly items: Readonly<Record<string, RatedArtifact>>;
}
export type ArtifactScore = { readonly rating?: ArtifactRating; readonly missing?: string };

class Missing extends Error {}

function requirements(item: PanelArtifact, slot: string): RatingInput {
  const { main, subs, unrecognized } = artifactStatRecord(item);
  if (item.scoreReady === false || !main) throw new Missing($t("panel.artifact-score.text_d2bde79b7a", { "slot": slot }));
  if (unrecognized) throw new Missing($t("panel.artifact-score.text_bd3be8adf9", { "slot": slot }));
  return { main, subs };
}

function selectRule(avatar: PanelAvatar, pieces: Readonly<Record<string, RatingInput>>, abbr: string, lolomi: boolean): RuleResult {
  const baseWeights: Readonly<Record<string, Weights>> = lolomi ? { ...usefulAttr, ...lolomiArtifactWeights } : usefulAttr;
  const weapon = avatar.weapon;
  if (!weapon || weapon.promote === undefined || !Object.keys({ ...avatar.talent, ...avatar.refreshedTalent }).length) {
    throw new Missing($t("panel.artifact-score.text_6eb260e8ce"));
  }
  const properties = new Map(avatar._lotus?.properties?.flatMap(property => {
    const value = Number(property.value.replace(/%$/u, ""));
    return Number.isFinite(value) && property.value.trim() ? [[property.key, value] as const] : [];
  }));
  const attr: RuleInputs["attr"] = new Proxy(Object.create(null), {
    get(_target, key) {
      const value = properties.get(String(key));
      if (value === undefined) throw new Missing($t("panel.artifact-score.text_98f83bb0ca", { "value1": propertyLabels[String(key)] ?? String(key) }));
      return value;
    },
  });
  const equipped = Object.values(avatar.artis);
  const artis = {
    is(check: string, slot?: string | number) {
      if (slot !== undefined) {
        const types = check.split(",");
        return String(slot).split(",").every(index => {
          const key = pieces[index]?.main.key;
          return key !== undefined && (types.includes(key) || (index === "4" && types.includes("dmg") && elements.has(key)));
        });
      }
      return check.split(",").some(entry => {
        const match = /^(.+)([24])$/u.exec(entry);
        if (!match) return false;
        const needed = Number(match[2]);
        const name = setNames[match[1]!] ?? match[1];
        const count = equipped.filter(item => item.set === name).length;
        if (count >= needed) return true;
        if (count + equipped.filter(item => !item.set).length >= needed) {
          throw new Missing($t("panel.artifact-score.text_ffaa23c217"));
        }
        return false;
      });
    },
  };

  function def(weight?: Weights, title: string[] = []): RuleResult {
    const next = { ...(weight ?? baseWeights[avatar.name]) };
    const cfg = supportedWeapons[weapon!.name];
    if ((next.atk ?? 0) > 0 && cfg) {
      const old = next[cfg.attr] ?? 0;
      if (old !== 100) {
        const affix = weapon!.affix;
        if (!affix) throw new Missing($t("panel.artifact-score.text_d833b9b25c"));
        const min = cfg.min ?? 10;
        const max = cfg.max ?? 20;
        next[cfg.attr] = Math.min(Math.round(old + min + (max - min) * (affix - 1) / 4), 100);
        title.push(cfg.abbr ?? weapon!.name);
      }
    }
    const cap = Math.max(next.atk ?? 0, next.hp ?? 0, next.def ?? 0, next.mastery ?? 0);
    if (artis.is($t("panel.artifact-score.text_8f5c8dab18")) && (next.recharge ?? 0) < cap) {
      next.recharge = Math.min(Math.round((next.recharge ?? 0) + 75), cap);
      title.push($t("panel.artifact-score.text_8f5c8dab18"));
    }
    if (/^西风(长枪|大剑|剑|猎弓|秘典)$/u.test(weapon!.name) && (next.cpct ?? 0) < 100) {
      next.cpct = 100;
      title.push($t("panel.artifact-score.text_ece6f15b1e"));
    }
    return { title: `${abbr}-${title.length ? title.join("|") : $t("panel.artifact-score.text_835b700e02")}`, attrWeight: next };
  }

  const name = [10000005, 10000007, 20000000].includes(avatar.id) ? $t("panel.artifact-score.text_4bf6868aa0") : avatar.name;
  const select = (lolomi && Object.hasOwn(lolomiArtifactRules, name) ? lolomiArtifactRules[name] : undefined) ??
    (Object.hasOwn(rules, name) ? rules[name] : undefined);
  if (select) {
    return select({
      elem: avatar.elem, attr, artis, def,
      get cons() {
        if (avatar.cons === undefined) throw new Missing($t("panel.artifact-score.text_e783026fe2"));
        return avatar.cons;
      },
      weapon: {
        name: weapon.name,
        get bonusKey() {
          if (!Object.hasOwn(weapons, weapon.name)) throw new Missing($t("panel.artifact-score.text_632d465535"));
          return weapons[weapon.name]!;
        },
      },
      rule: (title, attrWeight) => ({ title, attrWeight }),
    });
  }
  return def(baseWeights[name] ?? { atk: 75, cpct: 100, cdmg: 100, dmg: 100, phy: 100 });
}

function weights(config: RuleResult, base: Weights) {
  const result: Record<string, Weight> = {};
  for (const [key, scalar] of Object.entries(scalars)) {
    const parent = baseAlias[key];
    const weight = config.attrWeight[parent ?? key] ?? 0;
    if (!weight) continue;
    const value = basicNum * scalar;
    let mark = weight / value;
    if (parent) {
      const stat = base[parent];
      if (!stat || !Number.isFinite(stat)) throw new Missing($t("panel.artifact-score.text_3c721b2193"));
      mark = weight / (basicNum * scalars[parent]!) / (stat + (parent === "atk" ? 520 : 0)) * 100;
    }
    result[key] = { weight, mark, fixWeight: parent ? mark * value : weight };
  }
  return result;
}

function maximum(attributes: Readonly<Record<string, Weight>>, candidates: readonly string[], length: number, without = "") {
  return candidates.filter(key => key !== without && attributes[key])
    .sort((a, b) => attributes[a]!.fixWeight - attributes[b]!.fixWeight).reverse().slice(0, length);
}

function maxTotal(attributes: Readonly<Record<string, Weight>>, primary: string, includeMain: boolean) {
  const top = maximum(attributes, subCandidates, 4, primary);
  return top.reduce((sum, key, index) => sum + attributes[key]!.fixWeight * (index === 0 ? 6 : 1),
    includeMain ? (attributes[primary]?.fixWeight ?? 0) * 2 : 0);
}

const rank = (value: number) => rankSteps[edges.findIndex(edge => value < edge)];
const shownScale = 46.6 / 6 / 100;

function positionMaximum(slot: number, attributes: Readonly<Record<string, Weight>>) {
  const choices = mainCandidates[slot] ?? [];
  const optimal = slot === 1 ? "hpPlus" : slot === 2 ? "atkPlus" : maximum(attributes, choices, 1)[0] ?? choices[0]!;
  return { optimal, ceiling: maxTotal(attributes, optimal, slot >= 3) };
}

export function artifactRatingRules(rating: ArtifactRating) {
  const attributes = Object.entries(rating.weights).flatMap(([key, weight]) => {
    if (baseAlias[key]) return [];
    return [{ key, weight: weight.weight, growth: basicNum * scalars[key]!,
      perPoint: shownScale * weight.mark, subLimit: subCandidates.includes(key) ? 46.6 * weight.weight / 100 : undefined,
      mainLimit: 46.6 * weight.weight / 300,
    }];
  });
  const positions = Array.from({ length: 5 }, (_, index) => {
    const slot = index + 1;
    const { optimal, ceiling } = positionMaximum(slot, rating.weights);
    return { rawLimit: ceiling * shownScale, scale: ceiling > 0 ? 66 / (ceiling * shownScale) : undefined,
      optimalWeight: slot >= 3 ? rating.weights[optimal]?.fixWeight ?? 0 : undefined,
    };
  });
  return { attributes, positions };
}

function rate(piece: RatingInput, slot: number, attributes: Readonly<Record<string, Weight>>, avatar: PanelAvatar): RatedArtifact {
  const { optimal, ceiling: defaultCeiling } = positionMaximum(slot, attributes);
  let ceiling = defaultCeiling;
  let trim = 1;
  let raw = 0;
  const { main, subs } = piece;
  if (slot >= 3) {
    if (slot === 4 && elements.has(main.key) && !avatar.elem && avatar.id !== 10000128) {
      throw new Missing($t("panel.artifact-score.text_a46088f7aa"));
    }
    const key = slot === 4 && (avatar.elem === main.key || avatar.id === 10000128) && main.key !== "recharge" ? "dmg" : main.key;
    const best = attributes[optimal]?.fixWeight ?? 0;
    const current = attributes[key]?.weight ?? 0;
    if (main.key !== "recharge" && best > 0 && !(["atk", "hp", "def"].includes(key) && current >= 75)) {
      trim = Math.min(Math.max(0, current / best), 1);
    }
    raw = (attributes[key]?.mark ?? 0) * main.value / 4;
    ceiling = Math.max(ceiling, maxTotal(attributes, key, true));
  }
  const details = subs.map(attr => {
    const contribution = (attributes[attr.key]?.mark ?? 0) * attr.value;
    raw += contribution;
    return { ...attr, contribution: contribution * shownScale };
  });
  if (ceiling <= 0) throw new Missing($t("panel.artifact-score.text_33eda6a9f9"));
  const coefficient = (1 + trim) / 2;
  const score = Math.min(70, raw * coefficient / ceiling * 66);
  // The legacy detail column shows a main-stat preview independently of the score formula above.
  // In particular slot 2 displays the feather's value, while only slots 3–5 apply main-stat points.
  const previewKey = elements.has(main.key) ? "dmg" : main.key;
  const mainDisplayPoints = slot > 1
    ? Math.round((attributes[previewKey]?.mark ?? 0) * main.value / 4 + 0.01) * shownScale
    : undefined;
  return { score, rank: rank(score), scale: 66 / (shownScale * ceiling), coefficient, mainDisplayPoints, main, subs: details };
}

export function scoreArtifacts(avatar: PanelAvatar, lolomi = damageSettings.lolomiartis): ArtifactScore {
  try {
    const metadata = characters[String(avatar.id)];
    if (!metadata) throw new Missing($t("panel.artifact-score.text_020b530cf5"));
    if (!Object.keys(avatar.artis).length) throw new Missing($t("panel.artifact-score.text_17236aee3c"));
    const inputs = Object.fromEntries(Object.entries(avatar.artis).map(([slot, item]) => [slot, requirements(item, slot)]));
    const config = selectRule(avatar, inputs, metadata.abbr, lolomi);
    const attr = weights(config, metadata.baseAttr);
    const items = Object.fromEntries(Object.entries(inputs).map(([slot, item]) => [slot, rate(item, Number(slot), attr, avatar)]));
    const total = Object.values(items).reduce((sum, item) => sum + item.score, 0);
    return { rating: { title: config.title, total, rank: rank(total / 5), weights: attr, items } };
  } catch (error) {
    if (error instanceof Missing) return { missing: error.message };
    throw error;
  }
}

export async function scorePanelArtifacts(avatar: PanelAvatar, theme: PanelTheme): Promise<ArtifactScore> {
  const result = scoreArtifacts(avatar);
  if (result.rating || !result.missing?.startsWith("缺少角色最终属性")) return result;
  const recorded = avatar._lotus?.properties ?? [];
  const derived = await readLegacyArtifactRuleProperties(avatar, theme);
  if (!derived.length) return result;
  return scoreArtifacts({ ...avatar, _lotus: {
    properties: [...derived.filter(row => !recorded.some(property => property.key === row.key)), ...recorded],
  } });
}
