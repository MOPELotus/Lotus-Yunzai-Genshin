import { expect, test } from 'bun:test';
import { readNativeTables } from './native.ts';
import type { PanelAvatar } from '../model.ts';
const avatar = {id: 19999999, name:'missing'} as PanelAvatar;
test('native character talent fallback validates identity before adopting Miao data', async () => {
 const detail = {id:avatar.id,name:'missing',talentData:{a:{hit:[100]}},weapon:'sword'};
 const result = await readNativeTables('missing',avatar,async () => detail);
 expect(result?.detail).toEqual(detail);
 expect(await readNativeTables('missing',avatar,async () => ({...detail,id:10000001}))).toBeUndefined();
 expect(await readNativeTables('missing',avatar,async () => ({id:avatar.id}))).toBeUndefined();
});
