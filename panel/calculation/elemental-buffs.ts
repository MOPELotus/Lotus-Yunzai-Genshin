import type { RuleBuff, RuleContext } from "../miao/damage/rule-types.ts";
import { getTianmeiDmg } from "../lolomi/rules/util.ts";
import { Format } from "../miao/damage/compat.ts";

export type GenshinElement = "anemo" | "geo" | "electro" | "dendro" | "hydro" | "pyro" | "cryo";
type HitElement = "pyro" | "hydro" | "electro" | "cryo";
export interface ElementalBuffScene {
  readonly ownerElement: GenshinElement;
  readonly hitElement: HitElement;
  readonly params: Readonly<Record<string, unknown>>;
}
const names: Readonly<Record<GenshinElement, string>> = { anemo: "风", geo: "岩", electro: "雷", dendro: "草", hydro: "水", pyro: "火", cryo: "冰" };
function element(value: unknown): GenshinElement | undefined {
  if (typeof value !== "string") return;
  if (Object.hasOwn(names, value)) return value as GenshinElement;
  return (Object.keys(names) as GenshinElement[]).find(key => names[key] === value);
}
function elements(value: unknown) {
  return (Array.isArray(value) ? value : [value]).flatMap(value => { const key = element(value); return key ? [key] : []; });
}
const projectedField = /^(?:dmg|coloringDmg|kx|fykx|cpct|cdmg)(?:Plus|Pct|Inc)?$/u;
const reviewed: Readonly<Record<"weapon" | "artifact" | "character", Readonly<Record<string, readonly string[]>>>> = {
  weapon: {
    暗巷闪光: ["dmg"], 宗室长剑: ["cpct"], 匣里龙吟: ["dmg"], 铁蜂刺: ["dmg"], 黎明神剑: ["cpct"], 冷刃: ["dmg"],
    雾切之回光: ["dmg"], 苍古自由之誓: ["dmg"], 赦罪: ["dmg"], 岩峰巡歌: ["dmg"], 苍耀: ["cdmg"], 白湖冬羽: ["cdmg"],
    星锋剑: ["cdmg"], 蝶变: ["cdmg"],
  },
  artifact: {
    勇士之心: ["dmg"], 战狂: ["cpct"], 冰风迷途的勇士: ["cpct"], 平息鸣雷的尊者: ["dmg"], 渡过烈火的贤人: ["dmg"],
    翠绿之影: ["fykx"], 炽烈的炎之魔女: ["dmg"], 悠古的磐岩: ["dmg"], 华馆梦醒形骸记: ["dmg"], 深林的记忆: ["kx"],
    水仙之梦: ["dmg"], 逐影猎人: ["cpct"], 回声之林夜话: ["dmg"], 谐律异想断章: ["dmg"], 未竟的遐思: ["dmg"],
    烬城勇者绘卷: ["dmg"], 黑曜秘典: ["dmg", "cpct"], 穹境示现之夜: ["cpct"], 风起之日: ["cpct"],
    天之美赐: ["dmg", "coloringDmg"], 影中沉凝的幻灭: ["cpct"], 血红之证: ["cpct"], 肇史之遗: ["cpct"], 遥天奉翠华引: ["dmg"],
  },
  character: { "旅行者/anemo": ["kx", "fykx"] },
};
const fixedDamage: Readonly<Record<string, GenshinElement>> = { 炽烈的炎之魔女: "pyro", 华馆梦醒形骸记: "geo", 水仙之梦: "hydro", 回声之林夜话: "geo" };
const auraSources: Readonly<Record<string, readonly GenshinElement[]>> = {
  匣里龙吟: ["pyro", "electro"], 冷刃: ["hydro", "cryo"], 平息鸣雷的尊者: ["electro"], 渡过烈火的贤人: ["pyro"], 冰风迷途的勇士: ["cryo"],
};

/** Audit bounds apply only to the opt-in off-element projection, not inherited calculations. */
export function assertReviewedElementalBuff(buff: RuleBuff) {
  if (buff.isStatic) return;
  const fields = Object.keys({ ...buff.refine, ...buff.data }).filter(key => projectedField.test(key));
  if (!fields.length) return;
  const source = buff.elementalSource;
  const allowed = source && reviewed[source.kind][source.name];
  if (!allowed || fields.some(key => !allowed.includes(key))) throw new TypeError("elemental-buff-source-unreviewed");
  if (source?.kind === "artifact" && source.tier !== 4 && !(source.name === "黑曜秘典" && source.tier === 2 && fields.every(key => key === "dmg"))) {
    throw new TypeError("elemental-buff-source-unreviewed");
  }
}

/** Preserve owner identity while routing the audited damage, critical and resistance contributions. */
export function projectElementalBuffs<T extends RuleBuff>(buffs: readonly T[], scene: ElementalBuffScene): readonly T[] {
  if (!Object.hasOwn(names, scene.ownerElement) || !["pyro", "hydro", "electro", "cryo"].includes(scene.hitElement)) throw new TypeError("elemental-buff-scene-invalid");
  return buffs.flatMap(buff => {
    assertReviewedElementalBuff(buff);
    if (buff.isStatic || !buff.data) return buff;
    const source = buff.elementalSource;
    const data = { ...buff.data };
    if (source?.kind === "weapon" && source.name === "白湖冬羽" && Object.keys(data).length === 1 && Object.hasOwn(data, "cdmg")) return [];
    if (source?.kind === "artifact" && source.name === "翠绿之影" && !elements(scene.params.swirledElement).includes(scene.hitElement)) return [];
    let check = buff.check;
    let title = buff.title;
    const zero = (key: string) => { if (Object.hasOwn(data, key)) data[key] = 0; };
    const fixed = (key: string, target: GenshinElement | undefined) => { if (scene.hitElement !== target) zero(key); };
    const context = (ds: RuleContext): RuleContext => ({ ...ds, params: { ...ds.params, ...scene.params } });
    const fieldAtHit = (key: string) => {
      const value = data[key];
      if (typeof value === "function") data[key] = ds => value({ ...context(ds), element: names[scene.hitElement] });
    };
    if (!source) return { ...buff, data };

    const aura = auraSources[source.name];
    if (aura && (source.kind === "weapon" || source.kind === "artifact")) {
      const previous = check;
      check = ds => elements(scene.params.targetAura).some(key => aura.includes(key) &&
        (!previous || previous({ ...context(ds), element: names[key] })));
    }
    if (source.kind === "weapon") {
      if (source.name === "暗铁剑") {
        const previous = check;
        check = ds => elements(scene.params.swirledElement).includes("electro") || !!previous?.(context(ds));
      }
      if (source.name === "雾切之回光") fixed("dmg", scene.ownerElement);
      // The inherited Miao entry stores a stellar-only modifier in generic cdmg.
      if (source.name === "白湖冬羽") zero("cdmg");
    } else if (source.kind === "artifact") {
      if (fixedDamage[source.name]) {
        const target = fixedDamage[source.name]!;
        fixed("dmg", target);
        fieldAtHit("dmg");
        // These checks are old damage-color proxies, not owner eligibility.
        if (source.name === "炽烈的炎之魔女" || source.name === "回声之林夜话") {
          const previous = check;
          check = ds => scene.hitElement === target && (!previous || previous({ ...context(ds), element: names[scene.hitElement] }));
        }
      }
      if (source.name === "深林的记忆") {
        fixed("kx", "dendro");
        check = () => false; // The four supported sword colors are never Dendro.
      }
      if (source.name === "悠古的磐岩") {
        fixed("dmg", element(scene.params.crystalElement));
        const previous = check;
        check = ds => element(scene.params.crystalElement) === scene.hitElement &&
          (!previous || previous({ ...context(ds), element: names[scene.hitElement] }));
      }
      if (source.name === "烬城勇者绘卷" && !elements(scene.params.reactionElements).includes(scene.hitElement)) zero("dmg");
      if (source.name === "肇史之遗") {
        fixed("cpct", "cryo");
        const previous = check;
        check = ds => scene.hitElement === "cryo" && (!previous || previous({ ...context(ds), element: names.cryo }));
      }
      if (source.name === "天之美赐") {
        if (Object.hasOwn(data, "dmg")) data.dmg = ds => getTianmeiDmg(context(ds), { self: true, team: false, element: scene.hitElement });
        zero("coloringDmg"); // This old field is a difference, not a second independent bonus.
      }
      if (source.name === "影中沉凝的幻灭") {
        const previous = check;
        check = ds => typeof scene.params.superconductAffected === "boolean" ? scene.params.superconductAffected :
          !previous || !!previous(context(ds));
      }
    } else {
      fixed("kx", scene.ownerElement);
      if (!elements(scene.params.absorbedElement).includes(scene.hitElement)) zero("fykx");
      if (Object.hasOwn(data, "kx") || Object.hasOwn(data, "fykx")) {
        const previous = check;
        check = ds => (!previous || !!previous(context(ds))) && ["kx", "fykx"].some(key => {
          const value = data[key];
          const evaluated = typeof value === "function" ? value(context(ds)) : value;
          return evaluated !== undefined && evaluated !== 0;
        });
        // The source C6 has equal Wind and absorbed-color values. Its original
        // description remains true when the matching off-element contribution is active.
        const originalTitle = title;
        title = ds => {
          const value = data.fykx, evaluated = typeof value === "function" ? value(context(ds)) : value;
          const amount = Format.comma(evaluated ?? 0, 1);
          return (typeof originalTitle === "function" ? originalTitle(ds) : originalTitle)
            .replaceAll("[kx]", amount).replaceAll("[fykx]", amount);
        };
      }
    }
    return { ...buff, data, title, ...(check && { check }) };
  });
}
