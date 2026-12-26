import { expect, test } from "bun:test";
import attributes from "./attributes.ts";
import { assertReviewedElementalBuff, projectElementalBuffs, type GenshinElement } from "./elemental-buffs.ts";
import type { RuleBuff, RuleContext, Step, StaticStep, WeaponEffects } from "../miao/damage/rule-types.ts";
import miaoSword from "../miao/damage/sword.ts";
import nativeSword from "../lolomi/data/weapon/sword/calc.ts";
import miaoArtifacts from "../miao/damage/artifact-rules.ts";
import nativeArtifacts from "../lolomi/data/artifact/calc.ts";
import { characterDamageRules } from "../miao/damage/character-rules.ts";

const step: Step = (start, delta = start / 4) => [start, start + delta, start + delta * 2, start + delta * 3, start + delta * 4, start + delta * 5];
const staticStep: StaticStep = (key, start, delta) => ({ title: "fixture", isStatic: true, refine: { [key]: step(start, delta) } });
const colors = ["pyro", "hydro", "electro", "cryo"] as const;
type ArtifactEffects = Readonly<Record<string, Partial<Record<number, RuleBuff | readonly RuleBuff[]>>>>;
function source(kind: "weapon" | "artifact" | "character", name: string, buff: RuleBuff, tier?: number): RuleBuff {
  return { ...buff, elementalSource: { kind, name, ...(tier !== undefined && { tier }) } };
}
function materialize(buff: RuleBuff): RuleBuff {
  return { ...buff, data: { ...buff.data, ...Object.fromEntries(Object.entries(buff.refine ?? {}).map(([key, values]) => [key, values[0]! * (buff.buffCount ?? 1)])) } };
}
function result(buffs: readonly RuleBuff[], hitElement: typeof colors[number], params: Record<string, unknown> = {}) {
  const originalAttr = attributes.getAttr({ attr: { atk: 1000, atkBase: 1000, hp: 10000, hpBase: 10000, def: 1000, defBase: 1000,
    cpct: 5, cdmg: 100, dmg: 12, staticAttr: { dmg: { plus: 12 } } }, weapon: { name: "fixture", affix: 1 }, char: { elem: "anemo" }, game: "gs" });
  const projected = projectElementalBuffs(buffs, { ownerElement: "anemo", hitElement, params });
  return attributes.calcAttr({ originalAttr, buffs: projected, meta: { characterName: "空", level: 90, cons: 6, trees: {} }, artis: {}, params, talent: "a2", game: "gs" }).attr;
}
function artifact(name: string, tier: 2 | 4 = 4, mode: "miao" | "native" = "miao") {
  const table: ArtifactEffects = mode === "miao" ? miaoArtifacts : nativeArtifacts as unknown as ArtifactEffects;
  const raw = table[name]?.[tier];
  return (Array.isArray(raw) ? raw : raw ? [raw] : []).map(row => source("artifact", name, row, tier));
}
function weapon(name: string, mode: "miao" | "native" = "miao") {
  const table = (mode === "miao" ? miaoSword : nativeSword)(step, staticStep) as WeaponEffects;
  const value = table[name];
  return (Array.isArray(value) ? value : value ? [value] : []).map(row => source("weapon", name, materialize(row)));
}

test("all adopted Sword and Artifact elemental or critical contribution fields require reviewed source semantics", () => {
  let rows = 0;
  const criticalCounts: number[] = [];
  const critical = (row: RuleBuff) => !row.isStatic && Object.keys({ ...row.refine, ...row.data }).some(key => /^(?:dmg|coloringDmg|kx|fykx|cpct|cdmg)(?:Plus|Pct|Inc)?$/u.test(key));
  for (const table of [miaoSword(step, staticStep), nativeSword(step, staticStep)] as WeaponEffects[]) {
    let count = 0;
    for (const [name, raw] of Object.entries(table)) {
      for (const buff of Array.isArray(raw) ? raw : raw ? [raw] : []) {
        const entry = source("weapon", name, materialize(buff));
        expect(() => assertReviewedElementalBuff(entry)).not.toThrow();
        expect(() => projectElementalBuffs([entry], { ownerElement: "anemo", hitElement: "pyro", params: {} })).not.toThrow();
        if (critical(entry)) count++;
        rows++;
      }
    }
    criticalCounts.push(count);
  }
  for (const table of [miaoArtifacts, nativeArtifacts]) {
    let count = 0;
    for (const [name, set] of Object.entries(table)) {
      for (const [tier, raw] of Object.entries(set)) for (const buff of Array.isArray(raw) ? raw : raw ? [raw] : []) {
        const entry = source("artifact", name, buff, Number(tier));
        expect(() => assertReviewedElementalBuff(entry)).not.toThrow();
        expect(() => projectElementalBuffs([entry], { ownerElement: "anemo", hitElement: "pyro", params: {} })).not.toThrow();
        if (critical(entry)) count++;
        rows++;
      }
    }
    criticalCounts.push(count);
  }
  // An added same-name contribution also requires review, even if its field already exists.
  expect(criticalCounts).toEqual([15, 13, 24, 25]);
  expect(rows).toBeGreaterThan(300);
  expect(() => assertReviewedElementalBuff({ title: "unattributed", data: { dmg: 20 } })).toThrow("source-unreviewed");
  expect(() => assertReviewedElementalBuff(source("weapon", "future-sword", { title: "future", data: { dmg: 20 } }))).toThrow("source-unreviewed");
  expect(() => assertReviewedElementalBuff(source("weapon", "铁蜂刺", { title: "new field", data: { cpct: 20 } }))).toThrow("source-unreviewed");
  expect(() => assertReviewedElementalBuff(source("artifact", "勇士之心", { title: "new tier", data: { dmg: 20 } }, 2))).toThrow("source-unreviewed");
});

test("universal damage survives every color while Mistsplitter stacks keep the owner's own element", () => {
  const buffs = [...weapon("雾切之回光"), ...weapon("铁蜂刺")];
  for (const color of colors) {
    const attr = result(buffs, color);
    expect(attr.dmg.base).toBe(12); // static projection is supplied by damage.ts, not subtracted here
    expect(attr.dmg.plus).toBe(12);
    expect(attr.element).toBe("风");
  }
  expect(buffs.find(buff => !buff.isStatic && buff.elementalSource?.name === "雾切之回光")?.data?.dmg).toBe(28);
});

test("aura predicates are independent of both owner and hit color", () => {
  const buffs = [...weapon("匣里龙吟"), ...artifact("平息鸣雷的尊者")];
  for (const color of colors) {
    expect(result(buffs, color).dmg.plus).toBe(0);
    expect(result(buffs, color, { targetAura: "electro" }).dmg.plus).toBe(55);
    expect(result(buffs, color, { targetAura: ["hydro", "electro"] }).dmg.plus).toBe(55);
    expect(result(weapon("冷刃"), color, { targetAura: "electro" }).dmg.plus).toBe(0);
    expect(result(weapon("冷刃"), color, { targetAura: "hydro" }).dmg.plus).toBe(12);
  }
});

test("fixed-color artifact fields are replayed without changing other owner statistics", () => {
  const buffs = [...artifact("水仙之梦"), ...artifact("华馆梦醒形骸记"), ...artifact("炽烈的炎之魔女")];
  for (const color of colors) {
    const attr = result(buffs, color, { monv: 2 });
    expect(attributes.getAttrValue(attr.atk)).toBe(1250);
    expect(attributes.getAttrValue(attr.def as never)).toBe(1240);
    expect(attr.dmg.plus).toBe(color === "hydro" || color === "pyro" ? 15 : 0);
    expect(attr.element).toBe("风");
    expect(result(artifact("回声之林夜话"), color).dmg.plus).toBe(0);
  }
});

test("fixed Cryo crit and target-state crit do not become character-element conditions", () => {
  for (const color of colors) {
    expect(result(artifact("肇史之遗"), color).cpct.plus).toBe(color === "cryo" ? 20 : 0);
    expect(result(artifact("冰风迷途的勇士"), color, { targetAura: "cryo" }).cpct.plus).toBe(20);
    expect(result(artifact("冰风迷途的勇士"), color).cpct.plus).toBe(0);
    expect(result(artifact("影中沉凝的幻灭"), color, { superconductAffected: true }).cpct.plus).toBe(16);
    expect(result(artifact("影中沉凝的幻灭"), color, { superconductAffected: false }).cpct.plus).toBe(0);
    expect(result(artifact("血红之证"), color).cpct.plus).toBe(16);
  }
});

test("owner branches and charged-hit fields remain intact; stellar-only Miao crit is removed only from the new projection", () => {
  const twig = weapon("新枝"), lake = weapon("白湖冬羽");
  for (const color of colors) {
    expect(attributes.getAttrValue(result(twig, color).atk)).toBe(1180);
    expect(result(lake, color).cdmg.plus).toBe(0);
    const attr = result([...artifact("昔时之歌"), ...artifact("逆飞的流星"), ...weapon("黑剑")], color);
    expect((attr.a2 as Record<string, number>).plus).toBe(1200);
    expect((attr.a2 as Record<string, number>).dmg).toBe(60);
  }
  expect(lake.find(row => row.data?.cdmg !== undefined)?.data?.cdmg).toBe(50);
  const projected = projectElementalBuffs(lake, { ownerElement: "anemo", hitElement: "pyro", params: {} });
  expect(projected.some(row => Object.hasOwn(row.data ?? {}, "cdmg"))).toBe(false);
  expect(projected.some(row => typeof row.title === "string" && row.title.includes("[stellarConduct]"))).toBe(false);
  const nativeLake = weapon("白湖冬羽", "native");
  expect(projectElementalBuffs(nativeLake, { ownerElement: "anemo", hitElement: "pyro", params: {} })).toHaveLength(nativeLake.length);
  expect(attributes.getAttrValue(result(nativeLake, "pyro").atk)).toBe(1240);
});

test("Dark Iron explicitly triggered by Electro swirl keeps its Wind owner and affects every hit color", () => {
  for (const mode of ["miao", "native"] as const) {
    const buffs = weapon("暗铁剑", mode);
    for (const color of colors) {
      expect(attributes.getAttrValue(result(buffs, color).atk)).toBe(1000);
      expect(attributes.getAttrValue(result(buffs, color, { swirledElement: "pyro" }).atk)).toBe(1000);
      expect(attributes.getAttrValue(result(buffs, color, { swirledElement: "electro" }).atk)).toBe(1200);
      expect(result(buffs, color, { swirledElement: "electro" }).element).toBe("风");
    }
    expect(buffs[0]!.check!({ element: "风" } as RuleContext)).toBe(false);
  }
});

test("Venerer and C6 shred require explicit matching debuffs and never inherit Anemo shred", () => {
  const c6 = source("character", "旅行者/anemo", { title: "C6", cons: 6, check: ds => ds.params.q === true, data: { kx: 20, fykx: 20 } });
  const buffs = [c6, ...artifact("翠绿之影")];
  for (const color of colors) {
    const none = result(buffs, color, { q: true });
    expect(none.kx).toBe(0); expect(none.fykx).toBe(0);
    const active = result(buffs, color, { q: true, absorbedElement: "pyro", swirledElement: "electro" });
    expect(active.kx).toBe(0); expect(active.fykx).toBe(color === "pyro" ? 20 : color === "electro" ? 40 : 0);
    expect(result(artifact("深林的记忆"), color).kx).toBe(0);
  }
  expect(result(buffs, "pyro", { q: true, absorbedElement: "pyro", swirledElement: ["pyro", "electro"] }).fykx).toBe(60);
  expect(c6.data).toEqual({ kx: 20, fykx: 20 });
});

test("Venerer only describes the resistance debuff for its explicitly swirled hit color", () => {
  for (const mode of ["miao", "native"] as const) {
    const buffs = artifact("翠绿之影", 4, mode);
    const calculate = (params: Record<string, unknown>) => {
      const originalAttr = attributes.getAttr({ attr: { staticAttr: { dmg: { plus: 0 } } }, char: { elem: "anemo" }, game: "gs" });
      return attributes.calcAttr({ originalAttr, buffs: projectElementalBuffs(buffs, { ownerElement: "anemo", hitElement: "pyro", params }),
        meta: { characterName: "空", level: 90, cons: 6, trees: {} }, artis: {}, params, game: "gs" });
    };
    for (const params of [{}, { swirledElement: "hydro" }]) {
      const inactive = calculate(params);
      expect(inactive.attr.fykx).toBe(0);
      expect(inactive.msg).toHaveLength(0);
    }
    const active = calculate({ swirledElement: "pyro" });
    expect(active.attr.fykx).toBe(40);
    expect(active.msg).toHaveLength(1);
    expect(active.msg[0]).toContain("40%");
  }
});

test("Scroll, Petra and Gift of Heaven use explicit color sources without inferring all elements", () => {
  for (const color of colors) {
    expect(result(artifact("烬城勇者绘卷"), color).dmg.plus).toBe(0);
    expect(result(artifact("烬城勇者绘卷"), color, { reactionElements: ["anemo", "hydro"] }).dmg.plus).toBe(color === "hydro" ? 12 : 0);
    expect(result(artifact("悠古的磐岩"), color).dmg.plus).toBe(0);
    expect(result(artifact("悠古的磐岩"), color, { crystalElement: "electro" }).dmg.plus).toBe(color === "electro" ? 35 : 0);
    expect(result(artifact("悠古的磐岩"), color, { crystalElement: ["pyro", "electro"] }).dmg.plus).toBe(0);
    expect(result(artifact("天之美赐", 4, "native"), color, { Hexenzirkel: true }).dmg.plus).toBe(0);
    const gift = result(artifact("天之美赐", 4, "native"), color, { Hexenzirkel: true, tianmei_hexerei: true, tianmei_front_element: "pyro" });
    expect(gift.dmg.plus).toBe(color === "pyro" ? 40 : 0); expect(gift.coloringDmg.plus).toBe(0);
    expect(gift.element).toBe("风");
  }
});

test("matching C6 explains the original equal shred values and irrelevant colors add no zero-value notice", () => {
  const c6 = characterDamageRules["旅行者/anemo"]!().buffs!.find(buff => typeof buff !== "string" && buff.data?.fykx !== undefined) as RuleBuff;
  const tagged = source("character", "旅行者/anemo", c6);
  const calculate = (hitElement: typeof colors[number], cons: number, params: Record<string, unknown>) => {
    const originalAttr = attributes.getAttr({ attr: { staticAttr: { dmg: { plus: 0 } } }, char: { elem: "anemo" }, game: "gs" });
    return attributes.calcAttr({ originalAttr, buffs: projectElementalBuffs([tagged], { ownerElement: "anemo", hitElement, params }),
      meta: { characterName: "空", level: 90, cons, trees: {} }, artis: {}, params, game: "gs" });
  };
  const active = calculate("pyro", 6, { q: true, absorbedElement: "pyro" });
  expect(active.attr.kx).toBe(0); expect(active.attr.fykx).toBe(20);
  expect(active.msg).toHaveLength(1); expect(active.msg[0]).toContain("风抗降低20.0%");
  expect(active.msg[0]).toContain("对应元素抗性降低20.0%"); expect(active.msg[0]).not.toMatch(/\[[^\]]+\]/u);
  expect(calculate("hydro", 6, { q: true, absorbedElement: "pyro" }).msg).toHaveLength(0);
  expect(calculate("pyro", 5, { q: true, absorbedElement: "pyro" }).msg).toHaveLength(0);
  expect(calculate("pyro", 6, { q: false, absorbedElement: "pyro" }).msg).toHaveLength(0);
  expect(c6.title).toContain("[kx]"); expect(c6.data).toEqual({ kx: 20, fykx: 20 });
});

test("projection never mutates source data or owner contexts and color forks stay independent", () => {
  const buffs = [...artifact("水仙之梦"), ...artifact("肇史之遗"), ...weapon("雾切之回光")];
  const callbacks = buffs.map(buff => ({ ...buff.data }));
  const context = { element: "风", attr: { element: "风" }, params: {} } as unknown as RuleContext;
  const before = JSON.stringify(context);
  for (const color of colors) {
    const projected = projectElementalBuffs(buffs, { ownerElement: "anemo" as GenshinElement, hitElement: color, params: {} });
    for (const buff of projected) {
      buff.check?.(context);
      for (const value of Object.values(buff.data ?? {})) if (typeof value === "function") value(context);
    }
    expect(JSON.stringify(context)).toBe(before);
    expect(buffs.map(buff => buff.data)).toEqual(callbacks);
  }
  expect(result(buffs, "hydro").dmg.plus).toBe(15);
  expect(result(buffs, "pyro").dmg.plus).toBe(0);
  expect(result(buffs, "hydro").dmg.plus).toBe(15);
});
