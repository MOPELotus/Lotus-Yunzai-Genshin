import { expect, test } from "bun:test";
import attributes from "./calculation/attributes.ts";
import type { RuleBuff } from "./miao/damage/rule-types.ts";
import { TeamBuff } from "./lolomi/rules/teambuffs.ts";
import { buffs as qingpingBuffs } from "./lolomi/rules/青枰/calc_llm.ts";
import { nativeArtifactEffects, nativeWeaponEffects, readNativeTables } from "./lolomi/native.ts";
import { readPanelPreset } from "./lolomi/presets.ts";
import { isLiyueWeaponHolder } from "./lolomi/weapon-region.ts";
import { buildEquipmentChange, resolvePanelWeapon } from "./equipment-change.ts";
import { matchGenshinPanel } from "./model.ts";
import { readPanelTheme, type PanelTheme } from "./theme.ts";
import { estimatePanelDamage } from "./damage.ts";

const pingmo = TeamBuff.find(buff => String(buff.check).includes("params.Pingmo_low"))! as unknown as RuleBuff;
const evaluate = (buffs: readonly RuleBuff[], name: string, params = {}, artis = {}, weapon = { name: "吹葭", affix: 1 }) => {
  const originalAttr = attributes.getAttr({
    attr: { atkBase: 1000, atk: 1000, hpBase: 10000, hp: 10000, dmg: 0 }, weapon, char: { elem: "hydro" },
  });
  return attributes.calcAttr({ originalAttr, buffs, meta: { characterName: name, cons: 0, trees: {} }, params, artis }).attr;
};

test("same weapon passive keeps only the higher owner or teammate refinement", () => {
  for (const [self, team, attack, damage] of [[1, "mid", 1200, 60], [1, "best", 1400, 88], [5, "mid", 1400, 88], [5, "best", 1400, 88]] as const) {
    for (const name of ["吹葭", "萍末专武"]) {
      const buffs = [pingmo, ...nativeWeaponEffects(name, {}, self)] as RuleBuff[];
      const result = evaluate(buffs, "迪卢克", { [`Pingmo_${team}`]: true, qixuan_heyi: false }, {}, { name, affix: self });
      expect(attributes.getAttrValue(result.atk)).toBe(attack);
      // Pingmo's separate talent contributes 40% in addition to the shared weapon maximum.
      expect(attributes.getAttrValue(result.dmg)).toBe(damage);
    }
  }
  const noOwner = evaluate([pingmo], "迪卢克", { Pingmo_best: true, qixuan_heyi: false }, {}, { name: "狼的末路", affix: 1 });
  expect(attributes.getAttrValue(noOwner.atk)).toBe(1400);
  expect(attributes.getAttrValue(noOwner.dmg)).toBe(88);
});

test("Pingmo V3 attack cap, C2 enhancement and Qixuan team gate stay independent", () => {
  for (const [params, name, attack, plus] of [
    [{ Pingmo_low: true }, "青枰", 1300, 0],
    [{ Pingmo_low: true }, "迪卢克", 1000, 0],
    [{ Pingmo_low: true, pingmo_qixuan: true }, "青枰", 1300, 3283],
    [{ Pingmo_mid: true }, "迪卢克", 1500, 6302],
    [{ Pingmo_mid: true }, "青枰", 1500, 6302],
    [{ Pingmo_mid: true, qixuan_heyi: false }, "迪卢克", 1200, 6302],
    [{ Pingmo_best: true }, "青枰", 1700, 7440],
    [{ Pingmo_best: true }, "迪卢克", 1700, 7440],
    [{ Pingmo_best: true, qixuan_heyi: false }, "青枰", 1400, 7440],
  ] as const) {
    const result = evaluate([pingmo], name, params, {}, { name: "狼的末路", affix: 1 });
    expect(attributes.getAttrValue(result.atk)).toBe(attack);
    expect((result.a as { plus: number }).plus).toBe(plus);
  }
});

test("Yaotian gives eligible holders one bonus with self, teammate or both copies", () => {
  const team = TeamBuff.find(buff => String(buff.check).includes("yaotian"))!;
  for (const name of ["青枰", "青枰Pro", "胡桃", "迪卢克"]) {
    for (const self of [false, true]) for (const teammate of [false, true]) {
      const set = self ? { 遥天奉翠华引: 4 } : {};
      const buffs = [team, ...(self ? nativeArtifactEffects("遥天奉翠华引", 4) : [])] as RuleBuff[];
      const result = evaluate(buffs, name, { yaotian: teammate }, set);
      expect(attributes.getAttrValue(result.dmg)).toBe(name === "迪卢克" || (!self && !teammate) ? 0 : 30);
    }
  }
});

test("Qingping V3 knowledge stacks respect the team cap and C6 multiplier", () => {
  const effect = qingpingBuffs.find(buff => String(buff.title).includes("知几"))!.data as unknown as {
    dmg(context: { cons: number; params: object }): number;
    cpct(context: { cons: number; params: object }): number;
  };
  for (const cons of [0, 6]) for (const [params, expected] of [
    [{ qixuan_heyi: false }, 20], [{}, 30], [{ zhiji: 100 }, 30], [{ zhiji: -1 }, 0], [{ zhiji: 2 }, 10],
  ] as const) {
    const context = { cons, params };
    expect(effect.dmg(context)).toBe(expected * (cons === 6 ? 1.5 : 1));
    expect(effect.cpct(context)).toBe(expected * (cons === 6 ? 1.5 : 1));
  }
});

test("new polearm health scaling uses the holder region and conservative unknown fallback", () => {
  const effect = nativeWeaponEffects("金滕之镗", {}, 1) as RuleBuff[];
  const damage = effect.find(row => row.data?.dmg)!.data!.dmg as (context: object) => number;
  for (const [context, factor] of [
    [{ characterName: "钟离" }, 1.5], [{ characterName: "萍末", allegiance: "？？？" }, 1.5],
    [{ characterName: "新角色", allegiance: "璃月港" }, 1.5], [{ characterName: "新角色", region: "LIYUE" }, 1.5],
    [{ characterName: "雷电将军", allegiance: "稻妻城" }, 1], [{ characterName: "未知角色" }, 1],
    [{ characterName: "钟离", region: "mondstadt" }, 1],
  ] as const) {
    expect(isLiyueWeaponHolder(context)).toBe(factor === 1.5);
    for (const [refine, hp, expected] of [[0, 10000, 7], [0, 60000, 28], [4, 10000, 15], [4, 60000, 60]] as const) {
      expect(damage({ ...context, attr: { hp }, calc: (value: number) => value, refine })).toBeCloseTo(expected * factor, 9);
    }
  }
  expect(nativeWeaponEffects("炎烈狮牙", {}, 5)).toMatchObject([{ data: { atkPct: expect.any(Function) } }]);
});

test("native weapon aliases supplement themed entries without duplicate canonical matches", async () => {
  const theme = await readPanelTheme();
  const aliases: PanelTheme = { ...theme, async weaponNames() { return [...await theme.weaponNames!(), { 吹葭: "PINGMO" }]; } };
  for (const name of ["吹葭", "萍末专武", "pingmo", "ＰＩＮＧＭＯ"]) {
    expect(await resolvePanelWeapon(name, "polearm", aliases)).toMatchObject({ canonical: "吹葭", star: 5 });
  }
  for (const name of ["金滕", "钟离新专武"]) expect(await resolvePanelWeapon(name, "polearm", theme)).toMatchObject({ canonical: "金滕之镗" });
  expect(await resolvePanelWeapon("金滕", "claymore", theme)).toBeUndefined();
  expect(await resolvePanelWeapon("狮牙", "claymore", theme)).toMatchObject({ canonical: "炎烈狮牙", star: 4 });
  const preset = await readPanelPreset("jx", theme);
  const avatar = preset.avatars["10000030"]!;
  const change = matchGenshinPanel("#钟离换90级精1金滕")!.equipmentChange!;
  expect(await buildEquipmentChange(preset, avatar, change, theme)).toMatchObject({ avatar: { weapon: { name: "金滕之镗", affix: 1 } } });
  const danica = preset.avatars["10000147"]!;
  const claymore = matchGenshinPanel("#达妮卡换90级精1狮牙")!.equipmentChange!;
  const equipped = await buildEquipmentChange(preset, danica, claymore, theme);
  expect(equipped).toMatchObject({ avatar: { weapon: { name: "炎烈狮牙", affix: 1 } } });
  if (!equipped || "message" in equipped) throw new Error("missing claymore projection");
  const model = await estimatePanelDamage(equipped.avatar, theme, undefined, 103, { includeComparison: false });
  if (!("rows" in model)) throw new Error(model.message);
  expect(model.rows.some(row => row.title.includes("总伤") && typeof row.average === "number" && row.average > 0)).toBe(true);
});

test("all five public presets retain their roster and resolve V3 single and team scenarios", async () => {
  const theme = await readPanelTheme();
  for (const code of ["jx", "hb", "fz", "by", "pm"] as const) {
    const raw = await Bun.file(new URL(`./lolomi/presets/${code}.json`, import.meta.url)).json();
    expect(Object.keys(raw)).toEqual(["uid", "avatars"]);
    expect(JSON.stringify(raw)).not.toContain('"_source"');
    const preset = await readPanelPreset(code, theme);
    const pingmo = preset.avatars["10000142"]!;
    expect(pingmo.weapon?.name).toBe("吹葭");
    expect(Object.values(pingmo.artis).filter(piece => piece.set === "遥天奉翠华引")).toHaveLength(5);
    expect(preset.avatars["10000030"]!.weapon?.name).toBe("金滕之镗");
    if (code === "fz" || code === "by") expect(preset.avatars["10000039"]!.weapon?.promote).toBe(6);
    for (const id of ["10000142", "10000144"]) {
      const original = preset.avatars[id];
      if (!original) continue;
      for (const cons of [0, 2, 6]) {
        const avatar = { ...original, cons };
        const model = await estimatePanelDamage(avatar, theme, undefined, 103, { includeComparison: false });
        if (!("rows" in model)) throw new Error(model.message);
        const rotations = model.rows.filter(row => row.title.includes("一轮总伤"));
        expect(rotations.length).toBeGreaterThanOrEqual(2);
        for (const row of rotations) expect(Number.isFinite(row.average) && Number(row.average) > 0).toBe(true);
        const native = await readNativeTables(avatar.name, avatar);
        expect(native?.weapon?.name).toBe(avatar.weapon?.name);
        if (id === "10000142") expect(model.rows.some(row => row.title === "6命附魔普攻单段")).toBe(cons === 6);
      }
    }
  }
});
