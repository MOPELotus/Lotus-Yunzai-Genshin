import { createHash, randomUUID } from "node:crypto";
import { isAbsolute, join } from "node:path";
import { createRoleJsonArchive, type AcquireRoleArchiveLock } from "@lotus-yunzai/storage";
import type { ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile, QqBotGroupProfileProvider } from "../../../lib/adapters/qqbot-group-profiles.ts";
import type { StygianConsentGrant, StygianConsentSite } from "./stygian-consent.ts";
import type { StygianRankPeriod } from "./stygian-rank-period.ts";
import { object } from "./model.ts";
export type ScopedStygianGrant = StygianConsentGrant & {
    readonly generation: string;
};
export type PublicStygianGrant = Pick<ScopedStygianGrant, "site" | "confirmedAt" | "generation">;
type Period = Pick<StygianRankPeriod, "index" | "version" | "start" | "end">;
export interface ScopedStygianScore {
    readonly period: Period;
    readonly difficulty: number;
    readonly seconds: number;
    readonly grants: readonly PublicStygianGrant[];
}
export interface ScopedStygianProjection {
    readonly version: 1;
    readonly owner: string;
    readonly epoch: string;
    readonly role: {
        readonly profileId: number;
        readonly uid: string;
        readonly region: string;
        readonly gameBiz: string;
        readonly binding: string;
    };
    readonly grants: readonly PublicStygianGrant[];
    readonly score?: ScopedStygianScore;
}
const site = (v: unknown): v is StygianConsentSite => v === "ark" || v === "akasha";
const integer = (v: unknown, min = 1, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
export const scopedStygianBinding = (row: QqBotGroupProfile) => hash([row.owner, row.profileId, row.role.uid, row.role.region, row.role.gameBiz]);
export const sameScopedStygianGrant = (a: PublicStygianGrant, b: PublicStygianGrant) => a.site === b.site && a.confirmedAt === b.confirmedAt && a.generation === b.generation;
function publicGrant(raw: unknown): PublicStygianGrant | undefined {
    const value = object(raw);
    if (!value || !site(value.site) || !integer(value.confirmedAt) || typeof value.generation !== "string" || !/^[-a-f0-9]{36}$/u.test(value.generation))
        return;
    return { site: value.site, confirmedAt: value.confirmedAt, generation: value.generation };
}
function grants(raw: unknown): PublicStygianGrant[] | undefined {
    if (!Array.isArray(raw) || raw.length > 2)
        return;
    const result = raw.map(publicGrant);
    if (result.some(v => !v) || new Set(result.map(v => v!.site)).size !== result.length)
        return;
    return result as PublicStygianGrant[];
}
function readPrivate(raw: unknown): ScopedStygianGrant[] {
    if (raw === null)
        return [];
    const value = object(raw);
    if (value?.version !== 1 || !Array.isArray(value.grants) || !grants(value.grants))
        throw Error("scoped-stygian-private-corrupt");
    return value.grants.map(raw => { const item = object(raw), grant = publicGrant(raw); if (!item || !grant || !integer(item.profileId, 1, 255) || typeof item.uid !== "string" || !/^\d{9,10}$/u.test(item.uid) || typeof item.accountId !== "string" || !/^\d{1,20}$/u.test(item.accountId) || typeof item.region !== "string" || !/^\w{2,20}$/u.test(item.region) || (item.gameBiz !== "hk4e_cn" && item.gameBiz !== "hk4e_global"))
        throw Error("scoped-stygian-private-corrupt"); return { ...grant, profileId: item.profileId, uid: item.uid, accountId: item.accountId, region: item.region, gameBiz: item.gameBiz }; });
}
function scoreOf(raw: unknown): ScopedStygianScore | undefined {
    const value = object(raw), period = object(value?.period), authorized = grants(value?.grants);
    if (!value || !period || !authorized?.length || !integer(value.difficulty, 1, 6) || !integer(value.seconds, 0, 2047) || !integer(period.index) || typeof period.version !== "string" || !/^\d{1,2}\.\d$/u.test(period.version) || typeof period.start !== "string" || typeof period.end !== "string" || ![period.start, period.end].every(v => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/u.test(v)))
        return;
    return { difficulty: value.difficulty, seconds: value.seconds, period: { index: period.index, version: period.version, start: period.start, end: period.end }, grants: authorized };
}
function publicRole(raw: unknown): ScopedStygianProjection["role"] | undefined {
    const value = object(raw);
    if (!value || !integer(value.profileId, 1, 255) || typeof value.uid !== "string" || !/^\d{9,10}$/u.test(value.uid) || typeof value.region !== "string" || !/^\w{2,20}$/u.test(value.region) || (value.gameBiz !== "hk4e_cn" && value.gameBiz !== "hk4e_global") || typeof value.binding !== "string" || !/^[a-f0-9]{64}$/u.test(value.binding))
        return;
    return { profileId: value.profileId, uid: value.uid, region: value.region, gameBiz: value.gameBiz, binding: value.binding };
}
function projection(raw: unknown, row: QqBotGroupProfile): ScopedStygianProjection | undefined {
    if (raw === null)
        return;
    const value = object(raw), role = object(value?.role), authorized = grants(value?.grants);
    if (value?.version !== 1 || value.owner !== row.owner || !role || role.profileId !== row.profileId || role.uid !== row.role.uid || role.region !== row.role.region || role.gameBiz !== row.role.gameBiz || role.binding !== scopedStygianBinding(row) || !authorized)
        return;
    const score = scoreOf(value.score);
    return { version: 1, owner: row.owner, epoch: String(value.epoch), role: { profileId: row.profileId, uid: row.role.uid, region: row.role.region, gameBiz: row.role.gameBiz, binding: scopedStygianBinding(row) }, grants: authorized, ...(score ? { score } : {}) };
}
export function createScopedStygianStore(scope: ScopedBusinessIdentity, provider: QqBotGroupProfileProvider, lock: AcquireRoleArchiveLock, { privateDirectory = join(scope.dataRoot, "genshin", "stygian"), sharedDirectory }: {
    readonly privateDirectory?: string;
    readonly sharedDirectory?: string;
} = {}) {
    if (!isAbsolute(privateDirectory) || sharedDirectory !== undefined && !isAbsolute(sharedDirectory) || !/^qqbot_[a-f0-9]{64}$/u.test(scope.owner) || !/^[a-f0-9]{64}$/u.test(provider.stateKey) || provider.conversationKey !== scope.conversationKey)
        throw new TypeError("scoped-stygian-store-scope");
    const active = () => scope.current() && provider.current();
    const privateRoot = join(privateDirectory, provider.stateKey);
    const privateArchive = createRoleJsonArchive(privateRoot, lock, { subject: "scoped-stygian-consent", lockSuffix: "stygian", rejectNull: true, maxBytes: 8192, scopedOwner: scope });
    const publicRoot = sharedDirectory ? join(sharedDirectory, "genshin", "stygian", provider.stateKey) : undefined;
    const publicArchive = (owner: string) => publicRoot ? createRoleJsonArchive(publicRoot, lock, { subject: "scoped-stygian-publication", lockSuffix: "stygian", rejectNull: true, maxBytes: 8192, scopedOwner: { owner, current: active, signal: scope.signal } }) : undefined;
    const epochArchive = publicArchive(scope.owner) ?? privateArchive;
    const epochValue = (raw:unknown) => { const value=object(raw); if(value?.version!==1||typeof value.epoch!=="string"||!/^[-a-f0-9]{36}$/u.test(value.epoch))throw Error("scoped-stygian-epoch-corrupt"); return value.epoch; };
    const readEpoch = async () => {const raw=await epochArchive.read(scope.owner,"2");return raw===null?undefined:epochValue(raw);};
    const initializeEpoch = async () => epochArchive.update({qq:scope.owner,uid:"2"},()=>scope.verify(),raw=>{
        if(raw!==null)return{result:epochValue(raw)};const epoch=randomUUID();return{document:{version:1,epoch},result:epoch};
    });
    let leased = false;
    const operation = async <T>(expected:string|undefined,verify:()=>Promise<void>,task:()=>Promise<T>) => {
        await initializeEpoch();await verify();
        const lease=await lock(join(publicRoot??privateRoot,scope.owner,".owner-operation.sqlite"),"scoped-stygian-owner-operation");
        try{await verify();if(expected!==undefined&&await readEpoch()!==expected)throw Error("scoped-stygian-operation-revoked");leased=true;return await task();}
        finally{leased=false;lease.close();}
    };
    const assertLease = () => {if(!leased)throw Error("scoped-stygian-owner-operation-required");};
    const readOwn = async () => {await scope.verify();return readPrivate(await privateArchive.read(scope.owner,"1"));};
    const writeOwn = async (values:readonly ScopedStygianGrant[],verify:()=>Promise<void>) => {assertLease();await privateArchive.update({qq:scope.owner,uid:"1"},verify,()=>({document:{version:1,grants:values},result:undefined}));};
    return {
        available: publicRoot !== undefined,
        epoch: initializeEpoch,
        operation,
        readOwn,
        writeOwn,
        async readOwnPublished(){
            if(!publicRoot)return;await scope.verify();const raw=object(await publicArchive(scope.owner)!.read(scope.owner,"1")),role=publicRole(raw?.role),authorized=grants(raw?.grants);
            if(raw?.version!==1||raw.owner!==scope.owner||!role||!authorized||raw.epoch!==await readEpoch())return;
            const score=scoreOf(raw.score);return{version:1 as const,owner:scope.owner,epoch:String(raw.epoch),role,grants:authorized,...(score?{score}:{})};
        },
        async readPublic(row:QqBotGroupProfile){
            if(!publicRoot||row.roleOwned!==true)return;await scope.verify();await provider.verify();await row.verify();if(!await provider.isVisible("gs",row.owner))return;
            const raw=await publicArchive(row.owner)!.read(row.owner,"1"),metadata=await publicArchive(row.owner)!.read(row.owner,"2");
            const value=projection(raw,row);if(!value||metadata===null||value.epoch!==epochValue(metadata))return;
            await row.verify();await provider.verify();await scope.verify();return value;
        },
        async publish(row:QqBotGroupProfile,values:readonly PublicStygianGrant[],verify:()=>Promise<void>,score?:ScopedStygianScore){
            assertLease();if(!publicRoot)return false;if(row.owner!==scope.owner||row.roleOwned!==true)throw Error("scoped-stygian-cross-owner-write");
            const epoch=await readEpoch();if(!epoch)throw Error("scoped-stygian-epoch-missing");
            const document:ScopedStygianProjection={version:1,owner:scope.owner,epoch,role:{profileId:row.profileId,uid:row.role.uid,region:row.role.region,gameBiz:row.role.gameBiz,binding:scopedStygianBinding(row)},grants:values.map(({site,confirmedAt,generation})=>({site,confirmedAt,generation})),...(score?{score}:{})};
            await publicArchive(scope.owner)!.update({qq:scope.owner,uid:"1"},async()=>{await verify();await provider.verify();await row.verify();if(!await provider.isVisible("gs",scope.owner)||await readEpoch()!==epoch)throw Error("scoped-stygian-publication-revoked");},raw=>{
                const current=projection(raw,row),previous=current?.epoch===epoch?current.score:undefined;
                const samePeriod=previous&&score&&previous.period.index===score.period.index&&previous.period.version===score.period.version&&previous.period.start===score.period.start&&previous.period.end===score.period.end;
                const stillAuthorized=previous&&score&&previous.grants.some(grant=>score.grants.some(current=>sameScopedStygianGrant(grant,current)));
                const better=samePeriod&&stillAuthorized&&(previous.difficulty>score.difficulty||previous.difficulty===score.difficulty&&previous.seconds<score.seconds);
                return{document:better?{...document,score:{...score,difficulty:previous.difficulty,seconds:previous.seconds}}:document,result:undefined};
            });return true;
        },
        async withdraw(sites:readonly StygianConsentSite[],verify:()=>Promise<void>){
            return operation(undefined,verify,async()=>{
                const previousEpoch=await readEpoch(),epoch=randomUUID();
                await epochArchive.update({qq:scope.owner,uid:"2"},verify,()=>({document:{version:1,epoch},result:undefined}));
                if(publicRoot)await publicArchive(scope.owner)!.update({qq:scope.owner,uid:"1"},verify,raw=>{
                    const value=object(raw),role=publicRole(value?.role),old=value?.epoch===previousEpoch?grants(value?.grants):undefined;
                    const kept=(old??[]).filter(grant=>!sites.includes(grant.site)),score=old?scoreOf(value?.score):undefined;
                    const remainingScore=score&&{...score,grants:score.grants.filter(grant=>!sites.includes(grant.site))};
                    return{document:{version:1,owner:scope.owner,epoch,...(role?{role}:{}),grants:kept,...(remainingScore?.grants.length?{score:remainingScore}:{})},result:undefined};
                });
                const before=await readOwn();await writeOwn(before.filter(grant=>!sites.includes(grant.site)),verify);return before.filter(grant=>sites.includes(grant.site)).length;
            });
        },
    };
}
