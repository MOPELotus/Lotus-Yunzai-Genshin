import {expect,test} from 'bun:test';
import {mkdtemp,rm,readFile,readdir,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {lockFile} from '../../lib/file-lock.ts';
import {normalizeGenshinMonthly} from '@lotus-yunzai/hoyo-client';
import {createGenshinMonthlyArchive} from './monthly-archive.ts';
import {createAchievementProgressStore,parseAchievementExport} from './achievement-progress.ts';

test('opaque monthly and achievement archives persist only the scoped owner and reject revoke before commit',async()=>{
 const root=await mkdtemp(join(tmpdir(),'gs-scoped-archives-'));const owner='qqbot_'+'a'.repeat(64);let current=true;
 const signal=new AbortController().signal,scope={owner,current:()=>current,signal},identity={qq:owner,accountId:'8080',uid:'500000003',region:'cn_qd01'};
 try{
  const monthly=createGenshinMonthlyArchive(join(root,'monthly'),join(root,'unused-legacy'),lockFile,scope);
  const snapshot=normalizeGenshinMonthly({bind_uid:identity.uid,bind_region:identity.region,data_month:12,month_data:{current_primogems:10,current_mora:3,group_by:[]}},12,identity.uid,identity.region)!;
  const row={year:2026,finalized:true,fetchedAt:1,snapshot};
  expect(await monthly.record(identity,row,async()=>{})).toBe(true);
  expect((await monthly.read(identity))[0]?.snapshot.primogems).toBe(10);
  const path=join(root,'monthly',owner,identity.uid+'.json'),before=await readFile(path,'utf8');
  await expect(monthly.record(identity,{...row,fetchedAt:2,snapshot:{...snapshot,primogems:20}},async()=>{current=false;})).rejects.toMatchObject({name:'AbortError'});
  expect(await readFile(path,'utf8')).toBe(before);current=true;
  const achievements=createAchievementProgressStore(join(root,'achievements'),[],lockFile,scope);
  const categories:Parameters<typeof achievements.merge>[2]=[{game:'gi',id:'fixture',name:'fixture',version:'test',sourceUrl:'https://example.invalid',entries:[{id:'1',name:'A',description:'test',priority:1}]}];
  const input=parseAchievementExport({info:{export_app:'cocogoat'},list:[{id:1,status:3,timestamp:1700000000}]},identity.uid);
  expect((await achievements.merge(identity,input,categories,async()=>{})).added).toBe(1);
  expect((await achievements.read(owner,identity.uid))['1']?.id).toBe(1);
  await expect(achievements.read('qqbot_'+'b'.repeat(64),identity.uid)).rejects.toThrow();
 }finally{current=false;await rm(root,{recursive:true,force:true});}
});
