import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import type { ChatFile, ChatFileResult } from "../../../lib/chat-files.ts";
import { CommandRegistry } from "../../../lib/commands.ts";
import { lockFile } from "../../../lib/file-lock.ts";
import type { MessageEvent } from "../../../lib/messages.ts";
import { createModule } from "../index.ts";
import { readPanel, type PanelCatalog } from "./model.ts";
import { createGenshinLegacyPanelReader, createGenshinPanelArchive } from "./panel.ts";
import { createGenshinPanelExport, createGenshinSignedPanelExport, matchGenshinPanelExport } from "./panel-file.ts";

const uid = "100123456";
const secret = "synthetic-fixture-secret";
const otherUid = "100123457";
const catalog: PanelCatalog = { characters: {}, artifacts: new Map(), artifactSets: new Map() };
const selection = matchGenshinPanelExport("#原神导出面板 档案2")!;
const profile = {
  user: { qq: "42" }, profile: { id: 2 },
  account: {
    cookie: "account_id=900000002;cookie_token=fixture;ltuid=900000002;ltoken=fixture",
    stuid: "900000002", stoken: "fixture", current_uid: { gs: uid },
    game_roles: { gs: [{ uid, region: "cn_gf01", game_biz: "hk4e_cn" }] },
  },
};
const avatar = {
  id: 10000046, name: "胡桃", level: 90, cons: 0, elem: "pyro", _source: "enka",
  weapon: { name: "护摩之杖", level: 90, promote: 6, affix: 1, cookie: secret },
  talent: { a: 8, e: 9, q: 10, token: secret },
  artis: { 1: { name: "宗室之花", set: "昔日宗室之仪", level: 20, star: 5, mainId: 14001,
    attrIds: ["501201"], credential: secret } },
  _lotus: { properties: [{ key: "cpct", value: "60%" }], account: secret },
};
const stored = { uid, cookie: secret, avatars: {
  [avatar.id]: { ...avatar, cookie: secret },
  10000077: { ...avatar, id: 10000077, name: "瑶瑶", _source: "change" },
} };

test("原神导出限定绑定好友私聊及本人所选档案，PlayerData 能回读且不交付凭据", async () => {
  const work = await mkdtemp(join(tmpdir(), "lotus-genshin-panel-file-"));
  const legacy = join(work, "legacy");
  const archives = join(work, "panels");
  const lifecycle = new AbortController();
  try {
    await mkdir(legacy);
    await writeFile(join(work, "42-2.yaml"), Bun.YAML.stringify(profile));
    const filename = join(legacy, uid + ".json");
    await writeFile(filename, JSON.stringify(stored));
    const calls: ChatFile[] = [];
    const active = new AbortController();
    const ctx = { message_type: "private", self_id: 99, user_id: 42, privateCredentialSignal: active.signal,
      uploadFile: async (file: ChatFile): Promise<ChatFileResult> => { calls.push(file); return "confirmed"; } } as const;
    const profiles = createProfileStore(work);
    const archive = createGenshinPanelArchive(lockFile, { archiveDirectory: archives, legacyDirectory: legacy });
    const run = createGenshinPanelExport(profiles, archive, lifecycle.signal, async () => catalog);
    expect(selection.profileId).toBe(2);
    expect(matchGenshinPanelExport("#原神导出面板2")).toEqual(selection);
    expect(matchGenshinPanelExport("#原神导出面板数据")).toBeUndefined();
    expect(matchGenshinPanelExport("#星铁导出面板")).toBeUndefined();
    expect(await run(selection, { ...ctx, message_type: "group" })).toContain("好友私聊");
    expect(await run(selection, { ...ctx, isDelegated: true })).toContain("好友私聊");
    expect(await run(selection, { ...ctx, privateCredentialSignal: undefined })).toContain("好友私聊");
    expect(await run(selection, { ...ctx, user_id: 43 })).toContain("登录档案 2");
    expect(await run({ profileId: 256 }, ctx)).toContain("1–255");
    expect(calls).toHaveLength(0);
    await archive.talents.update("42", uid, "900000002", {
      10000046: { element: "pyro", levels: { e: { observedAt: 1234, value: 10 } } },
    }, async () => {});
    expect(await run(selection, ctx)).toContain(`已导出原神面板 ${uid}.json`);
    const file = calls[0]!;
    expect(file.name).toBe(uid + ".json");
    const contents = new TextDecoder().decode(file.bytes);
    expect(contents).not.toContain(secret);
    const parsed = JSON.parse(contents);
    expect(Object.keys(parsed.avatars)).toEqual(["10000046"]);
    expect(readPanel(uid, parsed, catalog, true)?.avatars["10000046"]).toMatchObject({
      id: 10000046, weapon: { name: "护摩之杖", level: 90, affix: 1 },
      talent: { a: 8, e: 10, q: 10 }, artis: { 1: { mainId: 14001, attrIds: ["501201"] } },
    });
    expect(await run(selection, { ...ctx, uploadFile: async () => "unknown" })).toContain("未确认");
    expect(await run(selection, { ...ctx, uploadFile: async () => "rejected" })).toContain("发送失败");
    await writeFile(join(work, "42-2.yaml"), Bun.YAML.stringify({ ...profile,
      account: { ...profile.account, current_uid: { gs: otherUid },
        game_roles: { gs: [{ uid: otherUid, region: "cn_gf01", game_biz: "hk4e_cn" }] } },
    }));
    expect(await run(selection, ctx)).toContain("暂无");
    expect(await readFile(filename, "utf8")).toBe(JSON.stringify(stored));
    expect(calls).toHaveLength(1);
  } finally { await rm(work, { recursive: true, force: true }); }
});

test("正式回退入口校验功能设置和换绑，只向当前私聊投递", async () => {
  const work = await mkdtemp(join(tmpdir(), "lotus-genshin-panel-file-entry-"));
  const lifecycle = new AbortController();
  const env = ["LOTUS_PROFILE_DIR", "LOTUS_GENSHIN_PANEL_DIR", "LOTUS_GENSHIN_LEGACY_PANEL_DIR"] as const;
  const old = env.map(key => Bun.env[key]);
  try {
    for (const key of env) Bun.env[key] = work;
    await writeFile(join(work, "42-2.yaml"), Bun.YAML.stringify(profile));
    await writeFile(join(work, uid + ".json"), JSON.stringify(stored));
    const registry = new CommandRegistry();
    registry.registerModule({ ...createModule({ lockFile, signal: lifecycle.signal }), name: "@lotus-yunzai/genshin" });
    const command = "#原神导出面板2";
    const received: string[] = [];
    const event: MessageEvent = {
      msg: command, raw_message: command, message: command, post_type: "message", message_type: "private",
      isPrivate: true, isGroup: false, isMaster: false, self_id: 99, user_id: 42,
      privateCredentialSignal: lifecycle.signal, reply: () => true,
      async uploadFile(file) { received.push(file.name); return "confirmed"; },
    };
    expect(await registry.dispatchFallback(event, features => !features.includes("[genshin] 角色面板"), () => false)).toBeUndefined();
    expect(received).toHaveLength(0);
    expect(await registry.dispatchFallback(event, () => true, () => false)).toContain("已导出");
    const profiles = createProfileStore(work);
    const archive = createGenshinPanelArchive(lockFile, { archiveDirectory: work, legacyDirectory: work });
    const exported = createGenshinPanelExport(profiles, { ...archive,
      async readPanel(...args) {
        const original = await archive.readPanel(...args);
        await writeFile(join(work, "42-2.yaml"), Bun.YAML.stringify({ ...profile,
          account: { ...profile.account, cookie: profile.account.cookie.replace("cookie_token=fixture", "cookie_token=changed") },
        }));
        return original;
      },
    }, lifecycle.signal, async () => catalog);
    expect(await exported(selection, event)).toContain("档案或面板已变更");
    expect(received).toEqual([`${uid}.json`]);
  } finally {
    env.forEach((key, idx) => { if (old[idx] === undefined) delete Bun.env[key]; else Bun.env[key] = old[idx]; });
    lifecycle.abort();
    await rm(work, { recursive: true, force: true });
  }
});

test("原神签名导出只从显式同 UID 的旧面板读取，经边界与授权检查后发送净化文件", async () => {
  const work = await mkdtemp(join(tmpdir(), "lotus-genshin-signed-panel-file-"));
  const legacy = join(work, "legacy");
  const archives = join(work, "panels");
  const lifecycle = new AbortController();
  const session = new AbortController();
  const pathname = join(legacy, `${uid}.json`);
  try {
    await mkdir(legacy);
    const archive = createGenshinPanelArchive(lockFile, { archiveDirectory: archives, legacyDirectory: legacy });
    for (const qq of ["42", "43"]) {
      await archive.update({ qq, uid }, async () => {}, () => ({
        document: { ...stored, avatars: { [avatar.id]: { ...avatar, level: Number(qq) } } }, result: undefined,
      }));
    }
    const readPartitions: string[] = [];
    const readLegacyUids: string[] = [];
    const proofs: string[] = [];
    const calls: ChatFile[] = [];
    const run = createGenshinSignedPanelExport({
      async discardedAt(qq, uid) { readPartitions.push(qq); return archive.discardedAt(qq, uid); },
      async readLegacy(uid, catalog) { readLegacyUids.push(uid); return archive.readLegacy(uid, catalog); },
    }, lifecycle.signal, async () => catalog);
    const context = { message_type: "private", user_id: 42, self_id: 99, privateCredentialSignal: session.signal,
      uploadFile: async (file: ChatFile): Promise<ChatFileResult> => { calls.push(file); return "confirmed"; } };
    const selection = { uid, authorize: async (candidate: string) => { proofs.push(candidate); return candidate === uid; } };
    expect(await run(selection, { ...context, message_type: "group" })).toContain("好友私聊");
    expect(await run(selection, { ...context, isDelegated: true })).toContain("好友私聊");
    expect(await run(selection, { ...context, privateCredentialSignal: undefined })).toContain("好友私聊");
    expect(await run({ ...selection, uid: "../100123456" }, context)).toContain("请输入");
    expect(await run({ ...selection, uid: otherUid }, context)).toBe("角色所属档案或登录信息已变更，请重新操作。");
    expect(proofs).toEqual([otherUid]);
    expect(readPartitions).toHaveLength(0);
    expect(readLegacyUids).toHaveLength(0);

    expect(await run(selection, context)).toContain("暂无");
    expect(calls).toHaveLength(0);
    await writeFile(pathname, JSON.stringify({ ...stored, uid: otherUid }));
    expect(await run(selection, context)).toContain("无法导出");
    await rm(pathname);
    await symlink(join(archives, "43", `${uid}.json`), pathname);
    expect(await run(selection, context)).toContain("无法导出");
    expect(calls).toHaveLength(0);
    await rm(pathname);

    const legacyFile = JSON.stringify({ ...stored, account: { password: secret } });
    await writeFile(pathname, legacyFile);
    expect(await run(selection, context)).toContain(`已导出原神面板 ${uid}.json`);
    expect(readPartitions.every(qq => qq === "42")).toBe(true);
    expect(readLegacyUids.every(candidate => candidate === uid)).toBe(true);
    expect(proofs.slice(-2)).toEqual([uid, uid]);
    expect(calls).toHaveLength(1);
    const file = calls[0]!;
    expect(file.name).toBe(`${uid}.json`);
    const contents = new TextDecoder().decode(file.bytes);
    expect(contents).not.toContain(secret);
    const snapshot = readPanel(uid, JSON.parse(contents), catalog, true);
    expect(Object.keys(snapshot?.avatars ?? {})).toEqual([String(avatar.id)]);
    expect(snapshot?.avatars[avatar.id]?.level).toBe(90);
    expect(await readFile(pathname, "utf8")).toBe(legacyFile);
  } finally { await rm(work, { recursive: true, force: true }); }
});

test("原神签名导出尊重已有删除，并在读取期间撤权、删档或断开好友会话时取消投递", async () => {
  const work = await mkdtemp(join(tmpdir(), "lotus-genshin-signed-panel-revoke-"));
  const lifecycle = new AbortController();
  const session = new AbortController();
  try {
    const archive = createGenshinPanelArchive(lockFile, { archiveDirectory: join(work, "panels"), legacyDirectory: work });
    await writeFile(join(work, `${uid}.json`), JSON.stringify(stored));
    const calls: ChatFile[] = [];
    const context = { message_type: "private", user_id: 42, self_id: 99, privateCredentialSignal: session.signal,
      uploadFile: async (file: ChatFile): Promise<ChatFileResult> => { calls.push(file); return "confirmed"; } };
    let proofs = 0;
    let reads = 0;
    const run = createGenshinSignedPanelExport({ ...archive, async readLegacy(uid, catalog) {
      reads++;
      return archive.readLegacy(uid, catalog);
    } }, lifecycle.signal, async () => catalog);
    expect(await run({ uid, authorize: async () => ++proofs === 1 }, context)).toBe("角色所属档案或登录信息已变更，请重新操作。");
    expect(proofs).toBe(2);

    const interrupted = new AbortController();
    const interruptedRead = createGenshinSignedPanelExport({ ...archive, async readLegacy(uid, catalog) {
      const snapshot = await archive.readLegacy(uid, catalog);
      interrupted.abort();
      return snapshot;
    } }, lifecycle.signal, async () => catalog);
    expect(await interruptedRead({ uid, authorize: async () => true },
      { ...context, privateCredentialSignal: interrupted.signal })).toBeUndefined();

    let boundaryReads = 0;
    const revokedAtBoundary = createGenshinSignedPanelExport({ ...archive, async discardedAt(qq, target) {
      boundaryReads++;
      return archive.discardedAt(qq, target);
    } }, lifecycle.signal, async () => catalog);
    expect(await revokedAtBoundary({ uid, authorize: async () => boundaryReads < 2 }, context)).toBe("角色所属档案或登录信息已变更，请重新操作。");
    const discardDuringRead = createGenshinSignedPanelExport({ ...archive, async readLegacy(uid, catalog) {
      const snapshot = await archive.readLegacy(uid, catalog);
      await archive.discard("42", uid, () => 1_900_000_000_000, async () => {});
      return snapshot;
    } }, lifecycle.signal, async () => catalog);
    expect(await discardDuringRead({ uid, authorize: async () => true }, context)).toContain("已删除");
    expect(reads).toBe(1);
    expect(await run({ uid, authorize: async () => true }, context)).toContain("暂无");
    expect(reads).toBe(1);
    expect(calls).toHaveLength(0);
  } finally { await rm(work, { recursive: true, force: true }); }
});

async function scopedSignedFixture() {
  const { issueScopedBusinessIdentity } = await import("../../../lib/scoped-business-identity.ts");
  const { protocolConversationKey } = await import("../../../lib/adapters/optional-protocol.ts");
  const { ownedPanelAuthorization } = await import("../../../lib/owned-panel-authorization.ts");
  const work = await mkdtemp(join(tmpdir(), "genshin-owned-uid-export-"));
  const principal = "a".repeat(64), owner = `qqbot_${principal}`;
  const message = { scope: { adapter: "qqbot", instance: "fixture", account: "bot" }, conversation: { kind: "private" as const, id: "owner-dm" },
    actor: "fixture-user", messageId: "request", parts: [] };
  const store = createProfileStore(join(work, "profiles"), { scopedOwner: owner });
  const scope = issueScopedBusinessIdentity({ principal, storageOwnerKey: owner, realmKey: "b".repeat(64), protocolActor: message.actor,
    conversationKey: protocolConversationKey(message), authRevision: "fixture", dataRoot: work, store, signal: new AbortController().signal, current: () => true });
  const document = { ...profile, user: { qq: owner } };
  await mkdir(join(work, "profiles"));
  const profileFile = join(work, "profiles", `${owner}-2.yaml`);
  await writeFile(profileFile, Bun.YAML.stringify(document));
  const legacy = join(work, "legacy"); await mkdir(legacy);
  await writeFile(join(legacy, `${uid}.json`), JSON.stringify(stored));
  await mkdir(join(legacy, "42")); await writeFile(join(legacy, "42", `${uid}.json`), JSON.stringify({ ...stored, avatars: { [avatar.id]: { ...avatar, level: 20 } } }));
  const archive = createGenshinPanelArchive(lockFile, { archiveDirectory: join(work, "private"), legacyDirectory: legacy, scopedOwner: scope });
  const calls: ChatFile[] = [], read = createGenshinLegacyPanelReader(legacy);
  const context = { message_type: "private", profileOwner: scope, protocolMessage: message,
    uploadFile: async (file: ChatFile): Promise<ChatFileResult> => { calls.push(file); return "confirmed"; } };
  const prove = () => ownedPanelAuthorization(scope.store, "gs", uid, 2, { user: owner, profileScope: scope,
    protocolMessage: message, message_type: "private", signal: scope.signal, isCurrent: scope.current });
  const authorization = await prove();
  if (!authorization) throw new Error("fixture owned proof missing");
  const selection = { uid, authorize: async (candidate: string) => candidate === uid && await authorization() };
  return { work, legacy, profileFile, document, scope, archive, context, calls, read, selection, prove };
}

test("scoped signed export reads only an independently proven owned UID without enabling ordinary legacy fallback", async () => {
  const f = await scopedSignedFixture(); let reads = 0;
  const run = createGenshinSignedPanelExport(f.archive, f.scope.signal, async () => catalog, {
    readOwnedLegacy: async (target, assets) => { reads++; return f.read(target, assets); },
  });
  try {
    expect(await f.archive.readLegacy(uid, catalog)).toBeUndefined();
    expect(await f.archive.readPanel(f.scope.owner, uid, catalog)).toBeUndefined();
    expect(await run(f.selection, { ...f.context, profileOwner: { ...f.scope } })).toContain("私聊");
    expect(await run(f.selection, { ...f.context, protocolMessage: { ...f.context.protocolMessage, actor: "other-user" } })).toContain("私聊");
    expect(await run(f.selection, { ...f.context, protocolMessage: { ...f.context.protocolMessage, conversation: { kind: "group", id: "owner-dm" } } })).toContain("私聊");
    expect(await run(f.selection, { ...f.context, protocolMessage: undefined })).toContain("私聊");
    expect(await run({ ...f.selection, uid: otherUid }, f.context)).toContain("所属档案");
    expect(reads).toBe(0);
    expect(await run(f.selection, f.context)).toContain("已导出");
    expect(reads).toBe(1); expect(f.calls).toHaveLength(1);
    const content = new TextDecoder().decode(f.calls[0]!.bytes);
    expect(content).not.toContain(secret);
    expect(JSON.parse(content).avatars[avatar.id].level).toBe(90);
    expect(await f.archive.readLegacy(uid, catalog)).toBeUndefined();
    await rm(join(f.legacy, `${uid}.json`));
    expect(await run(f.selection, f.context)).toContain("暂无");
    expect(f.calls).toHaveLength(1); // The unrelated old QQ partition is never a fallback.
  } finally { f.scope.abort(); await rm(f.work, { recursive: true, force: true }); }
});

test("scoped UID signed export rechecks the owned catalog, private discard boundary and revocation after legacy reads", async () => {
  const f = await scopedSignedFixture(); let reads = 0;
  try {
    const run = createGenshinSignedPanelExport(f.archive, f.scope.signal, async () => catalog, { readOwnedLegacy: async (target, assets) => {
      reads++;
      const snapshot = await f.read(target, assets);
      await writeFile(f.profileFile, Bun.YAML.stringify({ ...f.document, account: { ...f.document.account, game_roles: {} } }));
      return snapshot;
    } });
    expect(await run(f.selection, f.context)).toContain("所属档案");
    expect(f.calls).toHaveLength(0); expect(reads).toBe(1);
    expect(await f.prove()).toBeUndefined(); // A selected manual UID is not an owned role.
    await writeFile(f.profileFile, Bun.YAML.stringify(f.document));
    const proof = await f.prove(); expect(proof).toBeDefined();
    const selection = { uid, authorize: async () => await proof!() };
    await f.archive.discard(f.scope.owner, uid, Date.now, f.scope.verify);
    const discarded = createGenshinSignedPanelExport(f.archive, f.scope.signal, async () => catalog, { readOwnedLegacy: async (target, assets) => {
      reads++; return f.read(target, assets);
    } });
    expect(await discarded(selection, f.context)).toContain("暂无");
    expect(reads).toBe(1); expect(f.calls).toHaveLength(0);
  } finally { f.scope.abort(); await rm(f.work, { recursive: true, force: true }); }
  const duringCatalog = await scopedSignedFixture(); let catalogReads = 0;
  try {
    const run = createGenshinSignedPanelExport(duringCatalog.archive, duringCatalog.scope.signal, async () => {
      await writeFile(duringCatalog.profileFile, Bun.YAML.stringify({ ...duringCatalog.document,
        account: { ...duringCatalog.document.account, game_roles: {} } }));
      return catalog;
    }, { readOwnedLegacy: async (target, assets) => { catalogReads++; return duringCatalog.read(target, assets); } });
    expect(await run(duringCatalog.selection, duringCatalog.context)).toContain("所属档案");
    expect(catalogReads).toBe(0); expect(duringCatalog.calls).toHaveLength(0);
  } finally { duringCatalog.scope.abort(); await rm(duringCatalog.work, { recursive: true, force: true }); }
  const next = await scopedSignedFixture();
  try {
    const run = createGenshinSignedPanelExport(next.archive, next.scope.signal, async () => catalog, { readOwnedLegacy: async (target, assets) => {
      const snapshot = await next.read(target, assets); next.scope.abort(); return snapshot;
    } });
    expect(await run(next.selection, next.context)).toBeUndefined(); expect(next.calls).toHaveLength(0);
  } finally { next.scope.abort(); await rm(next.work, { recursive: true, force: true }); }
});


test("scoped signed export never uploads an old snapshot deleted during the final ownership proof", async () => {
  const f = await scopedSignedFixture(); let proofs = 0;
  try {
    const run = createGenshinSignedPanelExport(f.archive, f.scope.signal, async () => catalog, { readOwnedLegacy: f.read });
    const selection = { uid, authorize: async (candidate: string) => {
      const allowed = await f.selection.authorize(candidate);
      if (++proofs === 3) await f.archive.discard(f.scope.owner, uid, Date.now, f.scope.verify);
      return allowed;
    } };
    expect(await run(selection, f.context)).toContain("已删除");
    expect(proofs).toBe(3);
    expect(f.calls).toHaveLength(0);
  } finally { f.scope.abort(); await rm(f.work, { recursive: true, force: true }); }
});
