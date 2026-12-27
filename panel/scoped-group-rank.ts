import type { ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile, QqBotGroupProfileProvider } from "../../../lib/adapters/qqbot-group-profiles.ts";
import { renderRankPages } from "../../../lib/rank-pages.ts";
import { availableRankMode, displayedRankScore, projectRankAvatar, rankModeNames, type RankAvatar, type RankMode, type resolveGroupPanelRank } from "./group-rank-model.ts";
import { renderGroupPanelRank } from "./card.ts";
import { createGenshinGroupShowcaseReader } from "./showcase-reader.ts";
import { readGenshinShowcaseSettings as readGenshinShowcaseServer, type GenshinShowcaseSettingsReader } from "./showcase-config.ts";
import type { PanelSnapshot, PanelAvatar } from "./model.ts";
import type { PanelTheme } from "./theme.ts";

type Intent = NonNullable<Awaited<ReturnType<typeof resolveGroupPanelRank>>>;
export type ScopedGenshinPublicResult = { readonly kind:"snapshot"; readonly snapshot:PanelSnapshot } | { readonly kind:"not-listed" } | { readonly kind:"failed"; readonly fallback:boolean };
type RankReply = Awaited<ReturnType<typeof renderRankPages>> | (string | {type:"image";file:Uint8Array})[] | string;
type PublicRows = {readonly kind:"public-rows";readonly rows:readonly Ranked[];readonly at:number;readonly validate:()=>Promise<void>};
type Ranked = {readonly binding:QqBotGroupProfile;readonly snapshot:PanelSnapshot;readonly publicAvatar:PanelAvatar;readonly avatar:RankAvatar;readonly mode:RankMode};
export interface ScopedGenshinRankOptions {
 readonly readPublic?: (entry:QqBotGroupProfile,theme:PanelTheme,signal:AbortSignal)=>Promise<ScopedGenshinPublicResult>;
 readonly readShowcase?:ReturnType<typeof createGenshinGroupShowcaseReader>;
 readonly readSelector?:GenshinShowcaseSettingsReader;
 readonly project?:typeof projectRankAvatar;
 readonly render?: (...args:Parameters<typeof renderGroupPanelRank>)=>Promise<{readonly png:Uint8Array}>;
 readonly renderStrongest?: (snapshot:PanelSnapshot,avatar:PanelAvatar,theme:PanelTheme,signal:AbortSignal,limit?:number)=>Promise<{readonly png:Uint8Array}>;
 readonly timeoutMs?:number;
 readonly clock?:()=>number;
}
const subject=(entry:QqBotGroupProfile)=>JSON.stringify([entry.owner,entry.profileId,entry.revision,entry.role.gameBiz,entry.role.region,entry.role.uid]);
export function createScopedGenshinGroupRank(scope:ScopedBusinessIdentity,provider:QqBotGroupProfileProvider,lifecycle:AbortSignal,options:ScopedGenshinRankOptions={}) {
 const signal=AbortSignal.any([scope.signal,lifecycle]);let running=false;const clock=options.clock??Date.now;
 const verify=async()=>{signal.throwIfAborted();await scope.verify();await provider.verify();if(provider.conversationKey!==scope.conversationKey)throw new DOMException("scoped-group-rank-conversation","AbortError");signal.throwIfAborted();};
 const readShowcase=options.readShowcase??createGenshinGroupShowcaseReader();
 let cache:PublicRows|undefined;
 const run = async(intent:Intent,loadTheme:()=>Promise<PanelTheme>,context:{inlineImageByteLimit?:number;reply?:(message:string)=>unknown},collectOnly=false):Promise<RankReply|PublicRows>=>{
  if(running)return "本会话的原神群排行正在更新，请稍后再试。";
  running=true;
  try{
   await verify();if(!await provider.groupEnabled("gs","panel-rank"))return "当前会话的原神群排行已关闭。";
   const listed=await provider.list("gs",{signal});await verify();
   if(!listed)return "当前协议暂时无法核对群成员，请稍后再试。";
   if(listed.length>10_000)throw new RangeError("scoped-group-rank-limit");
   const unique=new Map<string,QqBotGroupProfile>();
   for(const entry of listed){
    if(!entry.current()||!/^qqbot_[a-f0-9]{64}$/u.test(entry.owner)||!/^\d{9,10}$/u.test(entry.role.uid)||!["hk4e_cn","hk4e_global"].includes(entry.role.gameBiz)||!await provider.isVisible("gs",entry.owner))continue;
    const key=JSON.stringify([entry.role.gameBiz,entry.role.region,entry.role.uid]);if(!unique.has(key))unique.set(key,entry);
   }
   if(!unique.size)return "本群暂无可参与原神排行的已关联角色。";
   const [theme,selector]=await Promise.all([loadTheme(),options.readSelector?.()??readGenshinShowcaseServer()]);await verify();
   await Promise.resolve(context.reply?.(`正在读取本群 ${unique.size} 个已关联角色的公开战绩或展柜。`)).catch(()=>{});
   const verifyEntry=async(entry:QqBotGroupProfile)=>{await verify();await entry.verify();if(!entry.current()||!await provider.isVisible("gs",entry.owner)||!await provider.groupEnabled("gs","panel-rank"))throw new DOMException("scoped-group-rank-entry-changed","AbortError");};
   const values:Ranked[]=[],queue=unique.values(),deadline=clock()+(options.timeoutMs??45_000);let missing=0,failed=0,unqueried=0,official=0,anonymous=0;
   const requested=intent.character?availableRankMode(intent.mode,intent.character):intent.mode;
   async function worker(){for(const entry of queue){
    if(clock()>=deadline){unqueried++;continue;}
    await verifyEntry(entry);
    try{
     const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(Math.max(1,Math.min(10_000,deadline-clock())))]);
     const result=await options.readPublic?.(entry,theme,requestSignal);
     if(result?.kind==="not-listed"){missing++;continue;}
     if(result?.kind==="failed"&&!result.fallback){failed++;continue;}
     let snapshot:PanelSnapshot|undefined;
     if(result?.kind==="snapshot"){snapshot=result.snapshot;official++;}else{snapshot=await readShowcase(entry.role,selector,theme,requestSignal);anonymous++;}
     await verifyEntry(entry);requestSignal.throwIfAborted();
     if(!snapshot){missing++;continue;}
     if(snapshot.uid!==entry.role.uid)throw new Error("scoped-group-rank-target-changed");
     let found=false;
     for(const publicAvatar of Object.values(snapshot.avatars)){
      if(intent.character&&publicAvatar.id!==intent.character.id)continue;
      const avatar=await(options.project??projectRankAvatar)(publicAvatar,theme);if(!avatar)continue;
      const mode=intent.character?requested:availableRankMode(requested,avatar);const score=avatar[mode]?.score;
      if(collectOnly ? ![avatar.artifacts?.score,avatar.damage?.score].some(value=>typeof value==="number"&&Number.isFinite(value)&&value>0) : typeof score!=="number"||!Number.isFinite(score)||score<=0)continue;
      values.push({binding:entry,snapshot,publicAvatar,avatar,mode});found=true;
     }
     if(!found)missing++;
    }catch{signal.throwIfAborted();failed++;}
   }}
   await Promise.all(Array.from({length:Math.min(3,unique.size)},worker));await verify();
   if(collectOnly){
    if(failed||unqueried)return;
    const validate=async()=>{await verify();if(!await provider.groupEnabled("gs","panel-rank"))throw new Error("group-markers-disabled");const listed=await provider.list("gs",{signal});if(!listed)throw new Error("group-markers-roster-missing");const keys=new Set(listed.map(subject));for(const row of values){if(!keys.has(subject(row.binding)))throw new Error("group-markers-binding-changed");await verifyEntry(row.binding);}};
    await validate();return cache={kind:"public-rows",rows:values,at:clock(),validate};
   }
   const summary=`已关联 ${unique.size} · 可评分 ${new Set(values.map(row=>subject(row.binding))).size} · 未公开/未展示 ${missing} · 读取失败 ${failed}${unqueried?` · 未完成 ${unqueried}`:""} · 官方公开 ${official} / 匿名展柜 ${anonymous}${values.some(row=>row.mode!==requested)?" · 无伤害规则角色按圣遗物评分":""}${provider.complete?"":" · 成员范围不完整"}${provider.membership?.kind==="guild"?" · 成员范围为服务器，未核实各频道访问权限":""}`;
   let selected:Ranked[];
   const order=(a:Ranked,b:Ranked)=>b.avatar[b.mode]!.score-a.avatar[a.mode]!.score||b.binding.role.uid.localeCompare(a.binding.role.uid)||a.binding.owner.localeCompare(b.binding.owner);
   if(intent.character)selected=[...values].sort(order);else{
    const winners=new Map<number,Ranked>();for(const row of values){const previous=winners.get(row.avatar.id);if(!previous||order(row,previous)<0)winners.set(row.avatar.id,row);}selected=[...winners.values()].sort((a,b)=>a.binding.role.uid.localeCompare(b.binding.role.uid)||a.avatar.id-b.avatar.id);
   }
   if(!selected.length)return `暂无可评分的公开展示角色。\n${summary}`;
   if(intent.strongest)selected=selected.slice(0,1);
   const validate=async()=>{await verify();if(!await provider.groupEnabled("gs","panel-rank"))throw new Error("scoped-group-rank-disabled");const current=await provider.list("gs",{signal});if(!current)throw new Error("scoped-group-rank-roster-missing");const valid=new Set(current.map(subject));for(const row of selected){if(!valid.has(subject(row.binding)))throw new Error("scoped-group-rank-member-changed");await verifyEntry(row.binding);}};
   await validate();
   let output: Awaited<ReturnType<typeof renderRankPages>> | (string | {type:"image";file:Uint8Array})[] | string;
   if(intent.strongest&&options.renderStrongest){const lead=selected[0]!;const image=await options.renderStrongest(lead.snapshot,lead.publicAvatar,{...theme,galleryPortrait:undefined},signal,context.inlineImageByteLimit);output=[`${lead.avatar.name} · UID ${lead.binding.role.uid}\n${summary}`,{type:"image" as const,file:image.png}];}
   else{
    const pages=await renderRankPages(selected.map(row=>({uid:row.binding.role.uid,avatar:row.avatar})),(rows,pagination)=>(options.render??renderGroupPanelRank)(intent.character?.name??"",requested,rows,theme,undefined,{signal,inlineImageByteLimit:context.inlineImageByteLimit,refreshSummary:summary,groupScopeDescription:"已核对成员关联的原神角色；仅读取官方实际公开战绩或独立匿名展柜。",pagination,...(!intent.character?{aggregateTitle:`#群${rankModeNames[requested]}排行`}:{})}),signal);
    output=pages??selected.map((row,index)=>`${index+1}. ${row.avatar.name} · UID ${row.binding.role.uid} · ${rankModeNames[row.mode]} ${displayedRankScore(row.avatar,row.mode)?.toFixed(1)}`).join("\n");
   }
   await validate();return output;
  }catch{if(!signal.aborted&&scope.current()&&provider.current())return "原神群排行读取失败或成员状态已变化，请重新查询。";}
  finally{running=false;}
 };
 const query = async(intent:Intent,loadTheme:()=>Promise<PanelTheme>,context:{inlineImageByteLimit?:number;reply?:(message:string)=>unknown}):Promise<RankReply>=>{
  const result=await run(intent,loadTheme,context);
  if(result && typeof result==="object" && "kind" in result)throw new Error("group-rank-internal-result");
  return result as RankReply;
 };
 return Object.assign(query,{
  async listMarkers(profileId:number,role:{uid:string;region:string;gameBiz:string},ids:readonly number[],loadTheme:()=>Promise<PanelTheme>,limit=15){
   try{
    await verify();if(!await provider.groupEnabled("gs","panel-rank"))return;
    let snapshot=cache;
    if(snapshot && clock()-snapshot.at>=0 && clock()-snapshot.at<=5_000){try{await snapshot.validate();}catch{snapshot=cache=undefined;}}else snapshot=cache=undefined;
    if(!snapshot){const result=await run({aggregate:true,mode:"artifacts",strongest:undefined,character:undefined},loadTheme,{},true);if(!result||typeof result!=="object"||!("kind"in result))return;snapshot=result;}
    const markers=new Map<number,{rank:number;mode:"damage"|"artifacts"}>();
    const own=snapshot.rows.filter(row=>row.binding.owner===scope.owner&&row.binding.profileId===profileId&&row.binding.role.uid===role.uid&&row.binding.role.region===role.region&&row.binding.role.gameBiz===role.gameBiz);
    for(const id of ids)for(const mode of ["artifacts","damage"]as const){
     if(!own.some(row=>row.avatar.id===id&&row.avatar[mode]))continue;
     const rows=snapshot.rows.filter(row=>row.avatar.id===id&&row.avatar[mode]).toSorted((a,b)=>b.avatar[mode]!.score-a.avatar[mode]!.score||b.binding.role.uid.localeCompare(a.binding.role.uid)||a.binding.owner.localeCompare(b.binding.owner));
     const rank=rows.findIndex(row=>row.binding.owner===scope.owner&&row.binding.profileId===profileId&&row.binding.role.uid===role.uid)+1;
     if(rank>0&&rank<=limit&&rank<=(markers.get(id)?.rank??limit))markers.set(id,{rank,mode});
    }
    const validate=async()=>{try{if(clock()-snapshot!.at<0||clock()-snapshot!.at>5_000)return false;await snapshot!.validate();return true;}catch{return false;}};
    return {markers,participating:own.length>0,scopeDescription:`仅已核对${provider.membership?.kind==="guild"?"服务器":"群"}成员的公开角色${provider.membership?.kind==="guild"?"（未核实频道权限）":""}${provider.complete?"":"（名单不完整）"}`,validate};
   }catch{cache=undefined;}
  },
 });
}
