import { expect, test } from "bun:test";
import { mkdtemp,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import { HoyoRequestError } from "@lotus-yunzai/hoyo-client";
import { issueScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import { protocolConversationKey, type ProtocolIncomingMessage } from "../../../lib/adapters/optional-protocol.ts";
import type { QqBotGroupProfileProvider,QqBotGroupProfile } from "../../../lib/adapters/qqbot-group-profiles.ts";
import { lockFile } from "../../../lib/file-lock.ts";
import { createGenshinTarotCards,matchGenshinTarotCards } from "./tarot-cards.ts";
import type { TarotCardPage } from "./tarot-cards-card.ts";
const uid="100000001",peerUid="100000002",owner="qqbot_"+"a".repeat(64),peerOwner="qqbot_"+"b".repeat(64);
const ownAlbum={curr_num:1,total_num:2,list:[{name:"恋人",unlock_num:3,is_unlock:true},{name:"正义",unlock_num:0,is_unlock:false}]};
const peerAlbum={curr_num:1,total_num:2,list:[{name:"恋人",unlock_num:0,is_unlock:false},{name:"正义",unlock_num:4,is_unlock:true}]};
async function fixture(run:(f:Awaited<ReturnType<typeof setup>>)=>Promise<void>){const f=await setup();try{await run(f);}finally{f.scope.abort();await rm(f.root,{recursive:true,force:true});}}
async function setup(){
 const root=await mkdtemp(join(tmpdir(),"genshin-scoped-tarot-"));
 const message:ProtocolIncomingMessage={scope:{adapter:"qqbot",instance:"fixture",account:"app"},actor:"caller",messageId:"message",conversation:{kind:"group",id:"room"},parts:[]};
 await writeFile(join(root,owner+".yaml"),Bun.YAML.stringify({user:{qq:owner},profile:{id:1},account:{stuid:"900000001",ltuid:"900000001",stoken:"fixture",ltoken:"fixture",cookie:"account_id=900000001;cookie_token=caller-only;ltuid=900000001;ltoken=fixture",game_roles:{gs:[{uid,region:"cn_gf01",game_biz:"hk4e_cn"}]},current_uid:{gs:uid}}}));
 let alive=true,enabled=true,visible=true,privateRead=0,publicRead=0;
 const raw=createProfileStore(root,{scopedOwner:owner,current:()=>alive});
 const scope=issueScopedBusinessIdentity({realmKey:"c".repeat(64),principal:"a".repeat(64),protocolActor:message.actor,authRevision:"fixture",conversationKey:protocolConversationKey(message),dataRoot:root,storageOwnerKey:owner,store:raw,current:()=>alive,signal:new AbortController().signal});
 const touched:string[]=[];
 const profiles={...scope.store,async requestContext(...args:Parameters<typeof raw.requestContext>){touched.push(args[0]);expect(args[0]).toBe(owner);return scope.store.requestContext(...args);},async savedRole(...args:Parameters<typeof raw.savedRole>){touched.push(args[0]);expect(args[0]).toBe(owner);return scope.store.savedRole(...args);},async listCheckinProfiles(){throw Error("must not inspect peer stores");}};
 const row:QqBotGroupProfile={owner:peerOwner,principal:"b".repeat(64),profileId:1,roleOwned:false,revision:"peer-revision",observedAt:Date.now(),role:{uid:peerUid,region:"cn_gf01",gameBiz:"hk4e_cn",nickname:"群友"},current:()=>alive,async verify(){if(!alive)throw Error("revoked");}};
 const provider:QqBotGroupProfileProvider={conversationKey:scope.conversationKey,stateKey:"d".repeat(64),membership:{kind:"group",id:"room"},complete:true,current:()=>alive,async verify(){if(!alive)throw Error("revoked");},async list(){return [row];},async isVisible(){return visible;},async setVisibility(){return true;},async groupEnabled(){return enabled;},async setGroupEnabled(){return true;}};
 const pages:TarotCardPage[]=[];
 let fault:undefined|(()=>void),renderFault:undefined|(()=>void),denied=false;
 const client={async fetchGenshinTarotCollection(source:any){privateRead++;expect(source.qq).toBe(owner);expect(source.role.uid).toBe(uid);return{revision:source.revision,collection:ownAlbum};},async fetchPublicGenshinTarotCollection(source:any,target:any,options:any){publicRead++;expect(source.qq).toBe(owner);expect(source.role.uid).toBe(uid);expect(source.account.cookie).toContain("caller-only");expect(target.uid).toBe(peerUid);await options.verifyTarget();fault?.();if(denied)throw new HoyoRequestError("api","privacy-denied",200,10102);return{revision:source.revision,collection:peerAlbum};}};
 const command=createGenshinTarotCards(join(root,"no-shared-archive"),profiles as never,client as never,lockFile,new AbortController().signal,{profileScope:scope,groupProfiles:provider,render:async page=>{pages.push(page);renderFault?.();return {png:Buffer.from("fixture")} as never;}});
 const context={profileOwner:scope,protocolMessage:message,message_type:"group" as const,reply() {}};
 return{root,scope,profiles,provider,row,pages,command,context,touched,counts:()=>({privateRead,publicRead}),setDenied:(v:boolean)=>{denied=v;},setVisible:(v:boolean)=>{visible=v;},setEnabled:(v:boolean)=>{enabled=v;},setFault:(v:()=>void)=>{fault=v;},setRenderFault:(v:()=>void)=>{renderFault=v;},revoke:()=>{alive=false;}};
}
test("QQBot monthly card matching uses only caller Cookie and public member roles without peer archives",()=>fixture(async f=>{
 const result=await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,f.context);
 expect(result).toMatchObject({type:"image"});expect(f.counts()).toEqual({privateRead:1,publicRead:1});
 const page=f.pages[0]!;expect("matches"in page).toBe(true);if("matches"in page){expect(page.group).toBe("当前会话");expect(page.matches[0]).toMatchObject({qq:peerOwner,uid:peerUid,takes:[{name:"正义",number:3}],gives:[{name:"恋人",number:2}]});}
 expect(new Set(f.touched)).toEqual(new Set([owner]));
}));
test("QQBot own collection remains available and privacy rejection never falls back to peer credentials/cache",()=>fixture(async f=>{
 expect(await f.command(matchGenshinTarotCards("#月谕圣牌")!,f.context)).toMatchObject({type:"image"});expect(f.counts()).toEqual({privateRead:1,publicRead:0});
 f.setDenied(true);expect(await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,f.context)).toContain("未提供或失败 1");
 expect(f.pages).toHaveLength(1);expect(f.counts()).toEqual({privateRead:2,publicRead:1});expect(new Set(f.touched)).toEqual(new Set([owner]));
}));
test("QQBot group visibility/disable/revoke and cross-actor capabilities fail closed",()=>fixture(async f=>{
 f.setEnabled(false);expect(await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,f.context)).toContain("已关闭");expect(f.counts()).toEqual({privateRead:0,publicRead:0});
 f.setEnabled(true);f.setVisible(false);expect(await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,f.context)).toContain("隐藏");expect(f.counts()).toEqual({privateRead:0,publicRead:0});
 f.setVisible(true);
 const other={...f.context,protocolMessage:{...f.context.protocolMessage,actor:"other"},user_id:42};
 expect(await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,other)).toBeUndefined();
 f.setFault(f.revoke);expect(await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,f.context)).toBeUndefined();expect(f.pages).toHaveLength(0);
}));
test("QQBot final render is discarded when group visibility changes while rendering",()=>fixture(async f=>{
 f.setRenderFault(()=>f.setVisible(false));expect(await f.command(matchGenshinTarotCards("#月谕圣牌交换")!,f.context)).toContain("隐藏");
}));
