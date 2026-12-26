import {expect,test} from 'bun:test';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProfileStore} from '@lotus-yunzai/account';
import {createHoyoClient} from '@lotus-yunzai/hoyo-client';
import {issueScopedBusinessIdentity} from '../../lib/scoped-business-identity.ts';
import {createGenshinMonthlyQuery} from './monthly-command.ts';
import {genshinCommandOwner} from './scoped-context.ts';

test('opaque personal monthly reads its own scoped profile without a QQ number and rejects forged/revoked identity',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'genshin-scoped-personal-'));
 const principal='a'.repeat(64),owner='qqbot_'+principal;let current=true,calls=0;
 const lifecycle=new AbortController();
 try{
  const profiles=createProfileStore(directory,{scopedOwner:owner,current:()=>current});
  await writeFile(join(directory,owner+'.yaml'),Bun.YAML.stringify({user:{qq:owner},profile:{id:1},account:{
   stuid:'8080',stoken:'fixture',cookie:'account_id=8080;cookie_token=fixture;ltuid=8080;ltoken=fixture',
   game_roles:{gs:[{uid:'500000003',region:'cn_qd01',game_biz:'hk4e_cn'}]},current_uid:{gs:'500000003'}},device:{id:'fixture-device',fp:'fixture-fp'}}));
  const scope=issueScopedBusinessIdentity({protocolActor:"synthetic-actor",authRevision:"fixture-revision",realmKey:'b'.repeat(64),conversationKey:'private-fixture',principal,store:profiles,dataRoot:directory,storageOwnerKey:owner,current:()=>current,signal:lifecycle.signal});
  const client=createHoyoClient(async()=>{calls++;return Response.json({retcode:0,data:{bind_uid:'500000003',bind_region:'cn_qd01',data_month:12,month_data:{current_primogems:12,current_mora:30,group_by:[]}}});},{profiles,exchange:async()=>{throw Error("unexpected credential renewal");}});
  const run=createGenshinMonthlyQuery(scope.store,client,lifecycle.signal,{now:()=>Date.UTC(2027,0,2),render:async()=>{throw Error('text rendering fixture');}});
  const context={message_type:'private',profileOwner:scope};
  expect(genshinCommandOwner(context)).toBe(owner);
  expect(await run({month:12,profileId:1},context)).toContain('12月札记');
  expect(calls).toBe(1);
  expect(genshinCommandOwner({profileOwner:{...scope},user_id:42})).toBeUndefined();
  current=false;
  expect(await run({month:12,profileId:1},context)).toBeUndefined();
  expect(calls).toBe(1);
 }finally{lifecycle.abort();await rm(directory,{recursive:true,force:true});}
});

test('opaque payment authorization persists privately, isolates conversations and aborts before commit',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'genshin-scoped-payment-'));
 const principal='c'.repeat(64),owner='qqbot_'+principal;let current=true,calls=0,revoke=false;
 const lifecycle=new AbortController();
 try{
  const profiles=createProfileStore(directory,{scopedOwner:owner,current:()=>current});
  await writeFile(join(directory,owner+'.yaml'),Bun.YAML.stringify({user:{qq:owner},profile:{id:1},account:{stuid:'8080',stoken:'fixture',cookie:'account_id=8080;cookie_token=fixture;ltuid=8080;ltoken=fixture',game_roles:{gs:[{uid:'500000003',region:'cn_qd01',game_biz:'hk4e_cn'}]},current_uid:{gs:'500000003'}}}));
  const makeScope=(conversationKey:string)=>issueScopedBusinessIdentity({protocolActor:"synthetic-actor",authRevision:"fixture-revision",realmKey:'d'.repeat(64),conversationKey,principal,store:profiles,dataRoot:directory,storageOwnerKey:owner,current:()=>current,signal:lifecycle.signal});
  const scope=makeScope('private-one'),other=makeScope('private-two');
  const {createGenshinPayLogCommand}=await import('./pay-log-command.ts');
  const {lockFile}=await import('../../lib/file-lock.ts');
  const run=createGenshinPayLogCommand(scope.store,lifecycle.signal,{activeDirectory:join(directory,'ledger'),scopedOwner:scope,lockFile,fetchPurchases:async(_auth,uid,verify)=>{calls++;if(revoke)current=false;await verify();return {uid,crystal:1,monthData:[{month:'12月',payNum:[0,1,0,0,0,0,0,0]}]};},render:async()=>{throw Error('text fixture');}});
  const context={message_type:'private',profileOwner:scope};
  const authorization={kind:'authorize',profileId:1,authorization:'fixture',authorizationBiz:'hk4e_cn'} as const;
  expect(await run(authorization,context)).toContain('12月');
  expect(await run({kind:'read',profileId:1},context)).toContain('12月');
  expect(await run({kind:'update',profileId:1},{...context,profileOwner:other})).toContain('授权');
  expect(calls).toBe(1);
  revoke=true;
  expect(await run({kind:'update',profileId:1},context)).toBeUndefined();
  const {readFile}=await import('node:fs/promises');
  const saved=JSON.parse(await readFile(join(directory,'ledger',owner,'500000003.json'),'utf8'));
  expect(saved['500000003'].crystal).toBe(1);
 }finally{lifecycle.abort();await rm(directory,{recursive:true,force:true});}
});
