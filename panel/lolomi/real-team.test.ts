import type { RuleBuff } from "../miao/damage/rule-types.ts";
import { expect,test } from 'bun:test';
import { bindRealTeam, prepareRealTeam, applyRealTeam } from './real-team.ts';
import { readPanelPreset } from './presets.ts';
import { estimatePanelDamage } from '../damage.ts';
import { panelTalentLevels } from '../talent-levels.ts';
import type { PanelTheme } from '../theme.ts';
import type { PanelSnapshot, PanelAvatar } from '../model.ts';
const theme: PanelTheme={characters:{},artifacts:new Map(),artifactSets:new Map(),async picture(){}};
const fixture=async()=>{
 const raw=await readPanelPreset('jx',theme);
 const ids=[10000052,10000032,10000023,10000025];
 const avatars=Object.fromEntries(ids.map(id=>[id,{...raw.avatars[id]!,_source:'enka' as const}]));
 return {...raw,uid:'100000123',_profile:123,avatars} as PanelSnapshot;
};
test('real teammate numeric, tiers, sets, weapon and missing member fallback remain isolated',async()=>{
 const snapshot=await fixture();const main=snapshot.avatars[10000052]!;
 const b=bindRealTeam(snapshot,main,snapshot.uid,async()=>{})!;
 const ctx=await prepareRealTeam(b,main,async p=>({attr:{atkBase:800,atk:2000},detail:{talentData:{q:{'攻击力加成比例':Array(15).fill(139)}}}}));
 const params={Bennett_best:true,XiangLing_best:true,XingQiu_best:true,zongshi:true};
 const result=applyRealTeam(params,ctx);
 expect(result.Bennett_atkPlus).toBe(1112);expect(result.Bennett_cons).toBe(snapshot.avatars[10000032]!.cons);
 expect(params).toEqual({Bennett_best:true,XiangLing_best:true,XingQiu_best:true,zongshi:true});
 expect(applyRealTeam({...params,_isTierCompare:true},ctx)).toEqual({...params,_isTierCompare:true});
 expect(applyRealTeam({Nahida_best:true},ctx)).toEqual({Nahida_best:true});
});
test('binding rejects other UID, other main objects, mutated versions, and revoked owner',async()=>{
 const snapshot=await fixture(),main=snapshot.avatars[10000052]!;
 expect(bindRealTeam(snapshot,main,'999999999',async()=>{})).toBeUndefined();
 const b=bindRealTeam(snapshot,main,snapshot.uid,async()=>{})!;
 expect(await prepareRealTeam(b,{...main},async()=>undefined)).toBeUndefined();
 const changed={...main,_source:'change' as const};
 const trial=bindRealTeam(snapshot,main,snapshot.uid,async()=>{},changed)!;
 expect(await prepareRealTeam(trial,changed,async()=>undefined)).toBeDefined();
 (snapshot as { _profile:number })._profile++;
 expect(await prepareRealTeam(b,main,async()=>undefined)).toBeUndefined();
 const revoked=bindRealTeam(snapshot,main,snapshot.uid,async()=>{throw new Error('revoked')})!;
 await expect(prepareRealTeam(revoked,main,async()=>undefined)).rejects.toThrow('revoked');
});
test('missing or failed data preserves old preset and real results change through actual engine',async()=>{
 const snapshot=await fixture(),main=snapshot.avatars[10000052]!;
 const binding=bindRealTeam(snapshot,main,snapshot.uid,async()=>{})!;
 const ctx=await prepareRealTeam(binding,main,async()=>undefined);
 expect(applyRealTeam({Bennett_best:true},ctx)).toEqual({Bennett_best:true});
 const baseline=await estimatePanelDamage(main,theme,undefined,103,{includeComparison:false});
 const current=await estimatePanelDamage(main,theme,undefined,103,{includeComparison:false,realTeam:binding});
 expect('rows' in baseline).toBe(true);expect('rows' in current).toBe(true);
 if('rows' in baseline&&'rows' in current){
  expect(current.rows.length).toBe(baseline.rows.length);
  expect(current.rows.some((r,i)=>r.average!==baseline.rows[i]?.average)).toBe(true);
 }
});
test('actual displayed talent level normalizes C3, refreshed talent and official archive',()=>{
 const p={id:10000032,elem:'pyro',cons:5,talent:{q:10},_source:'enka'} as PanelAvatar;
 expect(panelTalentLevels(p,{talentCons:{q:5}})[2]?.level).toBe(13);
 expect(panelTalentLevels({...p,refreshedTalent:{q:8}},{talentCons:{q:5}})[2]?.level).toBe(11);
 expect(panelTalentLevels({...p,_source:'mysPanel',_lotus:{properties:[]}},{talentCons:{q:5}},{talentCons:{q:5}})[2]?.level).toBe(13);
});

test('actual weapon refine and artifact sets replace full-team presets while partial teams preserve missing flags',async()=>{
 const snapshot=await fixture(),main=snapshot.avatars[10000052]!;
 const b=bindRealTeam(snapshot,main,snapshot.uid,async()=>{})!;
 const ctx=await prepareRealTeam(b,main,async p=>({attr:{atkBase:800,atk:2000},detail:{}}));
 const full=applyRealTeam({Bennett_best:true,XiangLing_best:true,XingQiu_best:true,jincheng:true},ctx);
 expect(full.jincheng).toBe(false);
 const partial=applyRealTeam({Bennett_best:true,Nahida_best:true,jincheng:true},ctx);
 expect(partial.Nahida_best).toBe(true);expect(partial.jincheng).toBe(true);
 const withSets={...snapshot,avatars:{...snapshot.avatars,[10000032]:{...snapshot.avatars[10000032]!,artis:Object.fromEntries([1,2,3,4].map(i=>[i,{name:'test',set:'烬城勇者绘卷',level:20,star:5,attrIds:[]}]))}}} as PanelSnapshot;
 const sets=await prepareRealTeam(bindRealTeam(withSets,main,withSets.uid,async()=>{}),main,async()=>({attr:{atkBase:800},detail:{}}));
 expect(applyRealTeam({Bennett_best:true},sets).jincheng).toBe(true);
});
test('derived support reads normalized thirteen-level talent instead of base ten',async()=>{
 const snapshot=await fixture(),main=snapshot.avatars[10000052]!;
 const ctx=await prepareRealTeam(bindRealTeam(snapshot,main,snapshot.uid,async()=>{}),main,async p=>({attr:{atkBase:800},detail:{talentData:{q:{'攻击力加成比例':Array.from({length:15},(_,i)=>i+1)}}},talent:{q:13}}));
 expect(applyRealTeam({Bennett_best:true},ctx).Bennett_atkPlus).toBe(104);
});

test('real Pingmo weapon absence and R1/R5 obey shared weapon maximum, Xianyun weapon injects or zeros',async()=>{
 const {TeamBuff}=await import('./rules/teambuffs.ts');
 const {nativeWeaponEffects}=await import('./native.ts');
 const {default: attributes}=await import('../calculation/attributes.ts');
 const pingmo=TeamBuff.find((buff: {check?:unknown})=>String(buff.check).includes('params.Pingmo_low'))!;
 const make=(name:string,weapon:string,affix:number)=>({name,cons:6,weapon:{name:weapon,affix},attr:{atk:3000},artis:{sets:{}}});
 for(const [weapon,refine,self,expected] of [['无锋剑',1,1,1200],['吹葭',1,1,1200],['萍末专武',1,1,1200],['吹葭',5,1,1400],['吹葭',1,5,1400]] as const){
  const context={profiles:new Map([['Pingmo',make('萍末',weapon,refine)]]),sources:{}};
  const params=applyRealTeam({Pingmo_best:true,qixuan_heyi:false},context);
  expect(params.Pingmo_chuijiaRefine).toBe(['吹葭','萍末专武'].includes(weapon)?refine-1:-1);
  const originalAttr=attributes.getAttr({attr:{atkBase:1000,atk:1000,hpBase:10000,hp:10000,dmg:0},weapon:{name:'吹葭',affix:self},char:{elem:'pyro'}});
  const result=attributes.calcAttr({originalAttr,buffs:[pingmo,...nativeWeaponEffects('吹葭',{},self)] as RuleBuff[],meta:{characterName:'迪卢克',cons:0,trees:{}},params,artis:{}}).attr;
  expect(attributes.getAttrValue(result.atk)).toBe(expected);
 }
 for(const [weapon,refine,expected] of [['鹤鸣余音',1,28],['鹤鸣余音',5,80],['天空之卷',1,0]] as const){
  const context={profiles:new Map([['XianYun',make('闲云',weapon,refine)]]),sources:{}};
  const params=applyRealTeam({XianYun_best:true},context);
  expect(params.XianYun_weaponA3Dmg).toBe(expected);
  const buff=TeamBuff.find((row:{check?:unknown})=>String(row.check).includes('params.XianYun_low'))!;
  const data = buff.data as unknown as { a3Dmg: (context: {params: Record<string,unknown>}) => number };
  expect(data.a3Dmg({params})).toBe(expected);
 }
});
