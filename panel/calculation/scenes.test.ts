import {expect,test}from'bun:test';
import {calculationSceneKey}from'./scenes.ts';
import {estimatePanelDamage}from'../damage.ts';
import {readPanelPreset}from'../lolomi/presets.ts';
import {readPanelTheme}from'../theme.ts';
test('scene identity ignores unused arguments and title wording, preserves assumptions',()=>{
 const first={dmg:({talent}:any,dmg:any)=>dmg(talent.e['技能伤害'],'e')};
 const second={dmg:({talent,attr}:any,dmg:any)=>dmg(talent.e["技能伤害"],"e")};
 expect(calculationSceneKey(first,{})).toBe(calculationSceneKey(second,{}));
 expect(calculationSceneKey(first,{})).not.toBe(calculationSceneKey(second,{q:true}));
 expect(calculationSceneKey({...first,hitElement:'pyro'},{})).not.toBe(calculationSceneKey({...second,hitElement:'hydro'},{}));
 expect(calculationSceneKey({...first,hitElement:'cryo'},{})).toBe(calculationSceneKey({...second,hitElement:'cryo'},{}));
 expect(calculationSceneKey(first,{team:['a','b']})).not.toBe(calculationSceneKey(second,{team:['b','a']}));
 const cycle:any={};cycle.self=cycle;
 expect(calculationSceneKey(first,cycle)).toBeUndefined();
 expect(calculationSceneKey(first,{custom:()=>1})).toBeUndefined();
});
const theme=await readPanelTheme();
test('unified scenarios retain defaults and expose independent combined attacks',async()=>{
 const preset=await readPanelPreset('jx',theme),avatar=Object.values(preset.avatars).find(a=>a.name==='安娜丝塔夏')!;
 const model=await estimatePanelDamage(avatar,theme,undefined,103,{includeComparison:false});
 const legacy=await estimatePanelDamage(avatar,theme,undefined,103,{includeComparison:false,useMiao:true});
 if(!('rows'in model)||!('rows'in legacy))throw Error('missing damage scenarios');
 for(const title of ['Q后点E苍星圣冕星超导总伤害','封存结束后Q裁灭三段总伤害']){
  const actual=model.rows.find(r=>r.title===title)!,reference=legacy.rows.find(r=>r.title===title)!;
  expect(actual.average).toBeGreaterThan(0);expect(actual.average).toBe(reference.average);
 }
 expect(model.rows.some(r=>r.title==='荣耀站场15秒总伤')).toBe(true);
});
test('supplemental scopes bound default stacks and C6 buffs',async()=>{
 const preset=await readPanelPreset('jx',theme),avatar=Object.values(preset.avatars).find(a=>a.name==='洛恩')!;
 for(const cons of [0,6]){
  const model=await estimatePanelDamage({...avatar,cons},theme,undefined,103,{includeComparison:false});
  if(!('rows'in model))throw Error(model.message);
  const row=model.rows.find(r=>r.title==='满buff EQ后普攻首段伤害')!;
  expect(row.average).toBeGreaterThan(0);expect(row.unavailable).not.toBe(true);
  expect(row.buffs.some(t=>t.startsWith('洛恩6命：'))).toBe(cons===6);
 }
});

test('scene identity keeps different talent and buff environments separate',()=>{
 const formula={dmg:({talent}:any,dmg:any)=>dmg(talent.e,'e')};
 expect(calculationSceneKey(formula,{}, {talent:{e:100},buffs:[]})).not.toBe(calculationSceneKey(formula,{}, {talent:{e:200},buffs:[]}));
 const captured=(amount:number)=>()=>amount;
 expect(calculationSceneKey(formula,{}, {buff:captured(10)})).not.toBe(calculationSceneKey(formula,{}, {buff:captured(20)}));
});
