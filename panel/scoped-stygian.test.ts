import { expect, test } from "bun:test";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import { lockFile } from "../../../lib/file-lock.ts";
import { issueScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import { protocolConversationKey, type ProtocolIncomingMessage } from "../../../lib/adapters/optional-protocol.ts";
import type { QqBotGroupProfileProvider, QqBotGroupProfile } from "../../../lib/adapters/qqbot-group-profiles.ts";
import { ownedGenshinRole } from "../owned-role.ts";
import { createScopedStygianBusiness, matchScopedStygianConsentCommand } from "./scoped-stygian.ts";
const period = { index: 63, version: "7.0", start: "2026-12-01 10:00:00", end: "2026-12-31 03:59:59", isCurrent: true };
const observation = { version: undefined as string | undefined, starts: 1790000000, ends: 1792000000, difficulty: 6, seconds: 123 };
const stateKey = "d".repeat(64);
async function setup(shared = true) {
    const root = await mkdtemp(join(tmpdir(), "scoped-stygian-")), sharedDirectory = join(root, "public"), clock = { time: 1800000000000 }, requests: {
        site: string;
        uids: readonly string[];
    }[] = [];
    let queryFault: undefined | (() => Promise<void>), queryMode: "ok" | "unavailable" = "ok", enabled = true, currentPeriod = period;
    const queryVersions: {site:string;version:string|undefined}[] = [], disabledSites = new Set<string>();
    const members: Awaited<ReturnType<typeof addMember>>[] = [];
    async function addMember(index: number) {
        const principal = index.toString(16).repeat(64), owner = "qqbot_" + principal, actor = "actor-" + index, uid = "10000000" + index, accountId = "90000000" + index;
        const message: ProtocolIncomingMessage = { scope: { adapter: "qqbot", instance: "test", account: "bot" }, actor, messageId: "m" + index, conversation: { kind: "group", id: "room" }, parts: [] };
        const directory = join(root, actor);
        await mkdir(directory);
        await writeFile(join(directory, owner + ".yaml"), Bun.YAML.stringify({ user: { qq: owner }, profile: { id: 1 }, account: { stuid: accountId, ltuid: accountId, stoken: "private-stoken-" + index, ltoken: "private-ltoken-" + index, cookie: `account_id=${accountId};cookie_token=private-cookie-${index};ltuid=${accountId};ltoken=private-ltoken-${index}`, game_roles: { gs: [{ uid, region: "cn_gf01", game_biz: "hk4e_cn" }] }, current_uid: { gs: uid } } }));
        const control = { alive: true, visible: true, nonce: "", owned: true };
        const raw = createProfileStore(directory, { scopedOwner: owner, current: () => control.alive });
        const scope = issueScopedBusinessIdentity({ principal, realmKey: "c".repeat(64), protocolActor: actor, authRevision: "fixture", conversationKey: protocolConversationKey(message), storageOwnerKey: owner, dataRoot: directory, store: { ...raw, async roleCatalog(...args: Parameters<typeof raw.roleCatalog>) { const value = await raw.roleCatalog(...args); return args[2]?.ownedOnly && !control.owned ? { ...value, catalog: { ...value.catalog, gs: [] } } : value; } }, current: () => control.alive, signal: new AbortController().signal });
        const context = { profileOwner: scope, protocolMessage: message, message_type: "group" as const, reply() { } };
        const provider: QqBotGroupProfileProvider = { conversationKey: scope.conversationKey, stateKey, membership: { kind: "group", id: "room" }, complete: true, current: () => control.alive, async verify() { await scope.verify(); }, async list() { const rows: QqBotGroupProfile[] = []; for (const member of members) {
                if (!member.control.alive || !member.control.visible)
                    continue;
                const revision = (await member.scope.store.roleCatalog(member.scope.owner, 1)).revision + member.control.nonce;
                rows.push({ owner: member.scope.owner, principal: member.scope.principal, profileId: 1, revision, roleOwned: member.control.owned, observedAt: clock.time, role: { uid: member.uid, region: "cn_gf01", gameBiz: "hk4e_cn", nickname: "member-" + member.uid }, current: () => member.control.alive && member.control.visible, async verify() { if (!member.control.alive || !member.control.visible)
                        throw Error("member-hidden"); const current = (await member.scope.store.roleCatalog(member.scope.owner, 1)).revision + member.control.nonce; if (current !== revision)
                        throw Error("member-binding-changed"); } });
            } return rows; }, async isVisible(_game, requested) { return members.some(member => member.scope.owner === requested && member.control.alive && member.control.visible); }, async setVisibility() { return true; }, async groupEnabled(_game, feature) { return enabled && !disabledSites.has(feature ?? "default"); }, async setGroupEnabled() { return true; } };
        const service = createScopedStygianBusiness({ profileScope: scope, groupProfiles: provider, profiles: scope.store, lockFile, signal: scope.signal, sharedDirectory: shared ? sharedDirectory : undefined, now: () => clock.time, readPeriod: async () => currentPeriod, readObservationPeriod: async () => currentPeriod, readEnabled: async () => ["ark", "akasha"], query: async (site, uids, version) => { queryVersions.push({site,version}); requests.push({ site, uids: [...uids] }); await queryFault?.(); return queryMode === "unavailable" ? { status: "unavailable" } : { status: "ok", rows: uids.map((uid, index) => ({ uid, difficulty: 6, seconds: 130 + index, rank: 3, total: 99 })) }; } });
        return { scope, context, service, provider, control, uid, accountId, directory };
    }
    members.push(await addMember(1));
    members.push(await addMember(2));
    async function authorize(member = members[0]!, sites = "双站", delivered = true) { const reply = await member.service.consent(matchScopedStygianConsentCommand("#幽境群榜授权 " + sites)!, member.context); expect(reply && typeof reply === "object" && reply.type === "protocol-delivery").toBe(true); if (!reply || typeof reply !== "object")
        throw Error("no challenge"); const code = /确认 (\d{6})/u.exec(String(reply.message))![1]!; if (delivered)
        await reply.onDelivered({ id: "receipt", conversationKey: member.scope.conversationKey, scope: member.context.protocolMessage.scope, conversation: member.context.protocolMessage.conversation, actor: member.context.protocolMessage.actor }); return { code, reply, confirm: () => member.service.consent({ kind: "confirm", code }, member.context) }; }
    return { root, sharedDirectory, clock, members, requests, queryVersions, setHistorical: () => { currentPeriod = {...period,isCurrent:false}; }, disableSite: (site:string) => {disabledSites.add(`stygian-${site}`);}, authorize, queryFault: (value: () => Promise<void>) => { queryFault = value; }, queryUnavailable: () => { queryMode = "unavailable"; }, setEnabled: (value: boolean) => { enabled = value; }, async dispose() { for (const member of members)
            member.scope.abort(); await rm(root, { recursive: true, force: true }); } };
}
async function fixture(run: (f: Awaited<ReturnType<typeof setup>>) => Promise<void>, shared = true) { const f = await setup(shared); try {
    await run(f);
}
finally {
    await f.dispose();
} }
const publicFile = (f: Awaited<ReturnType<typeof setup>>, owner: string) => join(f.sharedDirectory, "genshin", "stygian", stateKey, owner, "1.json");
test("opaque stygian parsing never turns a QQ group number into current conversation authority", () => {
    expect(matchScopedStygianConsentCommand("#幽境群榜授权 Ark")).toMatchObject({ kind: "authorize", sites: ["ark"], profileId: 1 });
    expect(matchScopedStygianConsentCommand("#幽境群榜授权 当前会话 双站 档案2")).toMatchObject({ kind: "authorize", profileId: 2 });
    expect(matchScopedStygianConsentCommand("#幽境群榜授权 701 Ark")).toEqual({ kind: "invalid" });
    expect(matchScopedStygianConsentCommand("#幽境群榜确认 123456")).toEqual({ kind: "confirm", code: "123456" });
    expect(matchScopedStygianConsentCommand("#幽境群榜确认 701 123456")).toEqual({ kind: "invalid" });
    expect(matchScopedStygianConsentCommand("#幽境危战排名")).toBeUndefined();
});
test("membership and ordinary personal queries never imply stygian UID/score publication consent", () => fixture(async (f) => {
    const own = f.members[0]!;
    expect(await own.service.groupRank(undefined, own.context)).toMatchObject({message:expect.stringContaining("暂无已明确授权")});
    await own.service.recordPersonalScore(own.context, observation, () => ownedGenshinRole(own.scope.store, own.scope.owner, 1));
    expect(f.requests).toEqual([]);
    expect(await Bun.file(publicFile(f, own.scope.owner)).exists()).toBe(false);
}));
test("opaque consent requires an accepted same-actor receipt, then stores only a clean role-bound public projection", () => fixture(async (f) => {
    const own = f.members[0]!, draft = await f.authorize(own, "双站", false);
    expect(await draft.confirm()).toContain("未送达");
    expect(f.requests).toEqual([]);
    await draft.reply.onDelivered({ id: "wrong", conversationKey: own.scope.conversationKey, scope: own.context.protocolMessage.scope, conversation: own.context.protocolMessage.conversation, actor: "other" });
    expect(await draft.confirm()).toContain("未送达");
    await draft.reply.onDelivered({ id: "accepted", conversationKey: own.scope.conversationKey, scope: own.context.protocolMessage.scope, conversation: own.context.protocolMessage.conversation, actor: own.context.protocolMessage.actor });
    expect(await draft.confirm()).toContain("已确认");
    const raw = await readFile(publicFile(f, own.scope.owner), "utf8"), document = JSON.parse(raw);
    expect(document.grants).toHaveLength(2);
    expect(document.role.uid).toBe(own.uid);
    expect(document.role.binding).toMatch(/^[a-f0-9]{64}$/u);
    for (const banned of ["private-cookie", "private-stoken", "private-ltoken", "accountId", own.accountId, "revision"])
        expect(raw).not.toContain(banned);
    expect(document.score).toBeUndefined();
    expect(f.requests).toEqual([]);
}));
test("third party queries send only explicitly consented member UIDs and bind projections to current public roles", () => fixture(async (f) => {
    const own = f.members[0]!, peer = f.members[1]!;
    expect(await (await f.authorize(own, "Ark")).confirm()).toContain("已确认");
    const result = await own.service.groupRank(undefined, own.context);
    expect(result?.board?.rows.map(row => row.uid) ?? []).toEqual([own.uid]);
    expect(f.requests).toEqual([{ site: "ark", uids: [own.uid] }]);
    expect(await (await f.authorize(peer, "Ark")).confirm()).toContain("已确认");
    f.requests.length = 0;
    const all = await own.service.groupRank(undefined, own.context);
    expect(all?.board?.rows.map(row => row.uid) ?? []).toEqual([own.uid, peer.uid]);
    peer.control.owned = false;
    f.requests.length = 0;
    const fresh = await own.service.groupRank(undefined, own.context);
    expect(fresh?.board?.rows.map(row => row.uid) ?? []).toEqual([own.uid]);
    expect(f.requests).toEqual([{ site: "ark", uids: [own.uid] }]);
}));
test("explicit consent enables minimal personal score publication; site revoke immediately withdraws public authorization and score", () => fixture(async (f) => {
    const own = f.members[0]!;
    await (await f.authorize(own)).confirm();
    await own.service.recordPersonalScore(own.context, observation, () => ownedGenshinRole(own.scope.store, own.scope.owner, 1));
    const raw = await readFile(publicFile(f, own.scope.owner), "utf8");
    expect(JSON.parse(raw).score).toMatchObject({ difficulty: 6, seconds: 123, period: { version: "7.0" } });
    expect(raw).not.toContain("accountId");
    f.queryUnavailable();
    const result = await own.service.groupRank(undefined, own.context);
    expect(result?.board?.rows[0]).toMatchObject({ uid: own.uid, difficulty: 6, seconds: 123 });
    expect(await own.service.consent({ kind: "revoke", sites: ["ark"] }, own.context)).toContain("已撤回");
    f.requests.length = 0;
    const partial = JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8"));
    expect(partial.grants.map((grant: any) => grant.site)).toEqual(["akasha"]);
    expect(partial.score.grants.map((grant: any) => grant.site)).toEqual(["akasha"]);
    await own.service.groupRank(undefined, own.context);
    expect(f.requests).toEqual([{ site: "akasha", uids: [own.uid] }]);
    await own.service.consent({ kind: "revoke", sites: ["ark", "akasha"] }, own.context);
    f.requests.length = 0;
    expect(await own.service.groupRank(undefined, own.context)).toMatchObject({ message: expect.stringContaining("暂无已明确授权") });
    await own.service.recordPersonalScore(own.context, observation, () => ownedGenshinRole(own.scope.store, own.scope.owner, 1));
    expect(JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8")).grants).toEqual([]);
    expect(f.requests).toEqual([]);
}));
test("revoke during site query discards the old board; wrong actor, hidden membership and missing shared root fail closed", () => fixture(async (f) => {
    const own = f.members[0]!;
    await (await f.authorize(own, "Ark")).confirm();
    const other = { ...own.context, protocolMessage: { ...own.context.protocolMessage, actor: "other" }, user_id: 42 };
    expect(await own.service.groupRank(undefined, other)).toBeUndefined();
    expect(await own.service.consent({ kind: "revoke", sites: ["ark"] }, other)).toBeUndefined();
    f.queryFault(async () => { await own.service.consent({ kind: "revoke", sites: ["ark"] }, own.context); });
    const result = await own.service.groupRank(undefined, own.context);
    expect(result?.board?.rows ?? []).toEqual([]);
}));
test("without an injected shared root consent remains private and no group business guesses a neighboring directory", () => fixture(async (f) => {
    const own = f.members[0]!;
    expect(await (await f.authorize(own, "Ark")).confirm()).toContain("本人私有目录");
    expect(await own.service.groupRank(undefined, own.context)).toMatchObject({ message: expect.stringContaining("未配置") });
    await own.service.recordPersonalScore(own.context, observation, () => ownedGenshinRole(own.scope.store, own.scope.owner, 1));
    expect(f.requests).toEqual([]);
    expect((await readdir(f.root)).every(name => name !== "public")).toBe(true);
}, false));
test("expired delivered challenges cannot authorize or publish; group visibility and role binding changes withdraw eligibility", () => fixture(async (f) => {
    const own = f.members[0]!, draft = await f.authorize(own, "Ark");
    f.clock.time += 120001;
    expect(await draft.confirm()).toContain("过期");
    expect(await Bun.file(publicFile(f, own.scope.owner)).exists()).toBe(false);
    await (await f.authorize(own, "Ark")).confirm();
    own.control.visible = false;
    expect(await own.service.groupRank(undefined, own.context)).toMatchObject({ message: expect.stringContaining("暂无已明确授权") });
    expect(f.requests).toEqual([]);
    own.control.visible = true;
    own.control.owned = false;
    expect(await own.service.groupRank(undefined, own.context)).toMatchObject({ message: expect.stringContaining("暂无已明确授权") });
    expect(f.requests).toEqual([]);
}));
test("concurrent personal score publications preserve the best score and revoked authority cannot publish again", () => fixture(async (f) => {
    const own = f.members[0]!;
    await (await f.authorize(own)).confirm();
    const verify = () => ownedGenshinRole(own.scope.store, own.scope.owner, 1);
    await Promise.all([own.service.recordPersonalScore(own.context, { ...observation, seconds: 90 }, verify), own.service.recordPersonalScore(own.context, { ...observation, seconds: 180 }, verify)]);
    expect(JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8")).score.seconds).toBe(90);
    const before = await readFile(publicFile(f, own.scope.owner), "utf8");
    own.scope.abort();
    expect(await own.service.consent({ kind: "authorize", sites: ["ark"], profileId: 1 }, own.context)).toBeUndefined();
    expect(await own.service.groupRank(undefined, own.context)).toBeUndefined();
    await own.service.recordPersonalScore(own.context, { ...observation, seconds: 1 }, verify);
    expect(await readFile(publicFile(f, own.scope.owner), "utf8")).toBe(before);
}));
test("same-account credential refresh can republish an existing explicit grant, but an empty revoke tombstone never revives", () => fixture(async (f) => {
    const own = f.members[0]!;
    await (await f.authorize(own, "Ark")).confirm();
    const before = JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8"));
    own.control.nonce = "cookie-refreshed";
    expect((await own.service.groupRank(undefined, own.context))?.board?.rows[0]?.uid).toBe(own.uid);
    await own.service.recordPersonalScore(own.context, observation, () => ownedGenshinRole(own.scope.store, own.scope.owner, 1));
    const after = JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8"));
    expect(after.role.binding).toBe(before.role.binding);
    expect(after.grants).toEqual(before.grants);
    expect(after.score.seconds).toBe(123);
    const privateFile = join(own.directory, "genshin", "stygian", stateKey, own.scope.owner, "1.json"), privateBackup = await readFile(privateFile);
    await own.service.consent({ kind: "revoke", sites: ["ark"] }, own.context);
    await writeFile(privateFile, privateBackup); // simulate private cleanup failure after public revoke succeeded
    own.control.nonce = "another-cookie-refresh";
    await own.service.recordPersonalScore(own.context, observation, () => ownedGenshinRole(own.scope.store, own.scope.owner, 1));
    expect(JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8")).grants).toEqual([]);
    await (await f.authorize(own, "Akasha")).confirm();
    expect(JSON.parse(await readFile(publicFile(f, own.scope.owner), "utf8")).grants.map((grant: {site:string}) => grant.site)).toEqual(["akasha"]);
}));


test("a selected public UID or changed owned-only catalog cannot confirm consent or publish a personal score", () => fixture(async f => {
    const own = f.members[0]!, draft = await f.authorize(own, "Ark");
    own.control.owned = false;
    expect((await own.scope.store.requestContext(own.scope.owner, 1, "gs")).role.uid).toBe(own.uid);
    expect((await own.scope.store.roleCatalog(own.scope.owner, 1, {ownedOnly:true})).catalog.gs).toEqual([]);
    expect(await draft.confirm()).toContain("处理失败");
    expect(await Bun.file(publicFile(f, own.scope.owner)).exists()).toBe(false);
    expect(f.requests).toEqual([]);
}));


test("historical boards query Akasha with the requested version while Ark stays current-only", () => fixture(async f => {
    const own = f.members[0]!; await (await f.authorize(own)).confirm();
    f.setHistorical();
    const historical = await own.service.groupRank("7.0", own.context);
    expect(f.requests).toEqual([{site:"akasha",uids:[own.uid]}]);
    expect(f.queryVersions).toEqual([{site:"akasha",version:"7.0"}]);
    expect(historical?.board?.sites?.ark).toBe("not-requested");
}));


test("a site disabled during the public request cannot contribute results to the final board", () => fixture(async f => {
    const own = f.members[0]!; await (await f.authorize(own)).confirm();
    f.queryFault(async () => { f.disableSite("ark"); });
    const result = await own.service.groupRank(undefined, own.context);
    expect(result?.board?.sites?.ark).toBe("disabled");
    expect(result?.board?.rows[0]?.ark).toBeUndefined();
    expect(result?.board?.rows[0]?.akasha).toMatchObject({rank:3});
}));

test("cross-instance revoke cannot be overwritten by an older confirmation paused after its private write", () => fixture(async f => {
    const own=f.members[0]!;
    let entered!:()=>void,release!:()=>void,paused=false;
    const reached=new Promise<void>(resolve=>{entered=resolve;}),resume=new Promise<void>(resolve=>{release=resolve;});
    const delayedLock:typeof lockFile=async(file,subject)=>{if(!paused&&file.startsWith(f.sharedDirectory)&&file.endsWith('.1.stygian.sqlite')){paused=true;entered();await resume;}return lockFile(file,subject);};
    const concurrent=createScopedStygianBusiness({profileScope:own.scope,groupProfiles:own.provider,profiles:own.scope.store,lockFile:delayedLock,signal:own.scope.signal,sharedDirectory:f.sharedDirectory,now:()=>f.clock.time});
    const draft=await concurrent.consent({kind:'authorize',sites:['ark'],profileId:1},own.context);
    if(!draft||typeof draft!=='object')throw Error('No challenge');
    const code=/确认 (\d{6})/u.exec(String(draft.message))![1]!;
    await draft.onDelivered({id:'accepted',conversationKey:own.scope.conversationKey,scope:own.context.protocolMessage.scope,conversation:own.context.protocolMessage.conversation,actor:own.context.protocolMessage.actor});
    const confirm=concurrent.consent({kind:'confirm',code},own.context);
    await reached;
    const revoke=own.service.consent({kind:'revoke',sites:['ark']},own.context);
    await Promise.race([revoke,Bun.sleep(200)]);
    release();await Promise.all([confirm,revoke]);
    const value=JSON.parse(await readFile(publicFile(f,own.scope.owner),'utf8'));
    expect(value.grants).toEqual([]);
}));


test("a different instance revoking an empty projection invalidates an older delivered confirmation epoch", () => fixture(async f => {
    const own=f.members[0]!,draft=await f.authorize(own,"Ark");
    const independent=createScopedStygianBusiness({profileScope:own.scope,groupProfiles:own.provider,profiles:own.scope.store,lockFile,signal:own.scope.signal,sharedDirectory:f.sharedDirectory});
    await independent.consent({kind:"revoke",sites:["ark"]},own.context);
    expect(await draft.confirm()).toContain("处理失败");
    expect(JSON.parse(await readFile(publicFile(f,own.scope.owner),"utf8")).grants).toEqual([]);
    expect(f.requests).toEqual([]);
}));
