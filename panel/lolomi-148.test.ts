import { expect, spyOn, test } from "bun:test";
import { estimatePanelDamage } from "./damage.ts";
import MiaoCalc from "./miao/damage/DmgCalc.ts";
import { readPanelPreset } from "./lolomi/presets.ts";
import { lolomiArtifactWeights } from "./lolomi/artifact-weights.ts";
import type { PanelTheme } from "./theme.ts";
const theme: PanelTheme = { characters: {}, artifacts: new Map(), artifactSets: new Map(), async picture() {} };
test("updated Lolomi rotations calculate independently across low and high constellations", async () => {
  const preset = await readPanelPreset("jx", theme);
  const fallback = spyOn(MiaoCalc, "getDmgFn").mockImplementation(() => { throw new Error("Unexpected Miao fallback"); });
  try {
    for (const name of ["八重神子", "神里绫华", "桑多涅", "兹白"]) {
      const original = Object.values(preset.avatars).find(avatar => avatar.name === name)!;
      for (const cons of [0, 2, 6]) {
        const model = await estimatePanelDamage({ ...original, cons }, theme, undefined, 103, { includeComparison: false });
        if (!("rows" in model)) throw new Error(model.message);
        expect(model.ruleAuthors).toEqual(["洛洛米"]);
        const numeric = model.rows.filter(row => typeof row.average === "number");
        expect(numeric.length).toBeGreaterThanOrEqual(5);
        for (const row of numeric) expect(Number.isFinite(row.average) && Number(row.average) > 0).toBe(true);
      }
    }
    expect(fallback).not.toHaveBeenCalled();
    expect(preset.avatars["10000002"]?.weapon?.name).toBe("蝶变");
  } finally { fallback.mockRestore(); }
});
test("updated artifact defaults retain the adopted Collei, Dehya and Vesna weights", () => {
  expect(lolomiArtifactWeights.柯莱.mastery).toBe(75);
  expect(lolomiArtifactWeights.迪希雅).toMatchObject({ hp: 50, dmg: 0 });
  expect(lolomiArtifactWeights.薇斯纳).toMatchObject({ mastery: 100, recharge: 0 });
});
