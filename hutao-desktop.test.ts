import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHutaoDesktopAuthorization, createHutaoDesktopClient, HutaoDesktopError,
  parseHutaoDesktopCallback, validateHutaoDesktopRegistration, type HutaoDesktopFetch } from "./hutao-desktop-client.ts";
import { createHutaoDesktopSessions, createHutaoDesktopSessionStore, type HutaoDesktopSessionStore } from "./hutao-desktop-session.ts";
import { createHutaoDesktopSync, HutaoDesktopPartialUploadError } from "./hutao-desktop-sync.ts";
import { createHutaoDesktopCommand, isHutaoDesktopCallbackMessage, matchHutaoDesktopCommand } from "./hutao-desktop-command.ts";
import { mergeGenshinGachaHistory } from "./gacha-history.ts";
import { createProfileStore } from "@lotus-yunzai/account";
import { createGenshinGachaHistoryStore } from "./gacha-store.ts";
import { lockFile } from "../../lib/file-lock.ts";

const registration = { clientId: "1720a841-5651-41a1-847c-ff7ddaf7bc0a", redirectUri: "lotusyunzai://oauth/hutao/callback" };
const noVerify = async () => {};
const tokens = (access = "access-fixture", refresh = "refresh-fixture") => ({ access_token: access, refresh_token: refresh,
  token_type: "Bearer", expires_in: 60, scope: "identity profile gacha.read gacha.upload" });
const json = (body: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(body),
  { status, headers: { "content-type": "application/json", ...headers } });
function memoryStore() {
  let current: any = { version: 1, generation: "00000000-0000-0000-0000-000000000000", session: null };
  const changes: any[] = [];
  const store: HutaoDesktopSessionStore = {
    async read() { return structuredClone(current); },
    async change(_owner, _id, verify, prepare) { await verify(); const next = prepare(structuredClone(current));
      current = structuredClone(next.state); changes.push(current); return next.result; },
  };
  return { store, changes, read: () => current };
}
async function authorized(request: HutaoDesktopFetch, clock = { now: 1_000_000 }) {
  const memory = memoryStore();
  const client = createHutaoDesktopClient(registration, request);
  const sessions = createHutaoDesktopSessions(client, memory.store, new AbortController().signal, () => clock.now);
  const url = new URL(sessions.begin("42", 1, "private-session", "account:100000001"));
  await sessions.complete("42", 1, "private-session", "account:100000001",
    `${registration.redirectUri}?state=${url.searchParams.get("state")}&code=code-fixture`, noVerify);
  return { ...memory, client, sessions, clock };
}
const cloudRow = (Id = "9007199254740993123") => ({ Id, ItemId: 10000002, GachaType: 400, QueryType: 301,
  Time: "2026-12-26T01:02:03Z" });
const resolve = async () => () => ({ itemId: "10000002", name: "fixture", itemType: "角色" as const, rank: 5 as const });
const target = { owner: "42", profileId: 1, uid: "100000001", identity: "account:100000001", verify: noVerify };

test("desktop OAuth requires a separately registered UUID client and constructs PKCE", () => {
  for (const clientId of ["bb01793b-96b1-41e1-b665-0fe282aa91dc", "BB01793B-96B1-41E1-B665-0FE282AA91DC",
    "lotus-test-client", "00000000-0000-0000-0000-000000000000", "1720a841565141a1847cff7ddaf7bc0a"]) {
    expect(() => validateHutaoDesktopRegistration({ ...registration, clientId })).toThrow();
  }
  for (const redirectUri of ["http://example.org/callback", "https://example.org/callback", "https://example.org/cb?other=x", "https://name:password@example.org/cb"]) {
    expect(() => validateHutaoDesktopRegistration({ ...registration, redirectUri })).toThrow();
  }
  const auth = createHutaoDesktopAuthorization(registration), url = new URL(auth.url);
  expect(url.origin).toBe("https://homa.snapgenshin.cn");
  expect(url.searchParams.get("code_challenge")).toBe(createHash("sha256").update(auth.verifier).digest("base64url"));
  expect(url.searchParams.get("scope")).not.toContain("gacha.delete");
  expect(auth.url).not.toContain(auth.verifier);
});

test("registered redirect configuration accepts custom schemes and canonical HTTP loopback IPs", () => {
  const redirects = [registration.redirectUri, "cn.lotus.yunzai:/oauth/hutao/callback",
    "http://127.0.0.1:42817/oauth/hutao/callback", "http://[::1]:42817/oauth/hutao/callback"];
  for (const redirectUri of redirects) {
    expect(validateHutaoDesktopRegistration({ ...registration, redirectUri })).toEqual({ ...registration, redirectUri });
    const authorization = createHutaoDesktopAuthorization({ ...registration, redirectUri });
    expect(new URL(authorization.url).searchParams.get("redirect_uri")).toBe(redirectUri);
    expect(parseHutaoDesktopCallback(`${redirectUri}?state=fixture&code=fixture-code`, redirectUri, "fixture")).toBe("fixture-code");
  }
});

test("registered redirect validation rejects hostname resolution, IP aliases, unsafe schemes and ambiguous URIs", () => {
  for (const redirectUri of [
    "http://localhost:42817/callback", "http://localhost.localdomain:42817/callback", "http://example.org:42817/callback",
    "http://127.1:42817/callback", "http://2130706433:42817/callback", "http://0x7f000001:42817/callback",
    "http://127.000.000.001:42817/callback", "http://0.0.0.0:42817/callback", "http://[::]:42817/callback",
    "http://[::ffff:127.0.0.1]:42817/callback", "http://127.0.0.1:0/callback", "http://127.0.0.1:65536/callback",
    "http://name:password@127.0.0.1:42817/callback", "http://127.0.0.1:42817/callback?", "http://[::1]:42817/callback#",
    "https://127.0.0.1:42817/callback", "file:///oauth/callback", "javascript:/oauth/callback", "data:/oauth/callback",
    "blob:/oauth/callback", "about:/oauth/callback", "mailto:/oauth/callback", "ftp://127.0.0.1/callback",
    "lotusyunzai:opaque-callback", "lotusyunzai:///oauth/callback", "lotusyunzai://name:password@oauth/callback",
    "lotusyunzai://oauth:42817/callback", "lotusyunzai://oauth/callback?", "lotusyunzai://oauth/callback#",
    "lotusyunzai://oauth/callback?other=fixture", "lotusyunzai://oauth/../callback", "lotusyunzai://oauth/callback\n",
  ]) expect(() => validateHutaoDesktopRegistration({ ...registration, redirectUri })).toThrow(HutaoDesktopError);
});

test("loopback callbacks match the configured IP, port and path exactly", () => {
  const redirect = "http://127.0.0.1:42817/oauth/hutao/callback";
  for (const other of ["http://127.0.0.1:42818/oauth/hutao/callback", "http://[::1]:42817/oauth/hutao/callback",
    "http://127.0.0.1:42817/oauth/hutao/other", "http://localhost:42817/oauth/hutao/callback"]) {
    expect(() => parseHutaoDesktopCallback(`${other}?state=fixture&code=fixture-code`, redirect, "fixture")).toThrow(HutaoDesktopError);
  }
  expect(() => parseHutaoDesktopCallback(`${redirect}?state=fixture&state=fixture&code=x`, redirect, "fixture")).toThrow();
  expect(() => parseHutaoDesktopCallback(`${redirect}?state=wrong&code=x`, redirect, "fixture")).toThrow();
});

test("callback rejects mismatched, repeated and fragment parameters", () => {
  const base = `${registration.redirectUri}?state=fixture`;
  expect(parseHutaoDesktopCallback(`${base}&code=fixture-code`, registration.redirectUri, "fixture")).toBe("fixture-code");
  for (const raw of [`${base}&code=x#fragment`, `${base}&code=x&code=y`, `${base}&state=fixture&code=x`,
    `${registration.redirectUri}/other?state=fixture&code=x`, `${base}&code=x&error=denied`]) {
    expect(() => parseHutaoDesktopCallback(raw, registration.redirectUri, "fixture")).toThrow(HutaoDesktopError);
  }
  expect(() => parseHutaoDesktopCallback(`${base}&code=x`, registration.redirectUri, "different")).toThrow();
});

test("one-use authorization is bound to private session and wrong state does not consume it", async () => {
  let calls = 0;
  const request: HutaoDesktopFetch = async (url, init) => { calls++; expect(init.redirect).toBe("error");
    return url.endsWith("/token") ? json(tokens()) : json({ sub: "subject-fixture" }); };
  const memory = memoryStore(), client = createHutaoDesktopClient(registration, request);
  const sessions = createHutaoDesktopSessions(client, memory.store, new AbortController().signal);
  const url = new URL(sessions.begin("42", 1, "private", "account"));
  await expect(sessions.complete("42", 1, "private", "account", `${registration.redirectUri}?state=wrong&code=x`, noVerify)).rejects.toMatchObject({ code: "callback" });
  expect(calls).toBe(0);
  const raw = `${registration.redirectUri}?state=${url.searchParams.get("state")}&code=x`;
  await sessions.complete("42", 1, "private", "account", raw, noVerify);
  await expect(sessions.complete("42", 1, "private", "account", raw, noVerify)).rejects.toMatchObject({ code: "callback" });
  expect(calls).toBe(2);
});

test("rotating refresh is durably removed before send and ambiguous failures never restore it", async () => {
  let inspect: (() => unknown) | undefined, tokenCalls = 0;
  const result = await authorized(async (url) => {
    if (url.endsWith("/token")) {
      tokenCalls++;
      if (tokenCalls > 1) { expect(inspect?.()).toBeNull(); throw new Error("access-fixture refresh-fixture sensitive network error"); }
      return json(tokens());
    }
    return json({ sub: "subject-fixture" });
  });
  inspect = () => result.read().session.refreshToken;
  result.clock.now += 50_000;
  await expect(result.sessions.run("42", 1, target.identity, noVerify, async request => request(async () => 1))).rejects.toMatchObject({ code: "reauthorize" });
  expect(result.read().session.refreshToken).toBeNull();
  await expect(result.sessions.run("42", 1, target.identity, noVerify, async request => request(async () => 1))).rejects.toMatchObject({ code: "reauthorize" });
  expect(tokenCalls).toBe(2);
});

test("explicit slow_down alone restores refresh token with a retry deadline", async () => {
  let tokenCalls = 0;
  const result = await authorized(async url => {
    if (url.endsWith("/token")) return ++tokenCalls === 1 ? json(tokens()) : json({ error: "slow_down" }, 429, { "retry-after": "120" });
    return json({ sub: "subject-fixture" });
  });
  result.clock.now += 50_000;
  const run = () => result.sessions.run("42", 1, target.identity, noVerify, async request => request(async () => 1));
  await expect(run()).rejects.toMatchObject({ code: "rate-limit", seconds: 120 });
  expect(result.read().session.refreshToken).toBe("refresh-fixture");
  await expect(run()).rejects.toMatchObject({ code: "rate-limit", seconds: 120 });
  expect(tokenCalls).toBe(2);
});

test("token rotation validates the same account before making the next resource call", async () => {
  let tokenCalls = 0, meCalls = 0;
  const result = await authorized(async url => {
    if (url.endsWith("/token")) return json(++tokenCalls === 1 ? tokens() : tokens("next-access", "next-refresh"));
    return json({ sub: ++meCalls === 1 ? "subject-fixture" : "different-subject" });
  });
  result.clock.now += 50_000;
  let calls = 0;
  await expect(result.sessions.run("42", 1, target.identity, noVerify, async request => request(async () => ++calls))).rejects.toMatchObject({ code: "changed" });
  expect(calls).toBe(0);
  expect(result.read().session.refreshToken).toBeNull();
});

test("local logout invalidates an in-flight request before it can publish its result", async () => {
  const result = await authorized(async url => url.endsWith("/token") ? json(tokens()) : json({ sub: "subject-fixture" }));
  let release: (() => void) | undefined;
  const started = Promise.withResolvers<void>();
  const running = result.sessions.run("42", 1, target.identity, noVerify, async request => request(async () => {
    started.resolve(); await new Promise<void>(resolve => { release = resolve; }); return "private-result";
  }));
  await started.promise;
  await result.sessions.logout("42", 1, noVerify);
  release!();
  await expect(running).rejects.toMatchObject({ code: "changed" });
  expect(result.read().session).toBeNull();
});

test("download preserves decimal IDs, converts UTC to canonical archive time and merges once", async () => {
  const result = await authorized(async url => url.endsWith("/token") ? json(tokens()) : url.endsWith("/me") ?
    json({ sub: "subject-fixture" }) : json({ Items: [cloudRow()], NextBeforeId: null }));
  let snapshot: any, writes = 0;
  const history: any = { async merge(_who: unknown, value: unknown, verify: () => Promise<void>) { await verify(); snapshot = value; writes++;
    return mergeGenshinGachaHistory({}, snapshot); } };
  const sync = createHutaoDesktopSync(result.client, result.sessions, history, resolve);
  expect(await sync.download(target)).toEqual({ uid: "100000001", added: 1, total: 1 });
  expect(writes).toBe(1);
  const row = snapshot.pools.find((pool: any) => pool.type === 301).records[0];
  expect(row.id).toBe("9007199254740993123");
  expect(row.time).toBe("2026-12-26 09:02:03");
  expect(row.gacha_type).toBe("400");
});

test("malformed pagination or unresolved items leave archive untouched", async () => {
  for (const malformed of ["cursor", "metadata"]) {
    const result = await authorized(async url => url.endsWith("/token") ? json(tokens()) : url.endsWith("/me") ?
      json({ sub: "subject-fixture" }) : json({ Items: [cloudRow()], NextBeforeId: malformed === "cursor" ? "9999999999999999999" : null }));
    let writes = 0;
    const sync = createHutaoDesktopSync(result.client, result.sessions, { async merge() { writes++; throw Error(); } } as any,
      malformed === "metadata" ? async () => () => undefined : resolve);
    await expect(sync.download(target)).rejects.toBeDefined();
    expect(writes).toBe(0);
  }
});

test("upload checks eligibility and batches only validated current UID records", async () => {
  const uploads: any[] = [];
  const result = await authorized(async (url, init) => {
    if (url.endsWith("/token")) return json(tokens());
    if (url.endsWith("/me")) return json({ sub: "subject-fixture" });
    if (url.endsWith("/upload-status")) return json({ canUpload: true });
    const upload = JSON.parse(String(init.body)); uploads.push(upload); return json({ saveCount: upload.Items.length });
  });
  const rows = Array.from({ length: 5001 }, (_, i) => ({ id: String(10000 + i), uid: target.uid, gacha_type: "301", item_id: "10000002",
    uigf_gacha_type: "301", name: "fixture", item_type: "角色", rank_type: "5", time: "2026-12-26 09:02:03", lang: "zh-cn" }));
  const sync = createHutaoDesktopSync(result.client, result.sessions, { async read() { return { 301: rows }; } } as any, resolve);
  expect(await sync.upload(target)).toEqual({ uid: target.uid, sent: 5001, saved: 5001 });
  expect(uploads.map(upload => upload.Items.length)).toEqual([5000, 1]);
  expect(uploads.every(upload => upload.Uid === target.uid)).toBe(true);
  expect(uploads[0].Items[0].Time).toBe("2026-12-26T09:02:03+08:00");
});

test("interrupted multi-batch upload reports only confirmed counts and never replays a failed batch", async () => {
  let uploads = 0;
  const result = await authorized(async (url, init) => {
    if (url.endsWith("/token")) return json(tokens());
    if (url.endsWith("/me")) return json({ sub: "subject-fixture" });
    if (url.endsWith("/upload-status")) return json({ canUpload: true });
    if (++uploads === 2) throw Error("ambiguous fixture network failure");
    return json({ saveCount: JSON.parse(String(init.body)).Items.length });
  });
  const rows = Array.from({ length: 5001 }, (_, i) => ({ id: String(10000 + i), uid: target.uid, gacha_type: "301", item_id: "10000002",
    uigf_gacha_type: "301", name: "fixture", item_type: "角色", rank_type: "5", time: "2026-12-26 09:02:03", lang: "zh-cn" }));
  const sync = createHutaoDesktopSync(result.client, result.sessions, { async read() { return { 301: rows }; } } as any, resolve);
  try { await sync.upload(target); throw Error("expected failure"); }
  catch (error) { expect(error).toBeInstanceOf(HutaoDesktopPartialUploadError); expect(error).toMatchObject({ saved: 5000, sent: 5000, total: 5001 }); }
  expect(uploads).toBe(2);
});

test("resource errors never propagate service bodies or token values", async () => {
  const client = createHutaoDesktopClient(registration, async () => json({ error: "access-fixture secret-body" }, 500));
  try { await client.entries("access-fixture"); throw Error("expected failure"); }
  catch (error) { expect(error).toBeInstanceOf(HutaoDesktopError); expect(String(error)).not.toContain("access-fixture"); expect(String(error)).not.toContain("secret-body"); }
  const invalid = createHutaoDesktopClient(registration, async () => json({ Items: [cloudRow("123")], NextBeforeId: null, unused: "x".repeat(8 * 1024 * 1024) }));
  await expect(invalid.records("access-fixture", target.uid)).rejects.toMatchObject({ code: "invalid" });
});

test("session archive persists private credentials with private file permissions and local logout tombstone", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-hutao-desktop-"));
  try {
    const store = createHutaoDesktopSessionStore(directory, async () => ({ close() {} }));
    await store.change("42", 1, noVerify, () => ({ state: { version: 1, generation: "11111111-1111-1111-1111-111111111111", session: null }, result: 1 }));
    const path = join(directory, "42", "1.json");
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(path, "utf8")).session).toBeNull();
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("commands recognize protected malformed callbacks and reject delegation before touching profiles", async () => {
  expect(matchHutaoDesktopCommand("#原神胡桃云上传 档案2")).toEqual({ kind: "upload", profileId: 2 });
  expect(isHutaoDesktopCallbackMessage("＃原神胡桃云回调 broken-secret")).toBe(true);
  expect(matchHutaoDesktopCommand("#原神胡桃云回调")).toEqual({ kind: "invalid-callback", profileId: 1 });
  let reads = 0;
  const profiles: any = { async requestContext() { reads++; throw Error("should not read"); } };
  const command = createHutaoDesktopCommand(profiles, {} as any, new AbortController().signal,
    { lockFile: async () => ({ close() {} }), registration });
  await command({ kind: "authorize", profileId: 1 }, { user_id: 42, message_type: "private", isDelegated: true,
    privateCredentialSignal: new AbortController().signal });
  expect(reads).toBe(0);
});

test("private command flow uses real profile/session/gacha archives and rejects another conversation or changed profile", async () => {
  const root = await mkdtemp(join(tmpdir(), "lotus-hutao-command-"));
  const uid = "100000001", second = "100000002", accountId = "900123456";
  const profile = (selected: string) => Bun.YAML.stringify({ user: { qq: "42" }, profile: { id: 1 },
    account: { stuid: accountId, stoken: "synthetic", cookie: `account_id=${accountId};cookie_token=fixture;ltuid=${accountId};ltoken=fixture`,
      current_uid: { gs: selected }, game_roles: { gs: [uid, second].map(uid => ({ uid, region: "cn_gf01", game_biz: "hk4e_cn" })) } } });
  try {
    await writeFile(join(root, "42.yaml"), profile(uid));
    const history = createGenshinGachaHistoryStore(join(root, "gacha"), lockFile);
    let tokenCalls = 0;
    const run = createHutaoDesktopCommand(createProfileStore(root), history, new AbortController().signal, {
      lockFile, directory: join(root, "sessions"), registration, resolveItems: resolve,
      async fetch(url) {
        if (url.endsWith("/token")) { tokenCalls++; return json(tokens()); }
        if (url.endsWith("/me")) return json({ sub: "subject-fixture" });
        return json({ Items: [cloudRow()], NextBeforeId: null });
      },
    });
    const connection = new AbortController().signal;
    const context = { user_id: 42, message_type: "private", privateCredentialSignal: connection };
    const command = (raw: string, ctx = context) => run(matchHutaoDesktopCommand(raw)!, ctx);
    async function begin() {
      const output = await command("#原神胡桃云授权");
      expect(output).toContain("授权");
      expect(output).toContain("档案1");
      const url = new URL(output!.match(/https:\/\/homa\.snapgenshin\.cn\/\S+/u)![0]);
      return `#原神胡桃云回调 ${registration.redirectUri}?state=${url.searchParams.get("state")}&code=code-fixture`;
    }
    const wrongConversation = await begin();
    expect(await command(wrongConversation, { ...context, privateCredentialSignal: new AbortController().signal })).toContain("回调");
    expect(tokenCalls).toBe(0);
    const staleProfile = await begin();
    await writeFile(join(root, "42.yaml"), profile(second));
    expect(await command(staleProfile)).toContain("回调");
    expect(tokenCalls).toBe(0);
    const callback = await begin();
    expect(await command(callback)).toContain("已完成胡桃云桌面授权");
    const downloaded = await command("#原神胡桃云下载");
    expect(downloaded).toContain(second);
    expect(downloaded).toContain("新增 1 条");
    expect((await history.read("42", second))[301]).toHaveLength(1);
    for (const secret of ["access-fixture", "refresh-fixture", "subject-fixture"]) expect(downloaded).not.toContain(secret);
    expect(await command("#原神胡桃云退出")).toContain("已清除本地");
    expect(JSON.parse(await readFile(join(root, "sessions", "42", "1.json"), "utf8")).session).toBeNull();
  } finally { await rm(root, { recursive: true, force: true }); }
});
