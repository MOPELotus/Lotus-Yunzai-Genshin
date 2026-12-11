import { expect, test } from 'bun:test';
import { estimatePanelDamage } from './damage.ts';
import { readPanelPreset } from './lolomi/presets.ts';
import { readNativeTables } from './lolomi/native.ts';
import type { PanelTheme, } from './theme.ts';
import type { PanelAvatar } from './model.ts';

const theme: PanelTheme = { characters: {}, artifacts: new Map(), artifactSets: new Map(), async picture() {} };
const calculate = async (avatar: PanelAvatar) => {
  const result = await estimatePanelDamage(avatar, theme, undefined, 103, { includeComparison: false });
  if (!('rows' in result)) throw new Error(result.message);
  expect(result.ruleAuthors).toEqual(['洛洛米']);
  return result.rows;
};
for (const code of ['jx', 'hb', 'fz', 'by', 'pm'] as const) {
  test(`Lolomi 1.5.0 ${code} Diona preset computes shield, healing and bounded rotation`, async () => {
    const snapshot = await readPanelPreset(code, theme);
    const avatar = snapshot.avatars['10000039']!;
    const rows = await calculate(avatar);
    expect(rows[0]!.average).toBeGreaterThan(0);
    expect(rows[1]!.average).toBeGreaterThan(0);
    expect(Number(rows[4]!.average) / Number(rows[3]!.average)).toBeCloseTo(2.5, 9);
    for (const row of rows.filter(row => row.title.includes('15秒总伤'))) {
      expect(Number.isFinite(row.average) && Number(row.average) > 0).toBe(true);
    }
    const noC4 = await calculate({ ...avatar, cons: 3 });
    const withC4 = await calculate({ ...avatar, cons: 4 });
    expect(Number(withC4.find(row => row.title === '单人站场15秒总伤')!.average)).toBeGreaterThan(
      Number(noC4.find(row => row.title === '单人站场15秒总伤')!.average));
  });
}
test('Varka timeline computes both standard teams and gates the untyped C2 hit', async () => {
  const avatar = (await readPanelPreset('jx', theme)).avatars['10000128']!;
  const c1 = await calculate({ ...avatar, cons: 1 });
  const c2 = await calculate({ ...avatar, cons: 2 });
  expect(c1.some(row => row.title === '二命额外风伤')).toBe(false);
  expect(Number(c2.find(row => row.title === '二命额外风伤')!.average)).toBeGreaterThan(0);
  const rows = await calculate(avatar);
  const rotations = rows.filter(row => row.title.includes('一轮站场总伤'));
  expect(rotations).toHaveLength(3);
  for (const row of rotations) expect(Number.isFinite(row.average) && Number(row.average) > 0).toBe(true);
  expect(Number(rotations[1]!.average)).not.toBe(Number(rotations[2]!.average));
});
test('Bundled Anastasia retains current critical ascension and native array multipliers', async () => {
  const avatar = (await readPanelPreset('jx', theme)).avatars['10000149']!;
  const tables = await readNativeTables('安娜丝塔夏', avatar);
  expect(tables?.detail.growAttr).toEqual({ key: 'cdmg', value: 38.4 });
  const details = tables?.detail.talentData as any;
  expect(details.e['一段星超导/星扩散伤害2'][0]).toEqual([43.3, 65]);
});

test('Miao Klee hides C6 details before C6 and Nilou defaults to bloom', async () => {
  const { readPanelTheme } = await import('./theme.ts');
  const { resolvePanelWeapon } = await import('./equipment-change.ts');
  const actualTheme = await readPanelTheme();
  const snapshot = await readPanelPreset('jx', actualTheme);
  const klee = snapshot.avatars['10000029']!;
  for (const cons of [5, 6]) {
    const result = await estimatePanelDamage({ ...klee, cons }, actualTheme, undefined, 103, { useMiao: true, includeComparison: false });
    if (!('rows' in result)) throw new Error(result.message);
    expect(result.rows.filter(row => row.title.includes('6命Q后'))).toHaveLength(cons === 6 ? 2 : 0);
  }
  const nilou = snapshot.avatars['10000070']!;
  const result = await estimatePanelDamage(nilou, actualTheme, undefined, 103, { useMiao: true, includeComparison: false });
  if (!('rows' in result)) throw new Error(result.message);
  expect(result.rows[result.selected]!.title).toBe('丰穰之核伤害');
  for (const [input, type, canonical] of [
    ['纳塔锻造双手剑', 'claymore', '撼地者'],
    ['挪德卡莱锻造弓', 'bow', '罗网勾针'],
    ['至冬锻造长枪', 'polearm', '戍望谣歌'],
  ] as const) expect(await resolvePanelWeapon(input, type, actualTheme)).toMatchObject({ canonical });
});
