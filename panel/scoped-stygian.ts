import { randomInt, randomUUID } from "node:crypto";
import { join } from "node:path";
import { ProfileError, gameCommandProfileId } from "@lotus-yunzai/account";
import type { AcquireRoleArchiveLock } from "@lotus-yunzai/storage";
import { matchesScopedBusinessIdentity, type ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile, QqBotGroupProfileProvider } from "../../../lib/adapters/qqbot-group-profiles.ts";
import type { ProtocolDeliveryCommandReply } from "../../../lib/commands.ts";
import type { GroupRankContext } from "./group-rank.ts";
import { genshinScope, genshinScopedSignal } from "../scoped-context.ts";
import { ownedGenshinRole, type GenshinRoleProfiles } from "../owned-role.ts";
import { matchesStygianConsentProfile, type StygianConsentSite } from "./stygian-consent.ts";
import { readStygianRankPeriod, readStygianObservationPeriod } from "./stygian-rank-period.ts";
import { queryStygianRank, type StygianRankResult, type StygianRankSite } from "./stygian-rank.ts";
import type { readPersonalStygianSolo } from "./personal-hard-challenge-model.ts";
import type { StygianRankCard } from "./stygian-rank-card.ts";
import { readStygianRankSites } from "../../../lib/group-panel-rank-settings.ts";
import { createScopedStygianStore, sameScopedStygianGrant, type PublicStygianGrant, type ScopedStygianGrant } from "./scoped-stygian-store.ts";
const sites = ["ark", "akasha"] as const;
const siteList = (text?: string): readonly StygianConsentSite[] | undefined => !text || text === "双站" ? sites : text.toLowerCase() === "ark" ? ["ark"] : text.toLowerCase() === "akasha" ? ["akasha"] : undefined;
export type ScopedStygianConsentCommand = {
    kind: "invalid";
} | {
    kind: "authorize";
    sites: readonly StygianConsentSite[];
    profileId: number;
} | {
    kind: "confirm";
    code: string;
} | {
    kind: "revoke";
    sites: readonly StygianConsentSite[];
};
export function matchScopedStygianConsentCommand(message: string): ScopedStygianConsentCommand | undefined {
    const match = /^#(?:原神)?幽境(?:危战)?群榜(授权|确认|撤回)\s*(.*)$/u.exec(message.trim());
    if (!match)
        return;
    const args = match[2]!.trim().replace(/^(?:当前会话|当前群|本群)\s*/u, "");
    if (match[1] === "确认")
        return /^\d{6}$/u.test(args) ? { kind: "confirm", code: args } : { kind: "invalid" };
    if (match[1] === "撤回") {
        const selected = siteList(args || undefined);
        return selected ? { kind: "revoke", sites: selected } : { kind: "invalid" };
    }
    const value = /^(Ark|Akasha|双站)(?:\s+(?:档案|profile)\s*([1-9]\d{0,2}))?$/iu.exec(args), profileId = gameCommandProfileId("gs", value?.[2]), selected = value && siteList(value[1]);
    return selected && profileId <= 255 ? { kind: "authorize", sites: selected, profileId } : { kind: "invalid" };
}
type Context = GroupRankContext;
type Observation = NonNullable<ReturnType<typeof readPersonalStygianSolo>>;
type VerifyRole = () => ReturnType<typeof ownedGenshinRole>;
const ordered = (a: {
    difficulty: number;
    seconds: number;
}, b: {
    difficulty: number;
    seconds: number;
}) => b.difficulty - a.difficulty || a.seconds - b.seconds;
const publicGrants = (values: readonly ScopedStygianGrant[]): PublicStygianGrant[] => values.map(({ site, confirmedAt, generation }) => ({ site, confirmedAt, generation }));
export function createScopedStygianBusiness({ profileScope: scope, groupProfiles: provider, profiles, lockFile, signal: lifecycle, privateDirectory = join(scope.dataRoot, "genshin", "stygian"), sharedDirectory, now = Date.now, readPeriod = readStygianRankPeriod, readObservationPeriod = readStygianObservationPeriod, readEnabled = async () => readStygianRankSites(), query = queryStygianRank }: {
    readonly profileScope: ScopedBusinessIdentity;
    readonly groupProfiles: QqBotGroupProfileProvider;
    readonly profiles: GenshinRoleProfiles;
    readonly lockFile: AcquireRoleArchiveLock;
    readonly signal: AbortSignal;
    readonly privateDirectory?: string;
    readonly sharedDirectory?: string;
    readonly now?: () => number;
    readonly readPeriod?: typeof readStygianRankPeriod;
    readonly readObservationPeriod?: typeof readStygianObservationPeriod;
    readonly readEnabled?: () => Promise<readonly StygianRankSite[]>;
    readonly query?: typeof queryStygianRank;
}) {
    if (profiles !== scope.store || provider.conversationKey !== scope.conversationKey)
        throw new TypeError("scoped-stygian-authority");
    const store = createScopedStygianStore(scope, provider, lockFile, { privateDirectory, sharedDirectory });
    const contextActive = (context: Context) => context.profileOwner === scope && genshinScope(context) === scope && context.message_type === "group" && !context.isDelegated;
    const verifyContext = async (context: Context, signal: AbortSignal) => { signal.throwIfAborted(); if (!contextActive(context))
        throw new DOMException("scoped-stygian-context", "AbortError"); await scope.verify(); };
    const verifyGroup = async (context: Context, signal: AbortSignal) => { await verifyContext(context, signal); await provider.verify(); signal.throwIfAborted(); };
    const currentOwn = async (profileId: number, context: Context, signal: AbortSignal) => {
        await verifyGroup(context, signal);
        const owned = await ownedGenshinRole(profiles, scope.owner, profileId);
        const catalog = await scope.store.roleCatalog(scope.owner, profileId, {ownedOnly: true});
        if (catalog.revision !== owned.source.revision || !catalog.catalog.gs.some(role => role.uid === owned.source.role.uid && role.region === owned.source.role.region && role.gameBiz === owned.source.role.gameBiz))
            throw new ProfileError("role-missing", "scoped-stygian-role-not-owned");
        await verifyGroup(context, signal);
        return owned;
    };
    async function ownBinding(owned: Awaited<ReturnType<typeof ownedGenshinRole>>, context: Context, signal: AbortSignal) {
        await verifyGroup(context, signal);
        const rows = await provider.list("gs", { signal });
        if (!rows)
            return;
        const row = rows.find(row => row.roleOwned === true && row.owner === scope.owner && row.profileId === owned.source.profileId && row.role.uid === owned.source.role.uid && row.role.region === owned.source.role.region && row.role.gameBiz === owned.source.role.gameBiz);
        if (row && await provider.isVisible("gs", scope.owner)) {
            await row.verify();
            return row;
        }
    }
    let pending: {
        expires: number;
        epoch: string;
        code: string;
        owned: Awaited<ReturnType<typeof ownedGenshinRole>>;
        sites: readonly StygianConsentSite[];
        delivered: boolean;
        claimed: boolean;
    } | undefined;
    let running = false;
    return {
        async consent(command: ScopedStygianConsentCommand, context: Context): Promise<string | ProtocolDeliveryCommandReply | undefined> {
            if (!contextActive(context))
                return;
            const signal = genshinScopedSignal(context, AbortSignal.any([lifecycle, scope.signal]));
            if (signal.aborted)
                return;
            if (command.kind === "invalid")
                return "当前会话请使用 #幽境群榜授权 Ark（或 Akasha、双站），收到确认码后发送 #幽境群榜确认 六位确认码；撤回用 #幽境群榜撤回。无需填写 QQ 群号。";
            try {
                await verifyContext(context, signal);
                if (command.kind === "revoke") {
                    pending = undefined;
                    const count = await store.withdraw(command.sites, () => verifyContext(context, signal));
                    await verifyContext(context, signal);
                    return count ? "已撤回当前会话所选站点的幽境群榜授权，并清除对应公开成绩。" : "当前会话没有对应的有效幽境群榜授权。";
                }
                if (command.kind === "authorize") {
                    pending = undefined;
                    const owned = await currentOwn(command.profileId, context, signal);
                    const binding = await ownBinding(owned, context, signal);
                    if (!binding)
                        return "请先将本会话原神默认档案切换为需要授权的本人角色，并保持群排行可见。";
                    const next = { epoch: await store.epoch(), expires: now() + 120000, code: String(randomInt(100000, 1000000)), owned, sites: command.sites, delivered: false, claimed: false };
                    pending = next;
                    return { type: "protocol-delivery", message: `幽境群榜授权确认：本会话 · 档案 ${command.profileId} · UID ${owned.source.role.uid}\n确认后允许按 UID 向 ${command.sites.map(site => site === "ark" ? "Ark（ark.ivny.cn）" : "Akasha（akasha.cv）").join("、")} 查询公开排名，并将你之后主动查询的本人幽境单人成绩（难度、用时）用于本会话群榜。不会发送 Cookie、登录凭据、队伍或装备。\n两分钟内发送 #幽境群榜确认 ${next.code}；可用 #幽境群榜撤回 随时撤回。`,
                        async onDelivered(receipt) { if (pending === next && now() < next.expires && receipt.id && receipt.conversationKey === scope.conversationKey && matchesScopedBusinessIdentity(scope, { scope: receipt.scope, conversation: receipt.conversation, actor: receipt.actor, messageId: receipt.id, parts: [] })) {
                            await verifyContext(context, signal);
                            next.delivered = true;
                        } } };
                }
                const draft = pending;
                if (!draft || !draft.delivered || draft.claimed || draft.code !== command.code || now() >= draft.expires)
                    return "确认码不存在、未送达或已过期，请重新发起授权。";
                draft.claimed = true;
                const verify = async () => { await verifyGroup(context, signal); if (pending !== draft || now() >= draft.expires)
                    throw new ProfileError("changed", "scoped-stygian-confirm-expired"); const current = await currentOwn(draft.owned.source.profileId, context, signal); if (current.accountId !== draft.owned.accountId || current.source.revision !== draft.owned.source.revision || !matchesStygianConsentProfile({ ...draft.owned.source.role, site: draft.sites[0]!, profileId: draft.owned.source.profileId, accountId: draft.owned.accountId, confirmedAt: now(), gameBiz: draft.owned.source.role.gameBiz as "hk4e_cn" | "hk4e_global" }, current))
                    throw new ProfileError("changed", "scoped-stygian-account-changed"); };
                try {
                    return await store.operation(draft.epoch,verify,async()=>{
                    await verify();
                    const current = await currentOwn(draft.owned.source.profileId, context, signal), binding = await ownBinding(current, context, signal);
                    if (!binding)
                        throw new Error("scoped-stygian-public-binding-changed");
                    const grantId = randomUUID(), confirmedAt = now(), values: ScopedStygianGrant[] = draft.sites.map(site => ({ site, profileId: current.source.profileId, accountId: current.accountId, uid: current.source.role.uid, region: current.source.role.region, gameBiz: current.source.role.gameBiz as "hk4e_cn" | "hk4e_global", confirmedAt, generation: grantId }));
                    const existing = await store.readOwnPublished();
                    const old = (await store.readOwn()).filter(grant => !draft.sites.includes(grant.site) && matchesStygianConsentProfile(grant, current) && (!store.available || existing?.grants.some(prior=>sameScopedStygianGrant(prior,grant))));
                    const merged = old.concat(values);
                    await store.writeOwn(merged, verify);
                    const published = await store.publish(binding, publicGrants(merged), verify);
                    await verify();
                    return published ? "已确认当前会话幽境群榜授权。只有主动查询后得到的本人单人成绩会发布到本会话群榜，可随时撤回。" : "授权已保存在本人私有目录；当前未配置群公开数据目录，尚未发布或启用群榜共享。";
                    });
                }
                finally {
                    if (pending === draft)
                        pending = undefined;
                }
            }
            catch {
                if (contextActive(context) && !signal.aborted)
                    return "幽境群榜授权处理失败，档案、成员或权限可能已变化，请重新操作。";
            }
        },
        async recordPersonalScore(context: Context, observation: Observation, verifyRole: VerifyRole) {
            if (!contextActive(context) || !store.available)
                return;
            const signal = genshinScopedSignal(context, AbortSignal.any([lifecycle, scope.signal]));
            await verifyGroup(context, signal);
            if (!await provider.groupEnabled("gs", "stygian") || !await provider.isVisible("gs", scope.owner))
                return;
            const observed = await verifyRole(), owned = await currentOwn(observed.source.profileId, context, signal);
            if (owned.accountId !== observed.accountId || owned.source.revision !== observed.source.revision || owned.source.role.uid !== observed.source.role.uid) return;
            const all = await store.readOwn(), matching = all.filter(grant => matchesStygianConsentProfile(grant, owned));
            if (!matching.length)
                return;
            const binding = await ownBinding(owned, context, signal);
            if (!binding)
                return;
            const published = await store.readPublic(binding) ?? await store.readOwnPublished();
            if (!published || published.role.profileId !== binding.profileId || published.role.uid !== binding.role.uid || published.role.region !== binding.role.region || published.role.gameBiz !== binding.role.gameBiz)
                return;
            const authorized = matching.filter(grant => published.grants.some(current => sameScopedStygianGrant(current, grant)));
            if (!authorized.length)
                return;
            const period = await readObservationPeriod(observation);
            if (!period)
                return;
            const verify = async () => { await verifyGroup(context, signal); await verifyRole(); const latest = await currentOwn(owned.source.profileId, context, signal), grants = await store.readOwn(), projection = await store.readPublic(binding) ?? await store.readOwnPublished(); if (!projection || projection.role.profileId !== binding.profileId || projection.role.uid !== binding.role.uid || projection.role.region !== binding.role.region || projection.role.gameBiz !== binding.role.gameBiz || authorized.some(grant => !matchesStygianConsentProfile(grant, latest) || !grants.some(current => sameScopedStygianGrant(current, grant)) || !projection.grants.some(current => sameScopedStygianGrant(current, grant))))
                throw new Error("scoped-stygian-consent-revoked"); if (!await provider.groupEnabled("gs", "stygian") || !await provider.isVisible("gs", scope.owner))
                throw new Error("scoped-stygian-hidden"); };
            await verify();
            const previous = published.score;
            const retain = previous && previous.period.index === period.index && previous.period.start === period.start && previous.period.end === period.end && ordered(previous, observation) < 0;
            await store.operation(undefined,verify,()=>store.publish(binding, published.grants, verify, { period: { index: period.index, version: period.version, start: period.start, end: period.end }, difficulty: retain ? previous.difficulty : observation.difficulty, seconds: retain ? previous.seconds : observation.seconds, grants: publicGrants(authorized) }));
        },
        async groupRank(version: string | undefined, context: Context) {
            if (!contextActive(context))
                return;
            const deadline = AbortSignal.timeout(35000), signal = genshinScopedSignal(context, AbortSignal.any([lifecycle, scope.signal, deadline]));
            if (!store.available)
                return { message: "当前未配置群公开数据目录，幽境群榜暂不可用。" } as const;
            if (running)
                return { message: "当前会话的幽境群榜正在读取，请稍后再试。" } as const;
            running = true;
            try {
                await verifyGroup(context, signal);
                if (!await provider.groupEnabled("gs", "stygian"))
                    return { message: "当前会话的幽境群榜已关闭。" } as const;
                const period = await readPeriod(version);
                if (!period)
                    return { message: "未找到对应的幽境危战周期。" } as const;
                const eligible = async () => { await verifyGroup(context, signal); if (!await provider.groupEnabled("gs", "stygian"))
                    throw new Error("scoped-stygian-disabled"); const rows = await provider.list("gs", { signal }); if (!rows)
                    throw new Error("scoped-stygian-members-unavailable"); const result: {
                    row: QqBotGroupProfile;
                    projection: NonNullable<Awaited<ReturnType<typeof store.readPublic>>>;
                }[] = []; for (const row of rows) {
                    signal.throwIfAborted();
                    const projected = await store.readPublic(row);
                    if (projected?.grants.length)
                        result.push({ row, projection: projected });
                } return result; };
                const entries = await eligible();
                if (!entries.length)
                    return { message: "当前会话暂无已明确授权的幽境群榜用户；群成员身份不会自动授权发送 UID 或发布成绩。" } as const;
                const initial = entries.flatMap(({ row, projection }) => projection.grants.map(grant => ({ row, grant, binding: projection.role.binding }))), states: NonNullable<StygianRankCard["sites"]> = {}, results = new Map<StygianRankSite, readonly StygianRankResult[]>();
                for (const site of sites) {
                    if (!(await readEnabled()).includes(site) || !await provider.groupEnabled("gs", `stygian-${site}`)) {
                        states[site] = "disabled";
                        continue;
                    }
                    if (site === "ark" && !period.isCurrent) {
                        states[site] = "not-requested";
                        continue;
                    }
                    const allowed = [...new Set(initial.filter(entry => entry.grant.site === site).map(entry => entry.row.role.uid))];
                    if (!allowed.length) {
                        states[site] = "not-requested";
                        continue;
                    }
                    states[site] = "ok";
                    const found: StygianRankResult[] = [];
                    for (let start = 0; start < allowed.length; start += 50) {
                        const enabled = await readEnabled();
                        if (!enabled.includes(site) || !await provider.groupEnabled("gs", `stygian-${site}`)) {
                            states[site] = "disabled";
                            break;
                        }
                        const current = await eligible();
                        const subset = allowed.slice(start, start + 50), requested = subset.filter(uid => current.some(({ row, projection }) => row.role.uid === uid && initial.some(before => before.row.owner === row.owner && before.binding === projection.role.binding && projection.grants.some(grant => grant.site === site && sameScopedStygianGrant(grant, before.grant)))));
                        if (!requested.length)
                            continue;
                        const reply = await query(site, requested, site === "ark" ? undefined : period.version, signal);
                        await verifyGroup(context, signal);
                        if (reply.status === "ok")
                            found.push(...reply.rows);
                        else if (reply.status === "unverified" && site === "ark" && reply.retryIndividually) {
                            for (const uid of requested) {
                                const again = await eligible();
                                if (!again.some(entry => entry.row.role.uid === uid && initial.some(before => before.row.owner === entry.row.owner && before.binding === entry.projection.role.binding && entry.projection.grants.some(grant => grant.site === site && sameScopedStygianGrant(grant, before.grant)))))
                                    continue;
                                const one = await query(site, [uid], undefined, signal);
                                if (one.status === "ok")
                                    found.push(...one.rows);
                                else
                                    states[site] = one.status;
                            }
                        }
                        else
                            states[site] = reply.status;
                    }
                    if (states[site] !== "disabled")
                        results.set(site, found);
                }
                const verify = async (): Promise<StygianRankCard | undefined> => {
                    const current = await eligible(), enabled = await readEnabled(), activeSites: StygianRankSite[] = [];
                    for (const site of sites)
                        if (enabled.includes(site) && await provider.groupEnabled("gs", `stygian-${site}`))
                            activeSites.push(site);
                    const board = new Map<string, StygianRankCard["rows"][number]>();
                    let personal = false;
                    for (const { row, projection } of current) {
                        const grants = projection.grants.filter(grant => initial.some(before => before.row.owner === row.owner && before.binding === projection.role.binding && sameScopedStygianGrant(before.grant, grant)));
                        if (!grants.length)
                            continue;
                        const observed = projection.score, own = observed && observed.period.index === period.index && observed.period.version === period.version && observed.period.start === period.start && observed.period.end === period.end && observed.grants.some(grant => grants.some(current => sameScopedStygianGrant(current, grant))) ? observed : undefined;
                        const ranks = sites.filter(site => activeSites.includes(site) && grants.some(grant => grant.site === site)).flatMap(site => { const result = results.get(site)?.find(result => result.uid === row.role.uid); return result ? [{ site, result }] : []; });
                        const score = [own, ...ranks.map(entry => entry.result), board.get(row.role.uid)].filter((value): value is NonNullable<typeof value> => !!value).sort(ordered)[0];
                        if (!score)
                            continue;
                        if (own)
                            personal = true;
                        const previous = board.get(row.role.uid);
                        board.set(row.role.uid, { uid: row.role.uid, nickname: row.role.nickname || `UID ${row.role.uid}`, difficulty: score.difficulty, seconds: score.seconds, ark: previous?.ark, akasha: previous?.akasha, ...Object.fromEntries(ranks.map(({ site, result }) => [site, { rank: result.rank, ...(result.total ? { total: result.total } : {}) }])) });
                    }
                    const checkedStates = { ...states };
                    for (const site of sites)
                        if (!(await readEnabled()).includes(site) || !await provider.groupEnabled("gs", `stygian-${site}`))
                            checkedStates[site] = "disabled";
                    await verifyGroup(context, signal);
                    return { version: period.version, period: { start: period.start, end: period.end }, rows: [...board.values()].sort((a, b) => ordered(a, b) || String(a.uid).localeCompare(String(b.uid))), sites: checkedStates, localSources: { personal, legacy: false } };
                };
                const board = await verify();
                if (!board?.rows.length)
                    return { message: `${period.version} 幽境群榜暂无可展示的已授权成绩。${provider.complete ? "" : "成员名单尚不完整。"}` } as const;
                return { board, verify, signal, summary: provider.membership?.kind === "guild" || !provider.complete ? `${provider.membership?.kind === "guild" ? "按服务器成员关联角色核对" : "按当前会话成员关联角色核对"}${provider.complete ? "" : "；成员名单尚不完整"}。` : undefined } as const;
            }
            catch {
                if (contextActive(context) && !lifecycle.aborted && !scope.signal.aborted && provider.current())
                    return { message: deadline.aborted ? "幽境群榜读取超时，本次未发送未经复核的结果，请稍后重试。" : "幽境群榜读取失败，成员、档案或授权可能已变化，请稍后重试。" } as const;
            }
            finally {
                running = false;
            }
        },
    };
}
