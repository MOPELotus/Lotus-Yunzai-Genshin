import catalog from "./catalog.json";
import { artifactStatRecord, characterLevelBreakpoints, object, type PanelAvatar } from "../model.ts";
import { panelTalentLevels } from "../talent-levels.ts";
import type { PanelTheme } from "../theme.ts";

export class GcsimError extends Error {
  constructor(readonly code: "unsupported" | "incomplete" | "missing" | "integrity" | "failed" | "busy", readonly actor?: string) {
    super(`gcsim:${code}`);
  }
}

const stats: Readonly<Record<string, readonly [string, number]>> = {
  hpPlus: ["hp", 1], atkPlus: ["atk", 1], defPlus: ["def", 1], mastery: ["em", 1],
  hp: ["hp%", 0.01], atk: ["atk%", 0.01], def: ["def%", 0.01], cpct: ["cr", 0.01], cdmg: ["cd", 0.01],
  recharge: ["er", 0.01], heal: ["heal", 0.01], phy: ["phys%", 0.01],
  pyro: ["pyro%", 0.01], hydro: ["hydro%", 0.01], anemo: ["anemo%", 0.01], electro: ["electro%", 0.01],
  dendro: ["dendro%", 0.01], cryo: ["cryo%", 0.01], geo: ["geo%", 0.01],
};
const weaponKeys: Readonly<Record<string, string>> = catalog.weapons;
const setKeys: Readonly<Record<string, string>> = catalog.sets;
const characterKeys: Readonly<Record<string, string>> = catalog.characters;
const characterWeaponClasses: Readonly<Record<string, string>> = catalog.characterWeaponClasses;
const weaponClasses: Readonly<Record<string, string>> = catalog.weaponClasses;
const nationalIds = [10000052, 10000025, 10000023, 10000032] as const;
const weaponCaps = [20, 40, 50, 60, 70, 80, 90];
const slotStats: Readonly<Record<string, ReadonlySet<string>>> = {
  1: new Set(["hpPlus"]), 2: new Set(["atkPlus"]), 3: new Set(["hp", "atk", "def", "mastery", "recharge"]),
  4: new Set(["hp", "atk", "def", "mastery", "pyro", "hydro", "anemo", "electro", "dendro", "cryo", "geo", "phy"]),
  5: new Set(["hp", "atk", "def", "mastery", "cpct", "cdmg", "heal"]),
};
const integer = (value: number | undefined, min: number, max: number): value is number =>
  value !== undefined && Number.isInteger(value) && value >= min && value <= max;
const round = (value: number) => Number(value.toFixed(8));

export function projectGcsimAvatar(avatar: PanelAvatar, theme: PanelTheme) {
  const fail = () => { throw new GcsimError("incomplete", avatar.name); };
  const key = characterKeys[String(avatar.id)];
  const weapon = avatar.weapon;
  const weaponKey = weaponKeys[weapon?.name ?? ""];
  const promote = avatar.promote;
  const levels = panelTalentLevels(avatar, object(theme.characters[avatar.id]));
  if (!key || !weaponKey || weaponClasses[weaponKey] !== characterWeaponClasses[String(avatar.id)] ||
    !integer(promote, 0, 7) || !integer(avatar.level, 1, characterLevelBreakpoints[promote + 1]!) ||
    avatar.level < characterLevelBreakpoints[promote]! || !integer(avatar.cons, 0, 6) ||
    !integer(weapon?.promote, 0, 6) || !integer(weapon?.level, 1, weaponCaps[weapon.promote]!) ||
    weapon.level < (weapon.promote ? weaponCaps[weapon.promote - 1]! : 1) || !integer(weapon.affix, 1, 5) ||
    levels.some(level => !integer(level?.original, 1, 10))) return fail();
  const totals = new Map<string, number>();
  const sets = new Map<string, number>();
  const slots = Object.keys(avatar.artis);
  if (slots.length > 5 || slots.some(slot => !/^[1-5]$/u.test(slot))) return fail();
  for (const [slot, item] of Object.entries(avatar.artis)) {
    const set = setKeys[item.set ?? ""];
    const { main, subs, unrecognized } = artifactStatRecord(item);
    if (!set || item.scoreReady === false || !integer(item.star, 1, 5) || !integer(item.level, 0, [0, 4, 4, 12, 16, 20][item.star]!) ||
      !main || !slotStats[slot]?.has(main.key) || unrecognized || subs.length > 4 || subs.some(sub => sub.key === main.key) ||
      theme.artifactSets.get(item.name) !== item.set) return fail();
    sets.set(set, (sets.get(set) ?? 0) + 1);
    for (const entry of [main, ...subs]) {
      const stat = stats[entry.key];
      if (!stat || !Number.isFinite(entry.value) || entry.value < 0) return fail();
      totals.set(stat[0], (totals.get(stat[0]) ?? 0) + entry.value * stat[1]);
    }
  }
  const lines = [
    `${key} char lvl=${avatar.level}/${characterLevelBreakpoints[promote + 1]} cons=${avatar.cons} talent=${levels.map(level => level!.original).join(",")};`,
    `${key} add weapon="${weaponKey}" refine=${weapon.affix} lvl=${weapon.level}/${weaponCaps[weapon.promote]};`,
    ...[...sets].filter(([, count]) => count >= 2).map(([set, count]) => `${key} add set="${set}" count=${count >= 4 ? 4 : 2};`),
    ...(totals.size ? [`${key} add stats ${[...totals].sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => `${name}=${round(value)}`).join(" ")};`] : []),
  ];
  return { key, id: avatar.id, name: avatar.name, lines, artifactStats: Object.fromEntries([...totals].map(([key, value]) => [key, round(value)])) };
}

// gcsim v2.52.1 scripts/wasmbench/configs/raiden_national.txt (AGPL-3.0-or-later).
// Only the fixed target and rotation are reused; equipment comes from the selected archive.
const rotation = `active raidenshogun;
while 1 {
  raidenshogun skill;
  xingqiu skill, burst;
  bennett skill, burst;
  xiangling burst, skill;
  raidenshogun burst;
  raidenshogun attack:15;
}`;

export function buildGcsimConfig(avatars: readonly PanelAvatar[], theme: PanelTheme, iterations = 1000) {
  if (avatars.length !== 4 || new Set(avatars.map(avatar => avatar.id)).size !== 4 ||
    nationalIds.some(id => !avatars.some(avatar => avatar.id === id))) throw new GcsimError("unsupported");
  if (!integer(iterations, 1, 1000)) throw new GcsimError("failed");
  const members = nationalIds.map(id => projectGcsimAvatar(avatars.find(avatar => avatar.id === id)!, theme));
  const config = [`options iteration=${iterations} duration=90 workers=2 swap_delay=4;`,
    "target lvl=100 resist=0.1 particle_threshold=250000 particle_drop_count=1;",
    ...members.flatMap(member => member.lines), rotation, ""].join("\n");
  return { config, members, iterations, seconds: 90, rotation: "raiden-national" as const };
}

export type GcsimInput = ReturnType<typeof buildGcsimConfig>;
