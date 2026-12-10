import { MAX_PROFILE_ID, ProfileError, type ProfileRequestContext, type GameRole } from "@lotus-yunzai/account";
import { GameRecordRequestError, HoyoRequestError } from "@lotus-yunzai/hoyo-client";
import type { ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile } from "../../../lib/adapters/qqbot-group-profiles.ts";
import { officialPanel } from "./model.ts";
import type { PanelTheme } from "./theme.ts";
import type { ScopedGenshinPublicResult } from "./scoped-group-rank.ts";

export interface ScopedGenshinPublicClient {
 fetchPublicGenshinPanel(source:ProfileRequestContext,target:Pick<GameRole,"uid"|"region"|"gameBiz">,options:{signal?:AbortSignal;verifyTarget?:()=>Promise<void>}):Promise<{readonly revision:string;readonly refreshedCookie?:boolean;readonly avatars:readonly Record<string,unknown>[]} >;
}
export function classifyScopedGenshinPublicFailure(error:unknown):Exclude<ScopedGenshinPublicResult,{kind:"snapshot"}>{
 if(error instanceof GameRecordRequestError && [10101,10102].includes(error.retcode ?? 0))return{kind:"not-listed"};
 if(error instanceof GameRecordRequestError)return{kind:"failed",fallback:false};
 return{kind:"failed",fallback:error instanceof HoyoRequestError&&(error.code==="transport"||error.code==="http"&&(error.status??0)>=500)};
}
/** Requests use the caller account exclusively; provider entries contain public roles and no credentials. */
export function createScopedGenshinOfficialReader(scope:ScopedBusinessIdentity,client:ScopedGenshinPublicClient,
 {resolveCallerProfile=async()=>1}:{resolveCallerProfile?:()=>Promise<number>}={}){
 return async(entry:QqBotGroupProfile,theme:PanelTheme,signal:AbortSignal):Promise<ScopedGenshinPublicResult>=>{
  const authority=async()=>{signal.throwIfAborted();await scope.verify();await entry.verify();signal.throwIfAborted();};
  await authority();const profileId=await resolveCallerProfile();await authority();
  if(!Number.isInteger(profileId)||profileId<1||profileId>MAX_PROFILE_ID)throw new TypeError("scoped-group-caller-profile");
  let caller:ProfileRequestContext;
  try{caller=await scope.store.requestSelectedContext(scope.owner,profileId,"gs");}catch(error){await authority();return{kind:"failed",fallback:error instanceof ProfileError&&["missing","login-required","role-missing"].includes(error.code)};}
  await authority();
  if(caller.game!=="gs"||!["hk4e_cn","hk4e_global"].includes(caller.role.gameBiz)||!["hk4e_cn","hk4e_global"].includes(entry.role.gameBiz))return{kind:"failed",fallback:false};
  if(caller.role.gameBiz!==entry.role.gameBiz)return{kind:"failed",fallback:true};
  // A self-authenticated endpoint may expose private inventory; use an independent public showcase for the caller role.
  if(caller.role.uid===entry.role.uid && caller.role.region===entry.role.region)return{kind:"failed",fallback:true};
  let revision=caller.revision;
  const identity=(source:ProfileRequestContext)=>JSON.stringify([source.qq,source.profileId,source.account.stuid,source.account.ltuid,source.account.mid,source.international?.accountId,source.international?.realm,source.role.uid,source.role.region,source.role.gameBiz]);
  const before=identity(caller);
  const verify=async()=>{await authority();if(await resolveCallerProfile()!==profileId)throw new HoyoRequestError("profile-changed","group-caller-default-changed");const latest=await scope.store.requestSelectedContext(scope.owner,profileId,"gs");if(identity(latest)!==before||latest.revision!==revision)throw new HoyoRequestError("profile-changed","group-caller-changed");await authority();};
  await verify();
  try{
   const result=await client.fetchPublicGenshinPanel(caller,entry.role,{signal,verifyTarget:authority});
   if(result.revision!==caller.revision&&!result.refreshedCookie)throw new HoyoRequestError("profile-changed","group-caller-revision-changed");revision=result.revision;await verify();
   const snapshot=officialPanel(entry.role.uid,result.avatars,theme,Date.now());await verify();return{kind:"snapshot",snapshot};
  }catch(error){await verify();return classifyScopedGenshinPublicFailure(error);}
 };
}
