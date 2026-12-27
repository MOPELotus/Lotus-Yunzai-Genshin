import { expect, spyOn, test } from "bun:test";
import { estimatePanelDamage, readOriginalPanelNumbers } from "./damage.ts";
import attributes from "./miao/damage/DmgAttr.ts";
import type { PanelAvatar } from "./model.ts";
import { readPanelTheme } from "./theme.ts";

const theme = await readPanelTheme();
const fixture: Omit<PanelAvatar, "cons"> = {
  id: 10000147, name: "达妮卡", elem: "electro", level: 20, promote: 0, _source: "enka",
  talent: { a: 1, e: 1, q: 1 },
  weapon: { name: "松籁响起之时", level: 20, promote: 0, affix: 1 },
  artis: { 1: { name: "宗室之花", set: "昔日宗室之仪", mainId: 10001, star: 5, level: 0, attrIds: [] } },
};

for (const useMiao of [true, false]) {
  for (const cons of [0, 2, 6]) {
    test(`Danica C${cons} attack-dependent buffs read the final attack in ${useMiao ? "Miao" : "unified"} scenes`, async () => {
      const avatar: PanelAvatar = { ...fixture, cons };
      const initial = await readOriginalPanelNumbers(avatar, theme, { sourceOnly: true });
      expect(initial?.base.atk).toBeCloseTo(213.01, 8);
      expect(initial?.values.atk).toBeCloseTo(247.0916, 8);

      const frames: { protect: boolean; atk: number; fyplus: number; cpct: number; cdmg: number }[] = [];
      const original = attributes.calcAttr.bind(attributes);
      const capture = spyOn(attributes, "calcAttr").mockImplementation(args => {
        const result = original(args);
        const params = args.params ?? {};
        if (params.cons_2_1 === true || params.cons_2_2 === true) {
          frames.push({
            protect: params.cons_2_1 === true,
            atk: attributes.getAttrValue(result.attr.atk), fyplus: result.attr.fyplus,
            cpct: attributes.getAttrValue(result.attr.cpct), cdmg: attributes.getAttrValue(result.attr.cdmg),
          });
        }
        return result;
      });
      try {
        const estimate = await estimatePanelDamage(avatar, theme, undefined, 103, { useMiao, includeComparison: false });
        if (!("rows" in estimate)) throw new Error(estimate.message);
        expect(estimate.engine).toBe(useMiao ? "miao" : "unified");
        expect(estimate.rows.some(row => row.title.includes("E护持之志"))).toBe(true);
        expect(estimate.rows.some(row => row.title === "清扫者站场15秒总伤")).toBe(!useMiao);
        expect(frames).toHaveLength(2);

        // Base attack 213.01, static weapon attack 16%, dynamic weapon attack 20%.
        const purgeAttack = 213.01 * 1.36;
        // Protect adds 20% base attack before Q, then Q adds 5.5% (C0),
        // 11% (C2), or 14% (C6, Q talent level +3) of the buffed attack.
        const protectAttack = 213.01 * 1.56 * (cons === 0 ? 1.055 : cons === 2 ? 1.11 : 1.14);
        for (const frame of frames) {
          const expectedAttack = frame.protect ? protectAttack : purgeAttack;
          expect(frame.atk).toBeCloseTo(expectedAttack, 8);
          expect(frame.atk).toBeLessThan(2000);
          expect(frame.fyplus).toBeCloseTo(cons < 2 ? 0 : expectedAttack * (frame.protect ? .8 : 5), 8);
          expect(frame.cpct).toBeCloseTo(5 + (cons >= 6 && !frame.protect ? expectedAttack * .005 : 0), 8);
          expect(frame.cdmg).toBeCloseTo(50 + (cons >= 6 && !frame.protect ? expectedAttack * .05 : 0), 8);
        }
      } finally {
        capture.mockRestore();
      }
    });
  }
}
