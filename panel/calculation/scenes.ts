import {createHash} from 'node:crypto';
const compiler=new Bun.Transpiler({loader:'js',minifyWhitespace:true});
const identities=new WeakMap<Function,string>();
function expressionIdentity(fn:Function){
 const cached=identities.get(fn);if(cached)return cached;
 const source=fn.toString();
 const arrow=source.indexOf('=>');
 if(arrow<0||/^\s*async\b/.test(source))return undefined;
 const head=source.slice(0,arrow).trim().replace(/^\(/,'').replace(/\)$/,'');
 const body=source.slice(arrow+2).trim();
 if(head.includes(':')||head.includes('=')||head.includes('...')||head.includes('[')||head.startsWith('async ')||body.includes('`'))return undefined;
 const args:string[]=[];let depth=0,start=0;
 for(let i=0;i<head.length;i++){
  if(head[i]==='{')depth++;
  if(head[i]==='}')depth--;
  if(head[i]===','&&depth===0){args.push(head.slice(start,i));start=i+1;}
 }
 args.push(head.slice(start));
 const bindings=new Map<string,[number,string]>();
 args.forEach((arg,index)=>{for(const name of arg.match(/[$A-Z_a-z][\w$]*/g)??[])bindings.set(name,[index,arg.includes('{')?'field':'argument']);});
 const unquoted=body.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,'0');
 const used=new Set<string>();
 const keywords=new Set(['return','true','false','null','undefined','typeof','Math','Number','Object','Array','NaN','Infinity']);
 for(const token of unquoted.matchAll(/[$A-Z_a-z][\w$]*/g)){
  const name=token[0],index=token.index!;
  const before=unquoted.slice(0,index).trimEnd(),after=unquoted.slice(index+name.length).trimStart();
  if(before.endsWith('.')||after.startsWith(':'))continue;
  if(bindings.has(name)){used.add(name);continue;}
  if(!keywords.has(name))return undefined;
 }
 const bindingKey=JSON.stringify([...used].sort().map(name=>[name,...bindings.get(name)!]));
 const expression=body.startsWith('{')?'()=>'+body:'()=>('+body+')';
 try{const canonical=compiler.transformSync('export default ('+expression+');');
  const identity=createHash('sha256').update(bindingKey+'\n'+canonical).digest('hex');identities.set(fn,identity);return identity;
 }catch{return undefined;}
}
const opaqueFunctions=new WeakMap<Function,number>();
let nextFunction=0;
function canonical(value:unknown,seen=new Set<object>(),allowFunctions=false):unknown{
 if(typeof value==='function'&&allowFunctions){
  const expression=expressionIdentity(value);if(expression)return ['expression',expression];
  let id=opaqueFunctions.get(value);if(id===undefined){id=++nextFunction;opaqueFunctions.set(value,id);}return ['closure',id];
 }
 if(value===undefined)return ['undefined'];
 if(value===null)return ['null'];
 if(typeof value==='string'||typeof value==='boolean')return [typeof value,value];
 if(typeof value==='number'&&Number.isFinite(value))return ['number',value];
 if(typeof value!=='object')throw new TypeError('unsupported scene parameter');
 if(seen.has(value))throw new TypeError('cyclic scene parameter');
 seen.add(value);
 try{
  if(Array.isArray(value))return ['array',value.map(item=>canonical(item,seen,allowFunctions))];
  if(Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)throw new TypeError('unsupported scene parameter object');
  return ['object',Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v,seen,allowFunctions)])];
 }finally{seen.delete(value);}
}
export interface CalculationScenario {
 readonly dmg?:Function;
 readonly check?:Function;
 readonly cons?:number;
 readonly hitElement?:string;
}
export function calculationSceneKey(formula:CalculationScenario,params:Readonly<Record<string,unknown>>,environment?:unknown){
 if(!formula.dmg)return;
 const expression=expressionIdentity(formula.dmg);if(!expression)return;
 const condition=formula.check?expressionIdentity(formula.check):'';
 if(formula.check&&!condition)return;
 try{return JSON.stringify([expression,condition,formula.cons??0,formula.hitElement??'',canonical(params),canonical(environment,new Set(),true)]);}catch{return undefined;}
}
