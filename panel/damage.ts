import { prepareRealTeam, applyRealTeam, type RealTeamBinding } from "./lolomi/real-team.ts";
import {resolveArtifactEffects,resolveWeaponEffects,normalizeModifierFields,reactionModifierAliases} from './calculation/equipment.ts';
import {calculationSceneKey} from './calculation/scenes.ts';
import {projectElementalBuffs, type GenshinElement} from './calculation/elemental-buffs.ts';
import { createTranslator as createTextTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import type { TrialTitleMode } from "../../../lib/panel-trial-display.ts";
import DmgAttr from "./miao/damage/DmgAttr.ts";
import DmgCalc from "./miao/damage/DmgCalc.ts";
import type { CharacterRule, RefinementLevels, RuleBuff, RuleHitElement } from "./miao/damage/rule-types.ts";
import { resolveTravelerEnhancedRule, type TravelerEnhancedLabels } from "./traveler-enhanced-rules.ts";
import { Meta as damageAttributes } from "./miao/damage/compat.ts";
import artifactSource from "./miao/damage/artifact-rules.ts";
import swordRules from "./miao/damage/sword.ts";
import bowRules from "./miao/damage/bow.ts";
import catalystRules from "./miao/damage/catalyst.ts";
import claymoreRules from "./miao/damage/claymore.ts";
import polearmRules from "./miao/damage/polearm.ts";
import { characterDamageRules } from "./miao/damage/character-rules.ts";
import { artifactStatRecord, characterLevelBreakpoints, object, propertyLabels, talentKeys, text,
  type DisplayedTalentLevels, type Json, type PanelAvatar, type PanelProperty } from "./model.ts";
import { panelTalentLevels, travelerIds } from "./talent-levels.ts";
import { damageSettings, type DamageSettings } from "./lolomi/config.ts";
import { nativeRules } from "./lolomi/sources.ts";
import { miaoWithNativeRule, nativeArtifactEffects, nativeAttr, nativeCalc, nativeWeaponEffects,
  readNativeRule, readNativeTables } from "./lolomi/native.ts";
import type { PanelTheme } from "./theme.ts";

interface Buff {
  title: string | ((context: Context) => string);
  data?: Record<string, number | ((context: Context) => number)>;
  elem?: string;
  isStatic?: boolean;
  sort?: number;
  check?: (context: Context) => boolean;
  cons?: number;
  maxCons?: number;
  mastery?: string;
  refine?: Record<string, readonly number[]>;
  buffCount?: number;
  readonly elementalSource?: RuleBuff["elementalSource"];
}

type Context = Readonly<Record<string, unknown>>;
interface Formula {
  readonly title: string | ((context: Context) => string);
  readonly params?: Json | ((context: Context) => Json);
  readonly check?: (context: Context) => boolean;
  readonly dmg?: (context: Context, calculate: ReturnType<typeof DmgCalc.getDmgFn>) => unknown;
  readonly dmgKey?: string;
  readonly talent?: string;
  readonly cons?: number;
  readonly isStatic?: boolean;
  readonly enhancedProudSkillId?: number;
  readonly enhancedNotice?: string;
  readonly hitElement?: RuleHitElement;
}
interface Rule {
  readonly createdBy?: string;
  readonly details: readonly (Formula | ((context: Context) => Formula))[];
  readonly buffs?: readonly (Buff | string)[];
  readonly defDmgIdx?: number | ((context: Context) => number);
  readonly defDmgKey?: string | ((context: Context) => string);
  readonly consDmgKey?: string;
  readonly defParams?: Json | ((context: Context) => Json);
  readonly mainAttr?: string;
  readonly enemyName?: string;
}

const formulas: Readonly<Record<string, () => Rule>> = characterDamageRules as unknown as Readonly<Record<string, () => Rule>>;
const sets: Readonly<Record<string, Partial<Record<number, Buff | readonly Buff[]>>>> = artifactSource as unknown as
  Readonly<Record<string, Partial<Record<number, Buff | readonly Buff[]>>>>;
const weapons: Readonly<Record<string, readonly Buff[] | Buff>> = Object.assign({},
  ...[swordRules, bowRules, catalystRules, claymoreRules, polearmRules].map(factory => factory(step, constant)));
const weaponClass: Readonly<Record<string, string>> = { sword: $t("panel.damage.text_672bf41f03"), claymore: $t("panel.damage.text_3db03533c2"), polearm: $t("panel.damage.text_b4cc81a2da"), bow: $t("panel.damage.text_d97da89d3d"), catalyst: $t("panel.damage.text_8f83d07fae") };
const elementNames: Readonly<Record<string, string>> = { pyro: $t("panel.damage.text_d4cfe8c82c"), hydro: $t("panel.damage.text_327b54d04f"), anemo: $t("panel.damage.text_be65bd5518"), electro: $t("panel.damage.text_5de1b913e7"), dendro: $t("panel.damage.text_91b246b5db"), cryo: $t("panel.damage.text_ce1b850700"), geo: $t("panel.damage.text_9638a2a0f9") };

const travelerEnhancedLabels: TravelerEnhancedLabels = {
  anemoCharged: $t("panel.traveler-enhanced.anemoCharged"),
  anemoPyro: $t("panel.traveler-enhanced.anemoPyro"),
  anemoHydro: $t("panel.traveler-enhanced.anemoHydro"),
  anemoElectro: $t("panel.traveler-enhanced.anemoElectro"),
  anemoCryo: $t("panel.traveler-enhanced.anemoCryo"),
  geoCharged: $t("panel.traveler-enhanced.geoCharged"),
  electroCharged: $t("panel.traveler-enhanced.electroCharged"),
  electroAftershock: $t("panel.traveler-enhanced.electroAftershock"),
  dendroCharged: $t("panel.traveler-enhanced.dendroCharged"),
  dendroLotus: $t("panel.traveler-enhanced.dendroLotus"),
  hydroChargedHigh: $t("panel.traveler-enhanced.hydroChargedHigh"),
  hydroChargedLow: $t("panel.traveler-enhanced.hydroChargedLow"),
  hydroHeal: $t("panel.traveler-enhanced.hydroHeal"),
  pyroCharged: $t("panel.traveler-enhanced.pyroCharged"),
  cryoCharged: $t("panel.traveler-enhanced.cryoCharged"),
  cryoStellarSwirl: $t("panel.traveler-enhanced.cryoStellarSwirl"),
  assumeAnemo: $t("panel.traveler-enhanced.assumeAnemo"),
  assumeAnemoSwordwind: $t("panel.traveler-enhanced.assumeAnemoSwordwind"),
  assumeGeo: $t("panel.traveler-enhanced.assumeGeo"),
  assumeElectro: $t("panel.traveler-enhanced.assumeElectro"),
  assumeDendro: $t("panel.traveler-enhanced.assumeDendro"),
  assumeHydro: $t("panel.traveler-enhanced.assumeHydro"),
  assumePyro: $t("panel.traveler-enhanced.assumePyro"),
  assumeCryo: $t("panel.traveler-enhanced.assumeCryo"),
};

export function hasGenshinDamageRule(id: number, name: string): boolean {
  const names = travelerIds.has(id) ? Object.keys(elementNames).map(element => $t("panel.damage.text_6a390a0ddd", { "element": element })) : [name];
  return names.some(key => Object.hasOwn(formulas, key) || (damageSettings.lolomicalc && Object.hasOwn(nativeRules, key)));
}
const weaponLevels = characterLevelBreakpoints.slice(0, -1);
const attributeKeys = ["hp", "atk", "def", "mastery", "recharge", "cpct", "cdmg", "dmg", "phy", "heal", "shield", "coloringDmg"];
const basePercent = ["hp", "atk", "def"];
const masteryName: Readonly<Record<string, string>> = { vaporize: $t("panel.damage.text_d8c812aa9f"), melt: $t("panel.damage.text_3ad2d041d4"), swirl: $t("panel.damage.text_46f1d54dc9"), aggravate: $t("panel.damage.text_9278c673c4"), spread: $t("panel.damage.text_6e8c43a177") };
export const genshinDamageEnemyLevel = 103;

export type DamageRow = {
  readonly title: string;
  readonly average?: number | string;
  readonly crit?: number | string;
  readonly unit?: "%";
  readonly unavailable?: true;
  readonly buffs: readonly string[];
  readonly trial?: { readonly average?: number; readonly crit?: number };
};
export interface DamageComparison {
  readonly axes: readonly string[];
  readonly axisSteps?: readonly (string | undefined)[];
  readonly cells: readonly (readonly { readonly average?: number | string; readonly crit?: number | string }[])[];
}
export interface DamageSummary {
  readonly engine?: "unified" | "lolomi" | "miao";
  readonly rows: readonly DamageRow[];
  readonly trialTitleMode?: TrialTitleMode;
  readonly enemyLevel: number;
  readonly enemyName: string;
  readonly ruleAuthors: readonly string[];
  readonly constellation?: readonly DamageRow[];
}
export type DamageEstimate =
  | (DamageSummary & { readonly selected: number; readonly comparison?: DamageComparison })
  | { readonly message: string };

class Unavailable extends Error {}

function step(start: number, delta = 0) {
  return Array.from({ length: 6 }, (_, index) => start + (delta || start / 4) * index) as unknown as RefinementLevels;
}

function constant(key: string, start: number, delta?: number) {
  return { title: $t("panel.damage.text_13b0add08b", { "key": key }), isStatic: true, refine: { [key]: step(start, delta) } };
}

function list<T>(input: T | readonly T[] | undefined): readonly T[] {
  return input === undefined ? [] : Array.isArray(input) ? input : [input as T];
}

function finite(input: unknown): number | undefined {
  if (typeof input === "string" && !/^-?\d+(?:\.\d+)?$/u.test(input)) return;
  if (typeof input !== "string" && typeof input !== "number") return;
  const value = Number(input);
  if (Number.isFinite(value)) return value;
}

function valueAt(left: unknown, right: unknown, after: number, width: number, kind: "linear" | "ascension" | "weapon") {
  const start = finite(left), end = finite(right);
  if (start === undefined || end === undefined || width < 1 || after < 0 || after > width) {
    throw new Unavailable($t("panel.damage.text_8aa26860a8"));
  }
  if (kind === "linear") return start + (end - start) * after / width;
  const steps = kind === "weapon" ? Math.ceil(width / 5) : Math.round(width / 5);
  const current = kind === "weapon" ? steps - Math.ceil((width - after) / 5) : Math.floor(after / 5);
  return start + (end - start) * current / steps;
}

function range(level: number | undefined, promote: number | undefined, levels: readonly number[]) {
  const left = promote === undefined ? undefined : levels[promote];
  const right = promote === undefined ? undefined : levels[promote + 1];
  if (!left || !right || !level || level < left || level > right) {
    throw new Unavailable($t("panel.damage.text_69dc21ea39"));
  }
  return { left, right, after: level - left, width: right - left };
}

function strictTable(table: Json) {
  return new Proxy(table, {
    get(target, key) {
      if (!Object.hasOwn(target, key)) throw new Unavailable($t("panel.damage.text_33ae56686f"));
      return target[key as string];
    },
  });
}

function talents(avatar: PanelAvatar, record: Json, archiveMeta: Json | undefined, displayed?: DisplayedTalentLevels, native = false) {
  const talent = object(record.talentData);
  const result: Json = {};
  const talentLevel: Partial<Record<typeof talentKeys[number], { level: number; original: number }>> = {};
  const levels = panelTalentLevels(avatar, record, archiveMeta, displayed);
  for (const [index, key] of talentKeys.entries()) {
    const level = levels[index];
    if (!level || level.level > 15 || !object(talent?.[key])) throw new Unavailable($t("panel.damage.text_184e1e6878"));
    talentLevel[key] = level;
    const values = Object.fromEntries(Object.entries(object(talent?.[key])!).flatMap(([label, rows]) => {
      if (!Array.isArray(rows)) return [];
      const value = rows[level.level - 1];
      if (native) return [[label, value]];
      if (Array.isArray(value) && value.length && value.every(x => finite(x) !== undefined)) return [[label, value]];
      return finite(value) === undefined ? [] : [[label, value]];
    }));
    if (!Object.keys(values).length) throw new Unavailable($t("panel.damage.text_b2a3d21dca"));
    result[key] = native ? values : strictTable(values);
  }
  return { ...result, talentLevel };
}

function equipment(avatar: PanelAvatar, isolated = false, unified = false) {
  const count = Object.create(null) as Record<string, number>;
  const stats: { readonly key: string; readonly value: number }[] = [];
  for (const item of Object.values(avatar.artis)) {
    const properties = artifactStatRecord(item);
    if (!properties.main || item.scoreReady === false || properties.unrecognized || !item.set) {
      throw new Unavailable($t("panel.damage.text_57da007cff"));
    }
    stats.push(properties.main, ...properties.subs);
    count[item.set] = (count[item.set] ?? 0) + 1;
  }
  const pieces = Object.fromEntries(Object.entries(count).flatMap(([name, size]) =>
    size >= 2 ? [[name, size >= 4 ? 4 : 2]] : []));
  const buffs: Buff[] = [];
  for (const [name, size] of Object.entries(pieces)) {
    for (const number of size === 4 ? [2, 4] : [2]) {
      const fallback=list(sets[name]?.[number]);
      const buffsForSet = unified ? resolveArtifactEffects(name,number,fallback)
        : isolated ? nativeArtifactEffects(name, number) as readonly Buff[] : fallback;
      for (const row of buffsForSet) {
        buffs.push({ ...row, elementalSource: { kind: "artifact", name, tier: number },
          title: row.isStatic ? row.title : `${name}${number}：${row.title}` });
      }
    }
  }
  return { pieces, stats, buffs };
}

function weaponBuffs(name: string, refinement: number) {
  return list(weapons[name]).map(row => {
    const data = { ...row.data };
    for (const [key, values] of Object.entries(row.refine ?? {})) {
      const value = finite(values[refinement - 1]);
      if (value === undefined) throw new Unavailable($t("panel.damage.text_a0d68c1291"));
      data[key] = value * (row.buffCount || 1);
    }
    return { ...row, data, title: typeof row.title === "string" && !row.title.includes("：") ? `${name}：${row.title}` : row.title };
  });
}

function readInitial(avatar: PanelAvatar, detail: Json, weapon: Json, buffs: readonly Buff[],
  other: Pick<ReturnType<typeof equipment>, "stats">, originalBase?: Record<string, number>) {
  const record = Object.fromEntries(attributeKeys.map(key => [key, { base: 0, plus: 0, pct: 0 }]));
  function add(key: string, input: unknown, natural = false) {
    const mapped = /^(.*?)(Base|Plus|Pct)$/u.exec(key);
    const group = record[mapped?.[1] ?? key];
    if (!group) return;
    const value = finite(input);
    if (value === undefined) throw new Unavailable($t("panel.damage.text_38b5ebc2a6"));
    const suffix = mapped?.[2];
    if (originalBase && (suffix === "Base" || natural)) {
      const attr = mapped?.[1] ?? key;
      originalBase[attr] = (originalBase[attr] ?? 0) + value;
    }
    if (suffix === "Base") group.base += value;
    else if (suffix === "Pct") group.pct += value;
    else group.plus += value;
  }

  const attrs = object(detail.attr);
  const data = object(attrs?.details);
  const lv = range(avatar.level, avatar.promote, characterLevelBreakpoints);
  const charLeft = data?.[`${lv.left}+`] ?? data?.[lv.left];
  const charRight = data?.[lv.right];
  const keys = attrs?.keys;
  const ascension = Array.isArray(keys) ? text(keys[3]) : text(object(keys)?.[3]);
  if (!Array.isArray(charLeft) || !Array.isArray(charRight) || !ascension) {
    throw new Unavailable($t("panel.damage.text_72f988f2b6"));
  }
  add("recharge", 100, true); add("cpct", 5, true); add("cdmg", 50, true);
  for (const [index, key] of ["hpBase", "atkBase", "defBase", ascension].entries()) {
    add(key, valueAt(charLeft[index], charRight[index], lv.after, lv.width, index === 3 ? "ascension" : "linear"), !/^(?:hp|atk|def)/u.test(key));
  }
  const characterExtras: Readonly<Record<number, Json>> = {
    10000119: { mastery: 200 }, 10000122: { mastery: 100 }, 10000136: { mastery: 100 },
  };
  const traveler = { mastery: 15, hpBase: 50, atkBase: 7, cpct: 10, cdmg: 20, recharge: 20, hpPct: 20, atkPct: 20, defPct: 20 };
  for (const [key, value] of Object.entries([10000005, 10000007].includes(avatar.id) ? traveler : characterExtras[avatar.id] ?? {})) add(key, value, !key.endsWith("Pct"));

  const weaponLevelsRow = range(avatar.weapon?.level, avatar.weapon?.promote, weaponLevels);
  const wAttr = object(weapon.attr);
  for (const [key, source, kind] of [
    ["atkBase", object(wAttr?.atk), "linear"], [text(wAttr?.bonusKey), object(wAttr?.bonusData), "weapon"],
  ] as const) {
    if (!key) continue;
    const { left, right, after, width } = weaponLevelsRow;
    add(key, valueAt(source?.[`${left}+`] ?? source?.[left], source?.[right], after, width, kind));
  }

  for (const { key, value } of other.stats) {
    if (elementNames[key]) {
      if (key === avatar.elem) add("dmg", value);
      else if (["hydro", "pyro", "cryo", "electro"].includes(key)) add("coloringDmg", value);
    } else add(basePercent.includes(key) ? `${key}Pct` : key, value);
  }
  for (const buff of buffs) {
    if (!buff.isStatic || (buff.elem && elementNames[avatar.elem] !== buff.elem && avatar.elem !== buff.elem)) continue;
    for (const [key, value] of Object.entries(buff.data ?? {})) add(key, value);
  }
  const attr: Json = { staticAttr: record };
  for (const [key, row] of Object.entries(record)) {
    attr[key] = row.base * (1 + row.pct / 100) + row.plus;
    if (basePercent.includes(key)) attr[`${key}Base`] = row.base;
  }
  return attr;
}

async function sourceData(theme: PanelTheme, avatar: PanelAvatar, name: string) {
  const load = theme.metadata;
  if (!load || !avatar.weapon) throw new Unavailable($t("panel.damage.text_3b7daabc52"));
  const charPath = name.split("/");
  const detail = await load("meta-gs", "character", ...charPath, "data.json");
  const expectedName = travelerIds.has(avatar.id) ? $t("panel.damage.text_4bf6868aa0") : avatar.name;
  if (text(detail.name) !== expectedName) throw new Unavailable($t("panel.damage.text_f1a712fabe"));
  const weaponType = text(detail.weapon) || text(object(theme.characters[avatar.id])?.weapon);
  if (!Object.hasOwn(weaponClass, weaponType)) throw new Unavailable($t("panel.damage.text_238861f81e"));
  const weapon = await load("meta-gs", "weapon", weaponType, avatar.weapon.name, "data.json");
  if (text(weapon.name) !== avatar.weapon.name) throw new Unavailable($t("panel.damage.text_5693ee7958"));
  return { detail, weapon, weaponType };
}

async function panelTables(theme: PanelTheme, avatar: PanelAvatar, name: string,
  pinned?: Awaited<ReturnType<typeof readNativeTables>>) {
  try { return await sourceData(theme, avatar, name); }
  catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    const data = pinned ?? await readNativeTables(name, avatar, theme.metadata);
    if (!data?.weapon) throw error;
    return { ...data, weapon: data.weapon };
  }
}

function normalBuffs(items: readonly (Buff | string)[]) {
  return items.flatMap(item => {
    if (typeof item === "string") {
      if (!masteryName[item]) return [];
      const bonus = item === "aggravate" || item === "spread" ? $t("panel.damage.text_66b2e73674") + item + "num]" : "";
      return [{ title: $t("panel.damage.text_44ed7601fd", { "value1": masteryName[item], "item": item, "bonus": bonus }), mastery: item, sort: 9, data: {} } satisfies Buff];
    }
    return [{ ...item, data: { ...item.data } }];
  }).sort((a, b) => (a.sort ?? 1) - (b.sort ?? 1));
}

const resultValue = (value: unknown): number | string | undefined => {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  return typeof value === "string" && /^\d+(?:\.\d+)?%$/u.test(value) ? value : undefined;
};

async function panelInputs(avatar: PanelAvatar, theme: PanelTheme, engine?: DamageSettings["engineMode"], unified = engine === "auto") {
  if (!Object.hasOwn(elementNames, avatar.elem)) throw new Unavailable($t("panel.damage.text_05dab5d573"));
  const cons = avatar.cons;
  const equippedWeapon = avatar.weapon;
  if (!equippedWeapon?.affix || cons === undefined || !Object.keys(avatar.artis).length) {
    throw new Unavailable($t("panel.damage.text_59db9f4d4e"));
  }
  const name = travelerIds.has(avatar.id) ? $t("panel.damage.text_2693821b85", { "elem": avatar.elem }) : avatar.name;
  const selectEngine = engine !== undefined;
  const [catalog, selected] = await Promise.all([
    selectEngine || unified ? readNativeTables(name, avatar, theme.metadata) : undefined,
    selectEngine && damageSettings.lolomicalc ? readNativeRule(name) : undefined,
  ]);
  const native = selectEngine && !!catalog && engine !== "miao";
  if (engine === "lolomi" && !native) {
    throw new Unavailable($t("panel.damage.text_29d3c6ee8c"));
  }
  const inherited = Object.hasOwn(formulas, name) ? formulas[name]!() : undefined;
  let rule = (selected as Rule | undefined) ?? inherited;
  if (!rule) throw new Unavailable($t("panel.damage.text_fda9dda0c5"));
  if (travelerIds.has(avatar.id)) {
    rule = resolveTravelerEnhancedRule(avatar, rule as unknown as CharacterRule, travelerEnhancedLabels) as unknown as Rule;
  }

  const tables = selectEngine ? await panelTables(theme, avatar, name, catalog) : await sourceData(theme, avatar, name);
  const gear = equipment(avatar);
  const nativeGear = unified ? equipment(avatar,native,true) : native ? equipment(avatar, true) : gear;
  const setMissing = (set: string, size: number) =>
    unified ? !resolveArtifactEffects(set,size,list(sets[set]?.[size])).length : native ? !nativeArtifactEffects(set, size).length : !Object.hasOwn(sets, set) || !sets[set]?.[size];
  if (avatar._source === "change" && Object.entries(gear.pieces).some(([set, count]) =>
    setMissing(set, 2) || (count === 4 && setMissing(set, 4)))) {
    throw new Unavailable($t("panel.damage.text_8ea76e2648"));
  }
  const weapon = { ...equippedWeapon, type: tables.weaponType, typeName: weaponClass[tables.weaponType] };
  const originalWeapon = weaponBuffs(weapon.name, equippedWeapon.affix);
  const selectedWeapon = unified ? resolveWeaponEffects(weapon.name,catalog?.weapon??tables.weapon,equippedWeapon.affix,originalWeapon)
    : catalog?.weapon ? nativeWeaponEffects(weapon.name, catalog.weapon, equippedWeapon.affix) as Buff[] : undefined;
  const staticWeapon = selectedWeapon?.length ? selectedWeapon : originalWeapon;
  const dynamicWeapon = unified ? selectedWeapon ?? originalWeapon : native ? selectedWeapon ?? [] : staticWeapon;
  if(unified&&gear.pieces['饰金之梦']===4){
    const definition=rule;
    rule={...definition,defParams:context=>({mArtisDiffCount:native?3:2,
      ...(typeof definition.defParams==='function'?definition.defParams(context):definition.defParams)})};
  }
  const modifierAliases=unified&&!selected?reactionModifierAliases:undefined;
  const roleBuffs=modifierAliases?(rule.buffs??[]).map(buff=>typeof buff==='string'?buff:normalizeModifierFields(buff)):rule.buffs??[];
  const allBuffs = [...roleBuffs.map(buff => typeof buff === "string" ? buff
    : { ...buff, elementalSource: { kind: "character" as const, name } }),
    ...dynamicWeapon.map(buff => ({ ...buff, elementalSource: { kind: "weapon" as const, name: weapon.name } })),
    ...nativeGear.buffs];
  const staticSets = Object.entries(gear.pieces).flatMap(([set, count]) => (count === 4 ? [2, 4] : [2]).flatMap(size => {
    const effects = selectEngine ? nativeArtifactEffects(set, size) as readonly Buff[] : [];
    return unified ? resolveArtifactEffects(set,size,list(sets[set]?.[size])) : effects.length ? effects : Object.hasOwn(sets, set) ? list(sets[set]?.[size]) : [];
  }));
  // Production's Lolomi reads the Miao panel's static numbers, then adds its own dynamic rules.
  const staticBuffs = [...inherited?.buffs ?? [], ...staticWeapon, ...staticSets]
    .filter((item): item is Buff => typeof item !== "string");
  const starting = readInitial(avatar, tables.detail, tables.weapon, staticBuffs, gear);
  const hitElements = new Set(rule.details.flatMap(detail =>
    typeof detail !== "function" && detail.hitElement ? [detail.hitElement] : []));
  const elementalStarting = new Map([...hitElements].map(element => [element,
    readInitial({ ...avatar, elem: element }, tables.detail, tables.weapon, staticBuffs, gear)]));
  return { cons, rule, tables, gear, weapon, allBuffs, starting, elementalStarting,
    native, catalog, usesNativeRule: !!selected, modifierAliases };
}

export async function readOriginalPanelNumbers(avatar: PanelAvatar, theme: PanelTheme, { sourceOnly = false } = {}) {
  try {
    const name = travelerIds.has(avatar.id) ? $t("panel.damage.text_2693821b85", { "elem": avatar.elem }) : avatar.name;
    const tables = sourceOnly ? await sourceData(theme, avatar, name) : await panelTables(theme, avatar, name);
    const gear = equipment(avatar);
    const rule = Object.hasOwn(formulas, name) ? formulas[name]!() : undefined;
    const buffs = [...(rule?.buffs ?? []), ...weaponBuffs(avatar.weapon!.name, avatar.weapon?.affix ?? 1), ...gear.buffs];
    const base: Record<string, number> = {};
    const values = readInitial(avatar, tables.detail, tables.weapon,
      buffs.filter((item): item is Buff => typeof item !== "string"), gear, base);
    return { values, base };
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
  }
}

export async function readOriginalWeapon(avatar: PanelAvatar, theme: PanelTheme) {
  try {
    const name = travelerIds.has(avatar.id) ? $t("panel.damage.text_2693821b85", { "elem": avatar.elem }) : avatar.name;
    const { weapon, weaponType } = await panelTables(theme, avatar, name);
    const { left, right, after, width } = range(avatar.weapon?.level, avatar.weapon?.promote, weaponLevels);
    const attr = object(weapon.attr);
    const atk = object(attr?.atk);
    const bonus = object(attr?.bonusData);
    return { weapon, weaponType,
      attack: valueAt(atk?.[`${left}+`] ?? atk?.[left], atk?.[right], after, width, "linear"),
      bonusKey: text(attr?.bonusKey),
      bonus: bonus ? valueAt(bonus[`${left}+`] ?? bonus[left], bonus[right], after, width, "weapon") : undefined,
    };
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
  }
}

export async function readTeamPanelProperties(avatar: PanelAvatar, theme: PanelTheme) {
  if (!Object.hasOwn(elementNames, avatar.elem) || !avatar.weapon?.affix) return;
  const original = await readOriginalPanelNumbers(avatar, theme, { sourceOnly: true });
  if (!original) return;
  const keys = ["hp", "hpBase", "atk", "atkBase", "def", "defBase", "mastery", "cpct", "cdmg", "heal", "recharge", "phy", "dmg"] as const;
  const entries = keys.map(key => [key, finite(original.values[key])] as const);
  if (entries.some(([, value]) => value === undefined)) return;
  return Object.fromEntries(entries) as Record<typeof keys[number], number>;
}

export async function readLegacyArtifactRuleProperties(avatar: PanelAvatar, theme: PanelTheme) {
  try {
    const { starting } = await panelInputs(avatar, theme);
    return ["hp", "cpct", "cdmg", "mastery", "recharge"].flatMap(key => {
      const number = finite(starting[key]);
      return number === undefined ? [] : [{ key, value: String(number) }];
    });
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    // Scoring needs the source panel numbers even when this character has no
    // legacy damage formula. Do not require unrelated talent callbacks for it.
    const original = await readOriginalPanelNumbers(avatar, theme);
    if (!original) return [];
    return ["hp", "cpct", "cdmg", "mastery", "recharge"].flatMap(key => {
      const number = finite(original.values[key]);
      return number === undefined ? [] : [{ key, value: String(number) }];
    });
  }
}

export async function readChangedPanelProperties(avatar: PanelAvatar, theme: PanelTheme): Promise<readonly PanelProperty[]> {
  try {
    const { starting } = await panelInputs(avatar, theme);
    const elemental = finite(starting.dmg), physical = finite(starting.phy);
    const damage = physical !== undefined && elemental !== undefined && physical > elemental ? "phy" : "dmg";
    return ["hp", "atk", "def", "mastery", "cpct", "cdmg", "recharge", damage].flatMap(key => {
      const number = finite(starting[key]);
      if (number === undefined) return [];
      const plain = ["hp", "atk", "def", "mastery"].includes(key);
      const base = finite(starting[`${key}Base`]);
      const format = (amount: number) => amount.toFixed(key === "hp" ? 0 : 1);
      return [{
        key: key === "dmg" ? avatar.elem : key,
        value: `${format(number)}${plain ? "" : "%"}`,
        ...(base !== undefined && { base: format(base), plus: format(number - base) }),
      }];
    });
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    try {
      const name = travelerIds.has(avatar.id) ? $t("panel.damage.text_2693821b85", { "elem": avatar.elem }) : avatar.name;
      const { detail, weapon } = await sourceData(theme, avatar, name);
      const starting = readInitial(avatar, detail, weapon, [], { stats: [] });
      return basePercent.flatMap(key => {
        const base = finite(starting[`${key}Base`]);
        return base === undefined ? [] : [{ key, value: "", base: base.toFixed(key === "hp" ? 0 : 1) }];
      });
    } catch (fallback) {
      if (fallback instanceof Unavailable) return [];
      throw fallback;
    }
  }
}

interface EstimateOptions {
  readonly realTeam?: RealTeamBinding;
  readonly includeComparison?: boolean;
  readonly ranking?: boolean;
  readonly displayedTalent?: DisplayedTalentLevels;
  readonly useMiao?: boolean;
}

export async function estimatePanelDamage(avatar: PanelAvatar, theme: PanelTheme, row?: number,
  enemyLevel = genshinDamageEnemyLevel, options: EstimateOptions = {}): Promise<DamageEstimate> {
  return estimateWithEngine(avatar, theme, row, enemyLevel, options, options.useMiao ? undefined : damageSettings.engineMode);
}

function trialPercent(current: DamageRow["average"], baseline: DamageRow["average"]) {
  const percentLabel = /^\d+(?:\.\d+)?%$/u;
  if (typeof current === "string" && typeof baseline === "string" && percentLabel.test(current) && percentLabel.test(baseline)) {
    current = Number(current.slice(0, -1));
    baseline = Number(baseline.slice(0, -1));
  }
  if (typeof current !== "number" || typeof baseline !== "number" || baseline <= 0) return;
  const percent = (current - baseline) / baseline * 100;
  if (Number.isFinite(percent)) return Number(percent.toFixed(1));
}

export function damageTrialLabel(percent: number | undefined) {
  if (percent === undefined) return;
  const direction = percent > 0 ? "↑ " : percent < 0 ? "↓ " : "";
  return `${direction}${Math.abs(percent).toFixed(1)}%`;
}

export async function estimateTrialDamage(original: PanelAvatar, avatar: PanelAvatar, theme: PanelTheme, row?: number,
  enemyLevel = genshinDamageEnemyLevel, options: EstimateOptions = {}): Promise<DamageEstimate> {
  const current = await estimatePanelDamage(avatar, theme, row, enemyLevel, options);
  if (!("rows" in current)) return current;
  const baseline = await estimateWithEngine(original, theme, undefined, enemyLevel,
    { ...options, displayedTalent: undefined, includeComparison: false }, options.useMiao ? undefined : current.engine === "unified" ? "auto" : current.engine);
  if (!("rows" in baseline) || baseline.engine !== current.engine || baseline.enemyName !== current.enemyName) return current;
  const byTitle = Map.groupBy(baseline.rows, value => value.title);
  const currentByTitle = Map.groupBy(current.rows, value => value.title);
  const occurrences = new Map<string, number>();
  const rows = current.rows.map(value => {
    const next = occurrences.get(value.title) ?? 0;
    occurrences.set(value.title, next + 1);
    const matches = byTitle.get(value.title);
    const before = matches?.length === currentByTitle.get(value.title)?.length ? matches?.[next] : undefined;
    if (!before || before.unavailable || value.unavailable || before.unit !== value.unit) return value;
    const average = trialPercent(value.average, before.average), crit = trialPercent(value.crit, before.crit);
    return average === undefined && crit === undefined ? value : { ...value, trial: { average, crit } };
  });
  return { ...current, rows };
}

function prepareCalculationContext(avatar: PanelAvatar, theme: PanelTheme, inputs: Awaited<ReturnType<typeof panelInputs>>,
  displayedTalent: DisplayedTalentLevels | undefined, enemyLevel: number) {
  const {cons,rule,tables,gear,weapon,allBuffs,starting,elementalStarting,native,catalog,usesNativeRule,modifierAliases}=inputs;
  const talentData = native && catalog ? catalog.detail : tables.detail;
  const archiveMeta = object(theme.characters[avatar.id]);
  const talent = talents(avatar, talentData, archiveMeta, displayedTalent, !!native);
  const character = { ...tables.detail, elem: avatar.elem, weaponTypeName: weaponClass[tables.weaponType] };
  const attributes = native ? nativeAttr as unknown as typeof DmgAttr : DmgAttr;
  const getDamage = native ? nativeCalc.getDmgFn : usesNativeRule ? miaoWithNativeRule : DmgCalc.getDmgFn;
  const originalAttr = attributes.getAttr({ originalAttr: undefined, attr: starting, weapon, char: character, game: "gs" });
  const elementalOriginal = new Map([...elementalStarting].map(([element, initial]) => {
    const projected = attributes.getAttr({ originalAttr, game: "gs" });
    const target = attributes.getAttr({ attr: initial, weapon, char: character, game: "gs" });
    // Only elemental bonus changes. Character identity, weapon branches and all
    // other static attributes still belong to the original Anemo traveler.
    projected.dmg = target.dmg;
    const staticDamage: { plus: number; pct: number } = { pct: 0, ...target.staticAttr.dmg };
    projected.staticAttr = { ...projected.staticAttr, dmg: staticDamage };
    return [element, projected] as const;
  }));
  const base = { characterName: avatar.name, level: avatar.level, cons, talent, trees: {}, weapon,
    region: text(tables.detail.region), allegiance: text(tables.detail.allegiance) };
  const defaults = typeof rule.defParams === "function" ? rule.defParams(base) : rule.defParams;
  const defaultIdx = typeof rule.defDmgIdx === "function" ? rule.defDmgIdx(base) : rule.defDmgIdx;
  const defaultKey = typeof rule.defDmgKey === "function" ? rule.defDmgKey(base) : rule.defDmgKey;
  function calc(params: Json = {}, skill = "", incAttr = "", reduceAttr = "", meta = base, hitElement?: RuleHitElement) {
    const normal = normalBuffs(allBuffs);
    const buffs = hitElement ? projectElementalBuffs(normal, {
      ownerElement: avatar.elem as GenshinElement, hitElement, params,
    }) : normal;
    const source = hitElement ? elementalOriginal.get(hitElement) : originalAttr;
    if (!source) throw new TypeError("elemental-hit-missing-static-attributes");
    const result = attributes.calcAttr({ originalAttr: source, buffs, artis: gear.pieces, meta, params, talent: skill, incAttr, reduceAttr, game: "gs" });
    if (hitElement) {
      // The projection has already selected the matching elemental reductions.
      // Ordinary direct hits read kx; do not invoke coloringDmg's mixed pool.
      result.attr.kx += result.attr.fykx;
      result.attr.fykx = 0;
    }
    const ds = { ...attributes.getDs(result.attr, meta, params), ...{ talent: meta.talent, artis: gear.pieces } };
    return { ...result, ds };
  }
  function calculate(formula: Formula, params: Json, inc = "", reduce = "", meta = base, level = enemyLevel) {
    const { ds, attr, msg } = calc(params, formula.talent, inc, reduce, meta, formula.hitElement);
    if (!formula.dmg || (formula.check && !formula.check(ds))) return;
    const hit = getDamage({ ds, attr, level: avatar.level, enemyLv: level, showDetail: false, game: "gs", params, reactionModifiers:modifierAliases });
    const result = object(formula.dmg(ds, hit as ReturnType<typeof DmgCalc.getDmgFn>));
    const note = result?.type === "text" && object(result.avg);
    const narrated = typeof result?.avg === "string" ? text(result.avg)
      : note ? Object.entries(note).flatMap(([name, count]) => typeof count === "number" ? [`${name}×${count}`] : []).join("、") || $t("panel.damage.text_907a406be1")
      : undefined;
    const notices = [...msg];
    if (params._realTeamApplied) notices.push($t("panel.damage.real-team-notice"));
    if (travelerIds.has(avatar.id)) notices.push($t("panel.traveler-enhanced.attributeAssumptions"));
    if (formula.enhancedNotice) notices.push($t("panel.traveler-enhanced.conditionNote", { condition: formula.enhancedNotice }));
    return { ds, msg: notices, average: resultValue(result?.avg) ?? (result?.type === "text" ? narrated : undefined), crit: resultValue(result?.dmg), unit: result?.unit === "%" ? "%" as const : undefined };
  }
  return {calc,calculate,base,defaults,defaultIdx,defaultKey,rule,talent,talentData,archiveMeta,starting,usesNativeRule,environment:{talent,starting,allBuffs,native,modifierAliases}};
}

async function estimateWithEngine(avatar: PanelAvatar, theme: PanelTheme, row: number | undefined, enemyLevel: number,
  options: EstimateOptions, engine: DamageSettings["engineMode"] | undefined): Promise<DamageEstimate> {
  const { includeComparison = true, ranking = false, displayedTalent } = options;
  let tryMiao = engine === "auto";
  const retry = async () => {
    if (!tryMiao) return;
    const result = await estimateWithEngine(avatar, theme, row, enemyLevel, options, "miao").catch(() => undefined);
    if (result && "rows" in result) return engine === "auto" ? {...result,engine:"unified" as const} : result;
  };
  try {
    const inputs=await panelInputs(avatar, theme, engine);
    const { cons, rule, tables, gear, weapon, allBuffs, starting, native, catalog, usesNativeRule } = inputs;
    tryMiao &&= native;
    const primary=prepareCalculationContext(avatar,theme,inputs,displayedTalent,enemyLevel);
    const {calc,base,defaults,defaultIdx,defaultKey,talent,talentData,archiveMeta}=primary;
    const contexts=[primary];
    if(engine==='auto'&&usesNativeRule&&!ranking){
      try{const inputs=await panelInputs(avatar,theme,undefined,true);
        contexts.push(prepareCalculationContext(avatar,theme,inputs,displayedTalent,enemyLevel));
      }catch(error){if(!(error instanceof Unavailable))throw error;}
    }
    const referenced = new Set<string>();
    for (const context of contexts) {
      const scan = (params: Json | undefined) => { for (const key of Object.keys(params ?? {})) if (/_(best|mid|low)$/.test(key)) referenced.add(key.replace(/_(best|mid|low)$/, '')); };
      scan(context.defaults);
      for (const formula of context.rule.details) if (typeof formula !== 'function') {
        try { scan(typeof formula.params === 'function' ? formula.params(context.base) : formula.params); } catch {}
      }
    }
    const realTeam = usesNativeRule && !ranking ? await prepareRealTeam(options.realTeam, avatar, async teammate => {
      const ownInputs = await panelInputs(teammate, theme, engine);
      const own = prepareCalculationContext(teammate, theme, ownInputs, undefined, enemyLevel);
      const {attr} = own.calc(own.defaults);
      const values: Record<string,number> = {};
      for (const key of ['hp','atk','def','mastery','recharge','cpct','cdmg','dmg','heal']) {
        const value = attr[key];
        if (value !== undefined) values[key] = typeof value === 'number' ? value : Number(value);
      }
      values.atkBase = attr.atk.base;
      values.hpBase = Number(object(attr.hp)?.base);
      const levels = panelTalentLevels(teammate, own.talentData, own.archiveMeta);
      const talent = Object.fromEntries(talentKeys.map((key,index) => [key, levels[index]?.level]));
      return {attr:values, detail:own.talentData, talent};
    }, referenced) : undefined;
    const owners=new WeakMap<Formula,typeof primary>();
    const calculate=(formula:Formula,params:Json,inc='',reduce='',meta=base,level=enemyLevel)=>{
      const context=owners.get(formula)??primary;
      return context.calculate(formula,params,inc,reduce,meta===base?context.base:meta,level);
    };
    const titles: DamageRow[] = [];
    const scenarios: ({ formula: Formula; params: Json } | undefined)[] = [];
    const contributors = new Set<typeof primary>();
    let preferred = -1;
    const seenScenes=new Set<string>();
    for(const context of contexts){
      for (const [index, raw] of context.rule.details.entries()) {
        if (ranking && (defaultKey ? typeof raw === "function" || raw.dmgKey !== defaultKey
          : index !== (typeof defaultIdx === "number" && defaultIdx >= 0 ? defaultIdx : 0))) continue;
        let label = typeof raw !== "function" && typeof raw.title === "string" ? raw.title : $t("panel.damage.text_e267fc53d4", { "value1": index + 1 });
        try {
          if (typeof raw !== "function" && (raw.isStatic || (raw.cons && cons < raw.cons))) continue;
          const formula = typeof raw === "function" ? raw({ ...context.calc().ds, profile: { ...avatar, attr: context.starting } }) : raw;
          if (formula.isStatic || (formula.cons && cons < formula.cons) || !formula.dmg) continue;
          const params = applyRealTeam({ ...context.defaults, ...(typeof formula.params === "function" ? formula.params(context.base) : formula.params) }, context.usesNativeRule ? realTeam : undefined);
          const identity=calculationSceneKey(formula,params,context.environment);
          if(context!==primary&&identity&&seenScenes.has(identity))continue;
          owners.set(formula,context);
          const outcome = calculate(formula, params);
          if (!outcome) continue;
          const { ds, msg, average, crit, unit } = outcome;
          label = text(typeof formula.title === "string" ? formula.title : formula.title(ds)) || label;
          if (params._realTeam === "all" && !params._isTierCompare) label = label.replace(/^(高配|中配|低配|标配)\s*/, "");
          if(context===primary&&(defaultKey && (!native || ranking) ? formula.dmgKey === defaultKey && preferred < 0 : index === defaultIdx)) preferred = titles.length;
          if(identity)seenScenes.add(identity);
          scenarios.push({ formula, params });
          titles.push(average !== undefined || crit !== undefined
            ? { title: label, average, crit, ...(unit && { unit }), buffs: msg.map(text).filter(Boolean) }
            : { title: label, unavailable: true, buffs: [] });
          if (average !== undefined || crit !== undefined) contributors.add(context);
        } catch {
          scenarios.push(undefined);
          titles.push({ title: label, unavailable: true, buffs: [] });
        }
      }
    }
    if (row !== undefined && (row < 1 || row > titles.length)) {
      return { message: $t("panel.damage.text_92a1af488e", { "name": avatar.name, "length": titles.length }) };
    }
    if (!titles.some(entry => !entry.unavailable)) {
      return await retry() ?? { message: $t("panel.damage.text_b44fefdcbb") };
    }
    const selected = row === undefined ? (preferred < 0 ? titles.findIndex(entry => !entry.unavailable) : preferred) : row - 1;
    let comparison: DamageComparison | undefined;
    const selectedScenario = scenarios[selected];
    const keys = (rule.mainAttr || "atk,cpct,cdmg").split(",").filter(key => Object.hasOwn(propertyLabels, key));
    if (!ranking && includeComparison && selectedScenario && !titles[selected]?.unavailable && keys.length >= 2 &&
        (!native || typeof titles[selected]?.average === "number")) {
      const { formula, params } = selectedScenario;
      const { attrMap } = damageAttributes.getMeta("gs", "arti");
      comparison = {
        axisSteps: keys.map(key => {
          const attr = attrMap[key];
          if (attr) return attr.value.toFixed(2) + (key === "mastery" ? "" : "%");
        }),
        axes: keys.map(key => propertyLabels[key]!),
        cells: keys.map(reduce => keys.map(inc => {
          if (reduce === inc) return {};
          try {
            const result = calculate(formula, params, inc, reduce);
            return { average: result?.average, crit: result?.crit };
          } catch {
            return {};
          }
        })),
      };
    }
    let constellation: DamageRow[] | undefined;
    if (native && !ranking && damageSettings.conscompare && typeof rule.defDmgIdx === "number" && rule.defDmgIdx > 0) {
      const comparisonKey = text(rule.consDmgKey).trim();
      const preferred = comparisonKey ? rule.details.findIndex(item => {
        if (typeof item === "function") return false;
        try { return text(typeof item.title === "string" ? item.title : item.title({ cons })).includes(comparisonKey); }
        catch { return false; }
      }) : -1;
      const rowIndex = preferred >= 0 ? preferred : rule.defDmgIdx;
      const raw = rule.details[rowIndex];
      function atConstellation(value: number) {
        if (!raw) return;
        try {
          const refreshedTalent = Object.fromEntries(talentKeys.map(key => [key, talent.talentLevel[key]?.original]));
          const profile = { ...avatar, cons: value, refreshedTalent };
          const meta = { ...base, cons: value, talent: talents(profile, talentData, archiveMeta, undefined, true) };
          const formula = typeof raw === "function" ? raw({ ...calc({}, "", "", "", meta).ds, profile }) : raw;
          if (formula.isStatic || (formula.cons && value < formula.cons)) return;
          const localDefaults = typeof rule.defParams === "function" ? rule.defParams(meta) : rule.defParams;
          const params = { ...localDefaults, ...(typeof formula.params === "function" ? formula.params(meta) : formula.params) };
          const result = calculate(formula, params, "", "", meta, genshinDamageEnemyLevel);
          if (typeof result?.average !== "number") return;
          const title = typeof formula.title === "string" ? formula.title : formula.title(result.ds);
          return { title: text(title), average: result.average, crit: typeof result.crit === "number" ? result.crit : 0 };
        } catch { return; }
      }
      const here = atConstellation(cons);
      const previous = cons > 0 ? atConstellation(cons - 1) : undefined;
      const next = cons < 6 ? atConstellation(cons + 1) : undefined;
      if (here && (previous || next)) {
        type Point = NonNullable<ReturnType<typeof atConstellation>>;
        const rowFor = (title: string, point: Point): DamageRow =>
          ({ title, average: Math.floor(point.average), crit: Math.floor(point.crit), buffs: [] });
        const change = (from: Point, to: Point) => from.average ? (to.average - from.average) / from.average * 100 : 0;
        constellation = [rowFor($t("panel.damage.text_43054c488b") + here.title, here)];
        if (previous && cons > 1) constellation.push(rowFor(
          $t("panel.damage.text_7ef44b473c", { "value1": cons - 1, "value2": Math.abs(change(here, previous)).toFixed(2) }), previous));
        if (next) constellation.push(rowFor($t("panel.damage.text_7e0f093936", { "value1": cons + 1, "value2": Math.abs(change(here, next)).toFixed(2) }), next));
        const zero = cons === 1 ? previous : cons > 1 ? atConstellation(0) : undefined;
        if (zero && zero.average > 0) constellation.push(rowFor($t("panel.damage.text_ca0cbbf12f", { "value1": change(zero, here).toFixed(2) }), zero));
        contributors.add(primary);
      }
    }
    const ruleAuthors = [...new Set(contexts.filter(context => contributors.has(context)).flatMap(context =>
      text(context.rule.createdBy || (context.usesNativeRule ? $t("panel.damage.text_07dcbca64a") : "")).split("&").map(name => name.trim())
        .filter(name => name && name !== "喵喵")))];
    return { rows: titles, selected, enemyLevel, enemyName: text(rule.enemyName) || $t("panel.damage.text_ea05b7f949"), ruleAuthors, comparison, constellation,
      engine: engine === "auto" ? "unified" : native ? "lolomi" : "miao" };
  } catch (error) {
    const fallback = await retry();
    if (fallback) return fallback;
    if (error instanceof Unavailable) return { message: error.message };
    throw error;
  }
}
