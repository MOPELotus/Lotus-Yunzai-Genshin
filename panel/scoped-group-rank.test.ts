import {expect,test} from "bun:test";
import {issueScopedBusinessIdentity} from "../../../lib/scoped-business-identity.ts";
import {protocolConversationKey,type ProtocolIncomingMessage} from "../../../lib/adapters/optional-protocol.ts";
import type {QqBotGroupProfile,QqBotGroupProfileProvider} from "../../../lib/adapters/qqbot-group-profiles.ts";
import type {ProfileRequestContext} from "@lotus-yunzai/account";
import {GameRecordRequestError,HoyoRequestError} from "@lotus-yunzai/hoyo-client";
import {createGroupPanelRank} from "./group-rank.ts";
import {createScopedGenshinOfficialReader} from "./scoped-group-official.ts";
import {matchGroupPanelRank,type RankAvatar} from "./group-rank-model.ts";
import type {PanelSnapshot} from "./model.ts";
import type {PanelTheme} from "./theme.ts";
const owner="qqbot_"+"a".repeat(64),peer="qqbot_"+"b".repeat(64);
function fixture(){
 const message:ProtocolIncomingMessage={scope:{adapter:"qqbot",instance:"fixture",account:"app"},conversation:{kind:"group",id:"room"},actor:"caller",messageId:"message",parts:[]};
 let current=true,visible=true,enabled=true,listed=true,renderChange:(()=>void)|undefined,privateReads=0,officialReads=0,showcaseReads=0,rendered=0,mode:"ok"|"private"|"network"="ok";
 let clock=Date.now();
 const touched:string[]=[],calls:string[]=[],signal=new AbortController().signal;
 const source={qq:owner,profileId:1,revision:"caller-r1",game:"gs",account:{stuid:"900000001",ltuid:"900000001",cookie:"ltuid=900000001;ltoken=caller-only"},device:{id:"fixture",fp:"fixture"},role:{uid:"100000001",region:"cn_gf01",gameBiz:"hk4e_cn",nickname:"caller",chosen:true}} as ProfileRequestContext;
 const store={async requestSelectedContext(qq:string){touched.push(qq);if(qq!==owner)throw Error("peer store forbidden");return source;}};
 const scope=issueScopedBusinessIdentity({realmKey:"a".repeat(64),principal:"a".repeat(64),protocolActor:message.actor,conversationKey:protocolConversationKey(message),authRevision:"fixture",storageOwnerKey:owner,dataRoot:"/var/tmp/genshin-group-fixture",store:store as never,current:()=>current,signal,permissions:["game-settings"]});
 const binding:QqBotGroupProfile={owner:peer,principal:"b".repeat(64),profileId:1,roleOwned:false,revision:"peer-role-r1",observedAt:1,role:{uid:"100000002",region:"cn_gf01",gameBiz:"hk4e_cn"},current:()=>current&&listed,async verify(){if(!current||!listed)throw Error("peer-withdrawn");}};
 const provider:QqBotGroupProfileProvider={conversationKey:scope.conversationKey,stateKey:"c".repeat(64),membership:{kind:"group",id:"room"},complete:true,current:()=>current,verify:async()=>{if(!current)throw Error("revoked");},async list(){return listed?[binding]:[];},isVisible:async()=>visible,setVisibility:async(_game,value)=>{visible=value;return true;},groupEnabled:async()=>enabled,setGroupEnabled:async(_game,value)=>{enabled=value;return true;}};
 const avatar={id:10000042,name:"刻晴",elem:"electro",level:90,talent:{a:10,e:10,q:10},artis:{},_source:"enka"};
 const snapshot:PanelSnapshot={uid:binding.role.uid,avatars:{"10000042":avatar}};
 const ranked:RankAvatar={id:avatar.id,name:avatar.name,elem:avatar.elem,talents:[10,10,10],sets:[],artifacts:{score:88,grade:"SS"}};
 const theme:PanelTheme={characters:{},artifacts:new Map(),artifactSets:new Map(),async picture(){return undefined;}};
 const query=createGroupPanelRank("/nonexistent/never-read",{async describe(){privateReads++;throw Error("private peer archive forbidden");}},async()=>{throw Error("no writes");},signal,{profileScope:scope,groupProfiles:provider,
  scopedOptions:{clock:()=>clock,async readPublic(entry){officialReads++;calls.push(entry.role.uid);return mode==="private"?{kind:"not-listed"}:mode==="network"?{kind:"failed",fallback:true}:{kind:"snapshot",snapshot:{...snapshot,uid:entry.role.uid}};},readSelector:async()=>"enka",readShowcase:async()=>{showcaseReads++;return snapshot;},project:async()=>ranked,render:async(_name,_mode,rows)=>{rendered++;expect(rows.every(row=>row.qq===undefined)).toBe(true);renderChange?.();return{png:Buffer.from("rank")};},renderStrongest:async(_snapshot,_avatar)=>{rendered++;renderChange?.();return{png:Buffer.from("leader")};}}});
 const context={profileOwner:scope,protocolMessage:message,message_type:"group",reply() {}};
 return{scope,binding,provider,query,context,theme,source,store,touched,calls,advanceClock:()=>{clock+=6000;},setPrivate:()=>{mode="private";},setNetwork:()=>{mode="network";},setVisible:(value:boolean)=>{visible=value;},setEnabled:(value:boolean)=>{enabled=value;},leave:()=>{listed=false;},revoke:()=>{current=false;},changeOnRender:(fn:()=>void)=>{renderChange=fn;},counts:()=>({privateReads,officialReads,showcaseReads,rendered})};
}
const intent=()=>matchGroupPanelRank("#最高分刻晴")!;
test("QQBot group rank uses only public role roster and no peer archives, supports rank aggregate and strongest",async()=>{
 const f=fixture();
 expect(await f.query.query(intent(),f.context,async()=>f.theme)).toEqual([expect.any(String),{type:"image",file:Buffer.from("leader")}]);
 expect(await f.query.query(matchGroupPanelRank("#刻晴评分排名")!,f.context,async()=>f.theme)).toEqual({type:"image",file:Buffer.from("rank")});
 expect(await f.query.query(matchGroupPanelRank("#群最高分排行")!,f.context,async()=>f.theme)).toEqual({type:"image",file:Buffer.from("rank")});
 expect(f.counts()).toEqual({privateReads:0,officialReads:3,showcaseReads:0,rendered:3});expect(f.calls).toEqual(["100000002","100000002","100000002"]);
});
test("QQBot group rank does not fall through privacy denial but permits distinct anonymous fallback only after transient failure",async()=>{
 const f=fixture();f.setPrivate();expect(await f.query.query(intent(),f.context,async()=>f.theme)).toContain("暂无可评分");expect(f.counts().showcaseReads).toBe(0);
 f.setNetwork();expect(await f.query.query(intent(),f.context,async()=>f.theme)).toBeArray();expect(f.counts().showcaseReads).toBe(1);
});
test("QQBot group visibility, switches, withdrawal and forged numeric privilege fail closed",async()=>{
 const f=fixture();f.setVisible(false);expect(await f.query.query(intent(),f.context,async()=>f.theme)).toContain("暂无可参与");expect(f.counts().officialReads).toBe(0);
 f.setVisible(true);f.setEnabled(false);expect(await f.query.query(intent(),f.context,async()=>f.theme)).toContain("已关闭");
 expect(await f.query.settings("#原神开启群面板排名",f.context)).toContain("已开启");
 expect(await f.query.settings("#原神隐藏面板排名",f.context)).toContain("隐藏");f.setVisible(true);
 f.changeOnRender(f.leave);expect(await f.query.query(intent(),f.context,async()=>f.theme)).toBeString();
 expect(await f.query.query(intent(),{...f.context,profileOwner:{} as never,user_id:42},async()=>f.theme)).toBeUndefined();
 f.revoke();expect(await f.query.query(intent(),f.context,async()=>f.theme)).toBeUndefined();
});
test("public official group reader authenticates caller only and returns ephemeral target snapshot",async()=>{
 const f=fixture();const reader=createScopedGenshinOfficialReader(f.scope,{async fetchPublicGenshinPanel(source,target,options){expect(source.qq).toBe(owner);expect(source.account.cookie).toContain("caller-only");expect(source.role.uid).toBe("100000001");expect(target.uid).toBe("100000002");await options.verifyTarget?.();return{revision:source.revision,avatars:[]};}});
 expect(await reader(f.binding,f.theme,new AbortController().signal)).toMatchObject({kind:"snapshot",snapshot:{uid:"100000002"}});expect(f.touched.every(qq=>qq===owner)).toBe(true);
});


test("QQBot panel list rank markers use public roster values and revalidate short-lived cache",async()=>{
 const f=fixture();
 const own={...f.binding,owner,principal:"a".repeat(64),role:f.source.role};
 f.provider.list=async()=>[own,f.binding];
 const first=await f.query.listMarkers(f.context,1,f.source.role,[10000042]);
 expect(first?.participating).toBe(true);expect([...first!.markers]).toEqual([[10000042,{rank:2,mode:"artifacts"}]]);
 expect(f.counts().officialReads).toBe(2);expect(f.counts().privateReads).toBe(0);expect(f.counts().rendered).toBe(0);
 const second=await f.query.listMarkers(f.context,1,f.source.role,[10000042]);
 expect([...second!.markers]).toEqual([...first!.markers]);expect(f.counts().officialReads).toBe(2);
 f.advanceClock();expect(await first!.validate()).toBe(false);
 expect((await f.query.listMarkers(f.context,1,f.source.role,[10000042]))?.markers.size).toBe(1);expect(f.counts().officialReads).toBe(4);
 f.provider.isVisible=async(_game,key)=>key===owner;
 expect(await first!.validate()).toBe(false);
 const hidden=await f.query.listMarkers(f.context,1,f.source.role,[10000042]);
 expect([...hidden!.markers]).toEqual([[10000042,{rank:1,mode:"artifacts"}]]);
 f.revoke();expect(await hidden!.validate()).toBe(false);
});


test("caller self role uses an independent public showcase rather than self-private official panel",async()=>{
 const f=fixture();let reads=0;
 const reader=createScopedGenshinOfficialReader(f.scope,{async fetchPublicGenshinPanel(){reads++;throw Error("must not request own private official panel");}});
 const result=await reader({...f.binding,owner,principal:"a".repeat(64),role:f.source.role},f.theme,new AbortController().signal);
 expect(result).toEqual({kind:"failed",fallback:true});expect(reads).toBe(0);
});


test("group result is discarded if the protocol actor changes while rendering",async()=>{
 const f=fixture();f.changeOnRender(()=>{f.context.protocolMessage={...f.context.protocolMessage,actor:"different-actor"};});
 expect(await f.query.query(intent(),f.context,async()=>f.theme)).toBeUndefined();
});
