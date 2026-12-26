import {calculateDamage} from './damage-core.ts';
import {erTitle} from '../lolomi/engine/DmgCalcMeta.ts';
import collection from '../lolomi/compat.ts';
import type {DamageFunctionInputs} from '../miao/damage/DmgCalc.ts';
import type {DamageResult,DynamicDamage,Params} from '../miao/damage/rule-types.ts';
export interface CalculationScope extends DamageFunctionInputs {
 readonly reaction?: {factor?: (element:string,talent:string|false,params:Params|false,characterElement:string)=>number|undefined; mastery?: (element:string,mastery:number)=>number; share?:boolean};
 readonly includeFlatBase?:boolean;
 readonly reactionAliases?:Readonly<Record<string,string>>;
}
export interface Calculator {
 (ratio?:number,talent?:string|false,element?:string|false,base?:number,mode?:string,dynamic?:DynamicDamage|false,params?:Params|false):DamageResult;
 basic(base?:number,talent?:string|false,element?:string|false,dynamic?:DynamicDamage|false,params?:Params|false):DamageResult;
 dynamic(ratio?:number,talent?:string|false,dynamic?:DynamicDamage|false,element?:string|false,paramsOrBase?:Params|false|number):DamageResult;
 reaction(element?:string|false,paramsOrTalent?:Params|false|string,talent?:string):DamageResult;
 withAttr(overrides?:Partial<CalculationScope['attr']>):Calculator;
 withParams(overrides?:Params):Calculator;
 heal(value:number):DamageResult;
 shield(value:number):DamageResult;
 swirl():DamageResult;
}
export function createDamageCalculator(data:CalculationScope):Calculator {
 const run=((pctNum=0,talent:string|false=false,ele:string|false=false,basicNum=0,mode='talent',dynamicData:DynamicDamage|false=false,params:Params|false=false)=>{
  const aliases=data.reactionAliases ?? erTitle as Readonly<Record<string,string>>;
  const element=ele?(aliases[ele]||ele):false;
  return calculateDamage({pctNum:data.game==='sr'?pctNum*100:pctNum,talent,ele:element,
   basicNum:mode==='basic'||data.includeFlatBase!==false?basicNum:0,mode,dynamicData,params,reaction:{...data.reaction,modifierKey:element?data.reactionModifiers?.[element]:undefined}},data);
 })as Calculator;
 run.withAttr=(overrides={})=>{
  const attr=collection.merge(collection.cloneDeep(data.attr),collection.cloneDeep(overrides))as CalculationScope['attr'];
  return createDamageCalculator({...data,attr,ds:{...data.ds,attr}});
 };
 run.withParams=(overrides={})=>{
  const params={...data.params,...overrides};return createDamageCalculator({...data,params,ds:{...data.ds,params}});
 };
 run.basic=(base=0,talent=false,element=false,dynamic=false,params=false)=>run(0,talent,element,base,'basic',dynamic,params);
 run.dynamic=(ratio=0,talent=false,dynamic=false,element=false,paramsOrBase=false)=>run(ratio,talent,element,
  typeof paramsOrBase==='number'?paramsOrBase:0,'talent',dynamic,typeof paramsOrBase==='number'?false:paramsOrBase);
 run.reaction=(element=false,paramsOrTalent=false,talent='fy')=>{
  const params=typeof paramsOrTalent==='string'?false:paramsOrTalent;
  let skill=typeof paramsOrTalent==='string'?paramsOrTalent:talent;
  if(['shock','burn','windShear','bleed'].includes(String(element)))skill='dot';
  if(['superBreak','lightningBreak','fireBreak','windBreak','physicalBreak','quantumBreak','imaginaryBreak','iceBreak'].includes(String(element)))skill='break';
  return run(0,skill,element,0,'basic',false,params);
 };
 run.heal=value=>({avg:value*(1+data.ds.calc(data.attr.heal)/100+data.attr.heal.inc/100)});
 run.shield=value=>({avg:value*(data.ds.calc(data.attr.shield)/100)*(data.attr.shield.inc/100)});
 run.swirl=()=>run(0,'fy','swirl');
 return run;
}
