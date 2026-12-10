import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import { createHoyoClient } from "@lotus-yunzai/hoyo-client";
import { issueScopedBusinessIdentity, type ScopedBusinessPermission } from "../../lib/scoped-business-identity.ts";
import { protocolConversationKey } from "../../lib/adapters/optional-protocol.ts";
import { lockFile } from "../../lib/file-lock.ts";
import { createGenshinMonthlyArchive } from "./monthly-archive.ts";
import { createGenshinMonthlyTask } from "./monthly-task.ts";
const january = Date.UTC(2027, 0, 2, 12);
const main = { uid: "100000001", region: "cn_gf01", game_biz: "hk4e_cn" };
const channel = { uid: "500000002", region: "cn_qd01", game_biz: "hk4e_cn" };
const body = (uid: string, month: number) => ({ bind_uid: uid, bind_region: uid.startsWith("5") ? "cn_qd01" : "cn_gf01", data_month: month,
  month_data: { current_primogems: 11, current_mora: 0, group_by: [] } });

async function fixture(permissions: readonly ScopedBusinessPermission[] = ["game-settings"]) {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-monthly-task-"));
  const location = join(root, "profiles"), directory = join(root, "monthly"), legacy = join(root, "legacy");
  await mkdir(location); await mkdir(legacy);
  const principal = "d".repeat(64), owner = `qqbot_${principal}`;
  function yaml(qq: string, id: number, accountId: string, roles: readonly typeof main[]) {
    return Bun.YAML.stringify({ user: { qq }, profile: { id }, account: { stuid: accountId, stoken: "fixture",
      cookie: `account_id=${accountId};cookie_token=fixture;ltuid=${accountId};ltoken=fixture`,
      game_roles: { gs: roles }, current_uid: { gs: roles[0]!.uid } } });
  }
  await writeFile(join(location, `${owner}.yaml`), yaml(owner, 1, "9001", [main]));
  await writeFile(join(location, `${owner}-2.yaml`), yaml(owner, 2, "9002", [channel]));
  await writeFile(join(location, `${owner}-3.yaml`), yaml(owner, 3, "9001", [main]));
  const foreign = join(location, "42.yaml"), foreignBytes = yaml("42", 1, "9042", [{ ...main, uid: "100000042" }]);
  await writeFile(foreign, foreignBytes);
  const legacyFile = join(legacy, `${main.uid}.json`), legacyBytes = JSON.stringify({ 2026: { 11: { ...body(main.uid, 11), isUpdate: true } } });
  await writeFile(legacyFile, legacyBytes);
  const store = createProfileStore(location, { scopedOwner: owner });
  const filters: string[][] = [], reads: string[] = [];
  const instrumented = { ...store,
    async listCheckinProfiles(...args: Parameters<typeof store.listCheckinProfiles>) {
      filters.push([...(args[0] ?? [])]); const rows = await store.listCheckinProfiles(...args);
      return [...rows, { ...rows[0]!, qq: "42" }]; // Even an accidental foreign summary must not be followed.
    },
    async requestContexts(...args: Parameters<typeof store.requestContexts>) { reads.push(args[0]); return store.requestContexts(...args); },
  };
  const message = { scope: { adapter: "qqbot", instance: "fixture", account: "bot" }, conversation: { kind: "private" as const, id: "owner" },
    actor: "fixture-user", messageId: "request", parts: [] };
  const scope = issueScopedBusinessIdentity({ principal, storageOwnerKey: owner, realmKey: "a".repeat(64), authRevision: "fixture",
    protocolActor: message.actor, conversationKey: protocolConversationKey(message), dataRoot: root, store: instrumented,
    current: () => true, signal: new AbortController().signal, permissions });
  const archive = createGenshinMonthlyArchive(directory, legacy, lockFile, scope);
  const replies: string[] = [];
  const context = { message_type: "private", profileOwner: scope, protocolMessage: message, isMaster: false,
    reply: async (text: string) => { replies.push(text); return true; } };
  return { root, scope, archive, directory, context, replies, filters, reads, owner, foreign, foreignBytes, legacyFile, legacyBytes };
}

test("QQBot primogem task visits only the scoped owner's profiles, deduplicates roles and keeps finalized months", async () => {
  const f = await fixture();
  try {
    await f.archive.record({ qq: f.owner, accountId: "9001", uid: main.uid, region: main.region }, {
      year: 2026, finalized: true, fetchedAt: january - 1000,
      snapshot: { month: 11, primogems: 77, mora: 0, priorPrimogems: undefined, priorMora: undefined, sources: [] },
    }, f.scope.verify);
    const calls: [string, number][] = [];
    const client = createHoyoClient(async url => {
      const uid = url.searchParams.get("bind_uid")!, month = Number(url.searchParams.get("month")); calls.push([uid, month]);
      return Response.json({ retcode: 0, data: body(uid, month) });
    }, { profiles: f.scope.store, async exchange() { throw new Error("unexpected fixture login refresh"); } });
    const run = createGenshinMonthlyTask(f.scope.store, client, f.archive, f.scope.signal,
      { profileScope: f.scope, now: () => january, pause: async () => undefined });
    expect(await run(f.context)).toBe("已处理 2/2 个角色，0 个未完成。保存 5 个月，保留已有 1 个月，官方未返回数据 0 个月。");
    expect(f.filters).toEqual([[f.owner]]); expect(f.reads.every(owner => owner === f.owner)).toBe(true);
    expect(calls).toEqual([[main.uid, 12], [main.uid, 1], [channel.uid, 11], [channel.uid, 12], [channel.uid, 1]]);
    expect(f.replies).toHaveLength(1); expect(f.replies[0]).not.toMatch(/100000001|500000002|9001|9042/);
    const saved = await f.archive.read({ qq: f.owner, accountId: "9001", uid: main.uid, region: main.region });
    expect(saved.map(item => [item.year, item.snapshot.month, item.snapshot.primogems])).toEqual([[2027, 1, 11], [2026, 12, 11], [2026, 11, 77]]);
    expect(await readFile(f.foreign, "utf8")).toBe(f.foreignBytes); expect(await readFile(f.legacyFile, "utf8")).toBe(f.legacyBytes);
    expect(await Bun.file(join(f.directory, "42", main.uid + ".json")).exists()).toBe(false);
  } finally { f.scope.abort(); await rm(f.root, { recursive: true, force: true }); }
});

test("QQBot batch permission does not inherit numeric master, accept another actor or use a different/global profile store", async () => {
  const f = await fixture([]);
  try {
    let requests = 0;
    const client = createHoyoClient(async () => { requests++; throw new Error("must not request"); });
    const options = { profileScope: f.scope, now: () => january, pause: async () => undefined };
    const task = createGenshinMonthlyTask(f.scope.store, client, f.archive, f.scope.signal, options);
    expect(await task({ ...f.context, user_id: 42, isMaster: true, isBotMaster: () => true })).toMatch(/月账批处理权限/);
    expect(await task({ ...f.context, protocolMessage: { ...f.context.protocolMessage, actor: "other" } })).toBeUndefined();
    expect(await task({ ...f.context, profileOwner: { ...f.scope }, isMaster: true })).toBeUndefined();
    const mismatched = createGenshinMonthlyTask({ ...f.scope.store }, client, f.archive, f.scope.signal, options);
    expect(await mismatched(f.context)).toMatch(/月账批处理权限/);
    const global = createGenshinMonthlyTask(f.scope.store, client, f.archive, f.scope.signal, { now: () => january });
    expect(await global(f.context)).toMatch(/月账批处理权限/);
    expect(requests).toBe(0); expect(f.filters).toEqual([]); expect(f.replies).toEqual([]);
  } finally { f.scope.abort(); await rm(f.root, { recursive: true, force: true }); }
});

test("revocation during a scoped monthly request prevents archives and a success summary", async () => {
  const f = await fixture();
  try {
    let calls = 0;
    const client = createHoyoClient(async url => {
      calls++; f.scope.abort();
      return Response.json({ retcode: 0, data: body(url.searchParams.get("bind_uid")!, Number(url.searchParams.get("month"))) });
    }, { profiles: f.scope.store, async exchange() { throw new Error("unexpected fixture login refresh"); } });
    const run = createGenshinMonthlyTask(f.scope.store, client, f.archive, new AbortController().signal,
      { profileScope: f.scope, now: () => january, pause: async () => undefined });
    expect(await run(f.context)).toBeUndefined(); expect(calls).toBe(1);
    expect(await Bun.file(join(f.directory, f.owner, main.uid + ".json")).exists()).toBe(false);
    expect(f.replies).toHaveLength(1); expect(f.replies[0]).not.toContain("已处理");
  } finally { f.scope.abort(); await rm(f.root, { recursive: true, force: true }); }
});
