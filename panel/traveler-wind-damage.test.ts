import { beforeAll, expect, test } from "bun:test";
import { estimatePanelDamage, readOriginalPanelNumbers, type DamageEstimate } from "./damage.ts";
import { readPanelPreset } from "./lolomi/presets.ts";
import { artifactStatRecord, type PanelArtifact, type PanelAvatar, type PanelSnapshot } from "./model.ts";
import { readPanelTheme } from "./theme.ts";
import catalog from "../i18n/zh-CN.json";

const colors = ["pyro", "hydro", "electro", "cryo"] as const;
type Color = typeof colors[number];
const labelKeys = { pyro: "anemoPyro", hydro: "anemoHydro", electro: "anemoElectro", cryo: "anemoCryo" } as const;
const label = (key: string) => catalog.messages[`panel.traveler-enhanced.${key}` as keyof typeof catalog.messages];
const cupMainIds = { pyro: 15008, hydro: 15011, electro: 15009, cryo: 15010 } as const;
const enemyLevel = 90;
let theme: Awaited<ReturnType<typeof readPanelTheme>>;
let fixture: PanelSnapshot;

beforeAll(async () => {
  theme = await readPanelTheme();
  const preset = await readPanelPreset("jx", theme);
  const publicEquipment = Object.values(preset.avatars).find(avatar => avatar.name === "行秋")!;
  expect(publicEquipment.weapon).toBeDefined();
  const sets = ["角斗士的终幕礼", "流浪大地的乐团", "翠绿之影", "昔日宗室之仪", "被怜爱的少女"];
  const mainIds = [14001, 12001, 10006, 15006, 13006];
  const artis = Object.fromEntries(mainIds.map((mainId, index) => [String(index + 1), {
    name: `synthetic-wind-${index + 1}`, set: sets[index]!, level: 20, star: 5, mainId, attrIds: [],
  } satisfies PanelArtifact]));
  const avatar: PanelAvatar = { ...publicEquipment, id: 10000007, name: "荧", elem: "anemo", level: 90,
    promote: 6, cons: 0, talent: { a: 10, e: 10, q: 10 }, refreshedTalent: undefined,
    weapon: { name: "无锋剑", level: 1, promote: 0, affix: 1 }, artis,
    enhancedProudSkillList: [75101], _source: "enka", _lotus: undefined };
  fixture = { uid: "100123456", avatars: { [avatar.id]: avatar } };
});

function traveler(overrides: Partial<PanelAvatar> = {}): PanelAvatar {
  return { ...fixture.avatars[10000007]!, ...overrides };
}
function weapon(name: string, affix = 1): PanelAvatar {
  return traveler({ weapon: { name, level: 90, promote: 6, affix } });
}
function cup(avatar: PanelAvatar, color: Color): PanelAvatar {
  return { ...avatar, artis: { ...avatar.artis, "4": { ...avatar.artis["4"]!, mainId: cupMainIds[color] } } };
}
function song(avatar: PanelAvatar): PanelAvatar {
  return { ...avatar, artis: Object.fromEntries(Object.entries(avatar.artis).map(([slot, piece]) =>
    [slot, Number(slot) <= 4 ? { ...piece, set: "昔时之歌" } : piece])) };
}
async function run(avatar: PanelAvatar, useMiao: boolean) {
  const result = await estimatePanelDamage(avatar, theme, undefined, enemyLevel, { includeComparison: false, useMiao });
  if (!("rows" in result)) throw new Error(result.message);
  return result;
}
function numeric(result: Extract<DamageEstimate, { rows: unknown }>, title: string) {
  const row = result.rows.find(row => row.title === title);
  expect(row).toBeDefined();
  expect(row?.unavailable).toBeUndefined();
  if (!row || typeof row.average !== "number" || typeof row.crit !== "number") throw new Error(`Missing numeric row: ${title}`);
  expect(row.average).toBeGreaterThan(0);
  return row as typeof row & { average: number; crit: number };
}
function colorRow(result: Awaited<ReturnType<typeof run>>, color: Color) {
  return numeric(result, label(labelKeys[color]));
}
async function closedForm(avatar: PanelAvatar, options: {
  ratio?: number; attackPercent?: number; damagePercent?: number; flat?: number;
} = {}) {
  const original = await readOriginalPanelNumbers(avatar, theme, { sourceOnly: true });
  if (!original) throw new Error("Missing public static metadata");
  const value = (key: string) => {
    const number = original.values[key];
    if (typeof number !== "number" || !Number.isFinite(number)) throw new Error(`Invalid static value: ${key}`);
    return number;
  };
  // One swordwind is one 50%-ATK charged hit. All fixtures use C0 and no resistance reduction.
  const attack = value("atk") + value("atkBase") * (options.attackPercent ?? 0) / 100;
  const base = attack * (options.ratio ?? 50) / 100 + (options.flat ?? 0);
  const defense = (avatar.level + 100) / (avatar.level + 100 + enemyLevel + 100);
  const damage = base * (1 + (options.damagePercent ?? value("dmg")) / 100) * defense * 0.9;
  const criticalRate = Math.max(0, Math.min(1, value("cpct") / 100));
  const criticalDamage = value("cdmg") / 100;
  return { average: damage * (1 + criticalRate * criticalDamage), crit: damage * (1 + criticalDamage) };
}
function matches(actual: { average: number; crit: number }, expected: { average: number; crit: number }) {
  expect(actual.average).toBeCloseTo(expected.average, 8);
  expect(actual.crit).toBeCloseTo(expected.crit, 8);
}

for (const useMiao of [false, true]) {
  const mode = useMiao ? "Miao" : "auto";

  test(`${mode}: the four swordwinds require 75101 and each uses one 50%-ATK hit`, async () => {
    const avatar = traveler();
    const active = await run(avatar, useMiao);
    const expected = await closedForm(avatar);
    for (const color of colors) matches(colorRow(active, color), expected);
    for (const enhancedProudSkillList of [undefined, [], [85101], [2_000_000_000]]) {
      const inactive = await run(traveler({ enhancedProudSkillList }), useMiao);
      for (const color of colors) expect(inactive.rows.some(row => row.title === label(labelKeys[color]))).toBe(false);
      // Existing level-10 Anemo skill data: keep an independent ordinary-damage baseline when locked.
      matches(numeric(inactive, "短按E伤害"), await closedForm(avatar, { ratio: 316.8 }));
      matches(numeric(inactive, "长按E总伤害"), await closedForm(avatar, { ratio: 21.6 * 2 + 30.24 * 4 + 345.6 }));
      for (const row of inactive.rows) {
        const retained = active.rows.find(other => other.title === row.title);
        expect(retained?.average).toEqual(row.average);
        expect(retained?.crit).toEqual(row.crit);
      }
    }
  });

  test(`${mode}: each elemental cup affects only its own swordwind and leaves Wind damage unchanged`, async () => {
    const avatar = traveler();
    const baseline = await run(avatar, useMiao);
    const main = numeric(baseline, label("anemoCharged"));
    for (const target of colors) {
      const equipped = cup(avatar, target);
      const changed = await run(equipped, useMiao);
      const bonus = artifactStatRecord(equipped.artis["4"]!).main!;
      expect(bonus.key).toBe(target);
      for (const color of colors) {
        const previous = colorRow(baseline, color), actual = colorRow(changed, color);
        const factor = color === target ? 1 + bonus.value / 100 : 1;
        matches(actual, { average: previous.average * factor, crit: previous.crit * factor });
      }
      matches(numeric(changed, label("anemoCharged")), main);
    }
    const repeated = await run(avatar, useMiao);
    for (const color of colors) matches(colorRow(repeated, color), colorRow(baseline, color));
  });

  test(`${mode}: Mistsplitter keeps universal 12% while its 28% stacks stay on the Wind owner`, async () => {
    for (const [affix, universal, ownStacks] of [[1, 12, 28], [2, 15, 35]] as const) {
      const avatar = weapon("雾切之回光", affix);
      const result = await run(avatar, useMiao);
      const expected = await closedForm(avatar, { damagePercent: universal });
      for (const color of colors) matches(colorRow(result, color), expected);
      matches(numeric(result, label("anemoCharged")), await closedForm(avatar,
        { ratio: 110.5 + 142.8 + 60 * 2, damagePercent: universal + ownStacks }));
    }
  });

  test(`${mode}: universal and charged dynamic bonuses survive once on every color`, async () => {
    const avatar = weapon("苍古自由之誓");
    const result = await run(avatar, useMiao);
    // R1: universal 10%, charged 16%, and owner's ATK +20%.
    const expected = await closedForm(avatar, { attackPercent: 20, damagePercent: 10 + 16 });
    for (const color of colors) matches(colorRow(result, color), expected);
  });

  test(`${mode}: 新枝 keeps the Wind 18%-ATK branch without treating stellar bonuses as universal`, async () => {
    const avatar = weapon("新枝");
    const result = await run(avatar, useMiao);
    const expected = await closedForm(avatar, { attackPercent: 18 });
    const changedOwner = await closedForm(avatar, { attackPercent: 12 });
    for (const color of colors) {
      const actual = colorRow(result, color);
      matches(actual, expected);
      expect(Math.abs(actual.average - changedOwner.average)).toBeGreaterThan(1);
    }
  });

  test(`${mode}: 白湖冬羽 stellar critical damage cannot pollute ordinary colored swordwinds`, async () => {
    const avatar = weapon("白湖冬羽");
    const result = await run(avatar, useMiao);
    // Preserve the inherited engines' different ATK stack assumptions, but not Miao's generic-cdmg storage error.
    const expected = await closedForm(avatar, { attackPercent: useMiao ? 8 : 24 });
    for (const color of colors) matches(colorRow(result, color), expected);
  });

  test(`${mode}: Song of Days Past adds one flat hit to a swordwind and two to the full Wind charge`, async () => {
    const avatar = traveler(), equipped = song(avatar);
    const baseline = await run(avatar, useMiao), result = await run(equipped, useMiao);
    const expected = await closedForm(equipped, { flat: 1200 });
    for (const color of colors) {
      const actual = colorRow(result, color);
      matches(actual, expected);
      expect(actual.average).toBeGreaterThan(colorRow(baseline, color).average);
    }
    matches(numeric(result, label("anemoCharged")), await closedForm(equipped,
      { ratio: 110.5 + 142.8 + 60 * 2, flat: 1200 * 2 }));
  });
}
