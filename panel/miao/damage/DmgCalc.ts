import {createDamageCalculator} from '../../calculation/api.ts';
import {calculateDamage} from '../../calculation/damage-core.ts';
/*
* 伤害计算 - 计算伤害
* */
import { eleBaseDmg, erTitle, breakBaseDmg, cryBaseDmg, elationBaseDmg, erType } from './DmgCalcMeta.ts'
import DmgMastery from './DmgMastery.ts'
import sharedDmgMastery from '../../lolomi/engine/DmgMastery.ts'
import lodash from './compat.ts'
import type { AttributeState, CalculateAttribute } from './DmgAttr.ts'
import type { DamageCalculator, DamageResult, DynamicDamage, Params } from './rule-types.ts'

interface DamageInputs {
  pctNum: number;
  talent: string | false;
  ele: string | false;
  basicNum: number;
  mode: string;
  dynamicData: DynamicDamage | false;
  params: Params | false;
}
export interface DamageFunctionInputs {
  ds: { calc: CalculateAttribute; [key: string]: unknown };
  attr: AttributeState;
  level?: number;
  enemyLv: number;
  showDetail?: boolean;
  game: "gs" | "sr";
  params?: Params;
  reactionModifiers?:Readonly<Record<string,string>>;
}
type SkillModifier = Record<"pct" | "dmg" | "enemydmg" | "cpct" | "cdmg" | "def" | "ignore" | "multi" | "plus", number>;

// The canonical Cryo stellar-swirl key is implemented by the shared core.
// Leave its tier factor unresolved here; all inherited Miao keys keep their
// existing mastery tables and parameter defaults.
const reactionFactor = (element: string, characterElement: string, talent: string | false, params: Params | false): number | undefined =>
  element === 'starSwirlCryo' ? undefined : DmgMastery.getBasePct(element, characterElement, talent, params);
const reactionMastery = (element: string, mastery: number): number => element === 'starSwirlCryo'
  ? sharedDmgMastery.getMultiple(element, mastery) : DmgMastery.getMultiple(element, mastery);

let DmgCalc = {
  calcRet(fnArgs: DamageInputs, data: DamageFunctionInputs): DamageResult {
    const reaction = {
      factor: (element: string) => reactionFactor(element, data.attr.element, fnArgs.talent, fnArgs.params),
      share: false,
      mastery: (element: string) => reactionMastery(element, data.ds.calc(data.attr.mastery)),
    };
    return calculateDamage({...fnArgs, basicNum: fnArgs.mode === 'basic' ? fnArgs.basicNum : 0, reaction}, data);
  },
  getDmgFn(data: DamageFunctionInputs) {
    return createDamageCalculator({...data, includeFlatBase: false, reactionAliases: erTitle, reaction: {
      factor: (element, talent, params, characterElement) => reactionFactor(element, characterElement, talent, params),
      mastery: reactionMastery, share: false,
    }});
  }
}
export default DmgCalc
