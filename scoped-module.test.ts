import {expect,test} from "bun:test";
import {mkdtemp,mkdir,rm,writeFile,readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createProfileStore} from "@lotus-yunzai/account";
import {issueScopedBusinessIdentity} from "../../lib/scoped-business-identity.ts";
import {protocolConversationKey} from "../../lib/adapters/optional-protocol.ts";
import {lockFile} from "../../lib/file-lock.ts";
import {createModule} from "./index.ts";

test("scoped module dispatch imports and exports only its own local gacha, isolates conversations and revokes",async()=>{
 const root=await mkdtemp(join(tmpdir(),"genshin-scoped-module-"));
 const owner="qqbot_"+"d".repeat(64),life=new AbortController();let current=true,calls=0;
 const protocol={scope:{adapter:"qqbot",instance:"fixture",account:"bot"},conversation:{kind:"private" as const,id:"room"},actor:"person",messageId:"incoming",parts:[]};
 try{
  const profiles=createProfileStore(join(root,"profiles"),{scopedOwner:owner,current:()=>current});
  await mkdir(join(root,"profiles"));
  await writeFile(join(root,"profiles",owner+".yaml"),Bun.YAML.stringify({user:{qq:owner},profile:{id:1},account:{stuid:"8001",stoken:"fixture",cookie:"account_id=8001;cookie_token=fixture;ltuid=8001;ltoken=fixture",game_roles:{gs:[{uid:"100000003",region:"cn_gf01",game_biz:"hk4e_cn"}]},current_uid:{gs:"100000003"}},device:{id:"fixture-device",fp:"fixture-fp"}}));
  const cap=issueScopedBusinessIdentity({protocolActor:protocol.actor,authRevision:"fixture-r1",realmKey:"a".repeat(64),principal:"d".repeat(64),conversationKey:protocolConversationKey(protocol),storageOwnerKey:owner,dataRoot:join(root,"private"),store:profiles,current:()=>current,signal:life.signal});
  const module=createModule({signal:life.signal,lockFile,profileScope:cap,hoyoTransport:async()=>{calls++;throw Error("unexpected network");}});
  const context={profileOwner:cap,protocolMessage:protocol,message_type:"private",normalizedMessage:"#导入记录",canReadAttachments:true,reply(){return true;}};
  expect(await module.fallbackFeatures(context)).not.toEqual([]);
  expect(await module.fallback("",context)).toContain("发送 JSON 文件");
  const bytes=Buffer.from(JSON.stringify({info:{uid:"100000003",uigf_version:"v2.3"},list:[{id:"1720000000000000001",gacha_type:"301",name:"砂糖",rank_type:"4",item_type:"角色",time:"2023-11-22 12:22:00"}]}));
  expect(await module.fallback("",{...context,normalizedMessage:"",attachment:{name:"pulls.json",async read(){return bytes;}}})).toContain("新增 1 条");
  let exported:Uint8Array|undefined;
  expect(await module.fallback("",{...context,normalizedMessage:"#导出记录",uploadFile:async(file)=>{exported=file.bytes;return "confirmed" as const;}})).toContain("已导出");
  expect(JSON.parse(Buffer.from(exported!).toString()).hk4e[0].list).toHaveLength(1);
  expect((await readdir(join(root,"private","genshin","gacha")))).toContain(owner);
  expect(await module.fallback("",{...context,profileOwner:{...cap}})).toEqual([]);
  expect(await module.fallbackFeatures({...context,profileOwner:undefined,user_id:42})).toEqual([]);
  expect(await module.fallback("",{...context,protocolMessage:{...protocol,actor:"other"}})).toEqual([]);
  expect(calls).toBe(0);
  current=false;
  expect(await module.fallbackFeatures(context)).toEqual([]);
  await module.dispose();
 }finally{life.abort();await rm(root,{recursive:true,force:true});}
});
