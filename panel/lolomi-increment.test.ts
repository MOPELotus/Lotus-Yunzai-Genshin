import { expect, spyOn, test } from "bun:test";
import { getTianmeiDmg, tianmeiBuffData, artifactConfig } from "./lolomi/rules/util.ts";
import { TeamBuff } from "./lolomi/rules/teambuffs.ts";
import { readPanelPreset, matchPanelPreset } from "./lolomi/presets.ts";
import { estimatePanelDamage } from "./damage.ts";
import MiaoCalc from "./miao/damage/DmgCalc.ts";
import type { PanelTheme } from "./theme.ts";
const theme: PanelTheme = { characters: {}, artifacts: new Map(), artifactSets: new Map(), async picture() {} };

test("Gift of Heaven gates a single Hexerei holder by element and uses the highest shared bonus", () => {
  const ds = (element: string, params: object, artis = {}) => ({ element, params, artis });
  expect(artifactConfig("天之美赐")).toEqual({ tianmei: true });
  expect(getTianmeiDmg(ds("cryo", { tianmei: true, Sucrose_low: true }))).toBe(0);
  expect(getTianmeiDmg(ds("anemo", { tianmei: true, Sucrose_low: true }))).toBe(20);
  expect(getTianmeiDmg(ds("cryo", { tianmei: true, Sucrose_low: true, Mona_mid: true }))).toBe(40);
  expect(getTianmeiDmg(ds("physical", { tianmei: true, Sucrose_low: true, Mona_mid: true }))).toBe(0);
  const self = ds("pyro", { Hexenzirkel: true }, { 天之美赐: 4 });
  expect(getTianmeiDmg(self)).toBe(20);
  const shared = ds("pyro", { Hexenzirkel: true, Sucrose_low: true, tianmei: true }, { 天之美赐: 4 });
  expect(tianmeiBuffData(true).dmg(shared)).toBe(40);
  expect(tianmeiBuffData().dmg(shared)).toBe(0);
  expect(getTianmeiDmg(ds("cryo", { tianmei: true, Sucrose_low: true, tianmei_owner: "莫娜" }))).toBe(0);
  expect(getTianmeiDmg(ds("cryo", { tianmei: true, Sucrose_low: true, Mona_mid: true, tianmei_owner_qualified: false }))).toBe(0);
  const buff = TeamBuff.find(b => typeof b.title === "string" && b.title.startsWith("天之美赐"));
  expect(buff?.check(ds("anemo", {}))).toBe(false);
});

test("commoner presets use fixed public equipment and support the existing query and donor grammar", async () => {
  const preset = await readPanelPreset("pm", theme);
  expect(preset.uid).toBe("999999995");
  expect(Object.keys(preset.avatars)).toHaveLength(125);
  expect(preset.avatars["10000002"]?.cons).toBe(0);
  expect(matchPanelPreset("pm刻晴")?.target).toBe("pm");
  expect(matchPanelPreset("#pm刻晴")?.command.uid).toBe("999999995");
  expect(matchPanelPreset("#绫华换pm甘雨花 档案3")?.donors.get("999999995")).toBe("pm");
  expect(matchPanelPreset("pm绫华面板 档案3")).toBeUndefined();
  const raw = await Bun.file(new URL("./lolomi/presets/pm.json", import.meta.url)).json();
  expect(Object.keys(raw)).toEqual(["uid", "avatars"]);
});

test("the already registered custom rotation consumes updated multipliers without Miao fallback", async () => {
  const preset = await readPanelPreset("jx", theme);
  const base = Object.values(preset.avatars).find(a => a.name === "初音未来");
  expect(base).toBeDefined();
  const fallback = spyOn(MiaoCalc, "getDmgFn").mockImplementation(() => { throw new Error("Unexpected Miao fallback"); });
  try {
    for (const cons of [0, 2, 6]) {
      const model = await estimatePanelDamage({ ...base!, cons }, theme, undefined, 103, { includeComparison: false });
      if (!("rows" in model)) throw new Error(model.message);
      expect(model.ruleAuthors).toEqual(["洛洛米"]);
      const rows = model.rows.filter(r => typeof r.average === "number");
      expect(rows.length).toBeGreaterThanOrEqual(5);
      for (const row of rows) expect(Number.isFinite(row.average) && Number(row.average) > 0).toBe(true);
      expect(model.rows.some(r => r.title.includes("站场10秒总伤"))).toBe(true);
    }
    expect(fallback).not.toHaveBeenCalled();
  } finally { fallback.mockRestore(); }
});
