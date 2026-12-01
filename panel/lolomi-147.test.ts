import { expect, spyOn, test } from "bun:test";
import { FontLibrary } from "skia-canvas";
import { estimatePanelDamage } from "./damage.ts";
import MiaoCalc from "./miao/damage/DmgCalc.ts";
import { nativeWeaponEffects, readNativeRule } from "./lolomi/native.ts";
import { readPanelPreset } from "./lolomi/presets.ts";
import { profileFonts } from "./original-profile-skia.ts";
import type { PanelTheme } from "./theme.ts";

const theme: PanelTheme = { characters: {}, artifacts: new Map(), artifactSets: new Map(), async picture() {} };

test("Lolomi 1.4.7 Gaming and Zibai complete every native scenario across constellations", async () => {
  const preset = await readPanelPreset("jx", theme);
  const fallback = spyOn(MiaoCalc, "getDmgFn").mockImplementation(() => { throw new Error("Unexpected Miao fallback"); });
  try {
    for (const [id, name, count] of [["10000092", "嘉明", 12], ["10000126", "兹白", 14]] as const) {
      expect(await readNativeRule(name)).toBeDefined();
      for (const cons of [0, 1, 2, 4, 6]) {
        const avatar = { ...preset.avatars[id]!, cons };
        const model = await estimatePanelDamage(avatar, theme, undefined, 103, { includeComparison: false });
        if (!("rows" in model)) throw new Error(model.message);
        expect(model.rows).toHaveLength(count);
        expect(model.ruleAuthors).toEqual(["洛洛米"]);
        const numeric = model.rows.filter(row => typeof row.average === "number");
        for (const row of numeric) expect(Number.isFinite(row.average) && Number(row.average) > 0).toBe(true);
        expect(model.rows.some(row => row.title.includes("一轮") && typeof row.average === "number")).toBe(true);
        if (name === "嘉明") {
          const plain = Number(model.rows.find(row => row.title === "「踏云献瑞」下落伤害")!.average);
          const vaporize = Number(model.rows.find(row => row.title === "「踏云献瑞」下落蒸发")!.average);
          const melt = Number(model.rows.find(row => row.title === "「踏云献瑞」下落融化")!.average);
          expect(melt).toBeGreaterThan(vaporize);
          expect(vaporize).toBeGreaterThan(plain);
        }
      }
    }
    expect(fallback).not.toHaveBeenCalled();
  } finally { fallback.mockRestore(); }
});

test("Lolomi 1.4.7 claymore effects respect party size, damage and shield state, and stacks", () => {
  const buffs = (name: string) => nativeWeaponEffects(name, {}, 1) as { data: Record<string, (data: { params: object; refine: number }) => number> }[];
  const lithic = buffs("千岩古剑")[0]!.data;
  for (const [params, atk, crit] of [[{}, 21, 9], [{ liyue_count: 1 }, 7, 3], [{ liyue_count: 4 }, 28, 12], [{ liyue_count: 20 }, 28, 12]] as const) {
    expect(lithic.atkPct!({ params, refine: 0 })).toBe(atk);
    expect(lithic.cpct!({ params, refine: 0 })).toBe(crit);
  }
  const beacon = buffs("苇海信标");
  expect(beacon[0]!.data.atkPct!({ params: {}, refine: 0 })).toBe(40);
  expect(beacon[0]!.data.atkPct!({ params: { noBeaconHurt: true }, refine: 0 })).toBe(20);
  expect(beacon[1]!.data.hpPct!({ params: {}, refine: 0 })).toBe(32);
  expect(beacon[1]!.data.hpPct!({ params: { noBeaconHp: true }, refine: 0 })).toBe(0);
  const fang = buffs("山王长牙")[0]!.data;
  for (const [stacks, amount] of [[0, 0], [2, 20], [6, 60], [100, 60]] as const) {
    expect(fang.eDmg!({ params: { fang_stacks: stacks }, refine: 0 })).toBe(amount);
    expect(fang.qDmg!({ params: { fang_stacks: stacks }, refine: 0 })).toBe(amount);
  }
});

test("profile primary fonts retain the bundled CJK fallback without an OS font dependency", async () => {
  const faces = await profileFonts(undefined);
  expect(faces.text).toContain("LotusBuiltinCjk");
  expect(faces.title).toContain("LotusBuiltinCjk");
  expect(FontLibrary.has("LotusBuiltinCjk")).toBe(true);
});
