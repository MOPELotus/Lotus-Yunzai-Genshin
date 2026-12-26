import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import type { HoyoTransport } from "../../packages/hoyo-client/credentials.ts";
import { createGenshinMimoCommand, matchGenshinMimo } from "./mimo-command.ts";

const uid = "812345678", accountId = "4201", targetUid = "612345678";
function profile(id: number) {
  return { user: { qq: "42" }, profile: { id }, account: { stuid: accountId, stoken: "synthetic",
    cookie: `account_id=${accountId}; cookie_token=fixture`, current_uid: { gs: uid },
    game_roles: { gs: [{ uid, region: "os_asia", game_biz: "hk4e_global" }] } }, games: { os: {
    cookie: `account_id=${accountId}; cookie_token=fixture-passport`, verified_account_id: accountId,
    verified_realm: "SG", verified_activity_cookie: `ltuid=${accountId}; ltoken=fixture-activity`,
    current_uid: { gs: uid }, game_roles: { gs: [{ uid, region: "os_asia", game_biz: "hk4e_global" }] },
  } } };
}
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "lotus-mimo-"));
  await writeFile(join(directory, "42.yaml"), Bun.YAML.stringify(profile(1)));
  await writeFile(join(directory, "42-2.yaml"), Bun.YAML.stringify(profile(2)));
  return { directory, profiles: createProfileStore(directory), async close() { await rm(directory, { recursive: true, force: true }); } };
}
function fakeApi() {
  const api = { writes: 0, reads: 0, version: 12, boundUid: "0", boundRegion: "", missingRole: false, unknown: false,
    beforeRead: undefined as undefined | (() => Promise<void>),
    transport: undefined as unknown as HoyoTransport };
  api.transport = async (url, init) => {
    if (init.method === "POST") {
      api.writes++;
      if (api.unknown) throw new Error("fixture provider private error");
      return Response.json({ retcode: 0, data: {} });
    }
    api.reads++;
    await api.beforeRead?.();
    let data: unknown;
    if (url.pathname.endsWith("getAllRegions")) data = { list: [{ region: "os_usa", name: "America Server" }] };
    else if (url.pathname.endsWith("getUserGameRolesByLtoken")) data = { list: api.missingRole ? [] : [{
      game_uid: targetUid, region: "os_usa", game_biz: "hk4e_global", nickname: "fixture target",
    }] };
    else data = { act_list: [{ uid: api.boundUid, region: api.boundRegion, act_info: { version_id: api.version } }] };
    return Response.json({ retcode: 0, data });
  };
  return api;
}
const privateContext = () => ({ user_id: 42, message_type: "private", privateCredentialSignal: new AbortController().signal });
function codeFrom(value: unknown) {
  const code = /确认码：([a-f0-9]{12})/u.exec(String(value))?.[1];
  expect(code).toBeDefined();
  return code!;
}

test("MIMO grammar is anchored and binding requires explicit server and confirmation token", () => {
  expect(matchGenshinMimo("#原神MIMO")).toEqual({ kind: "status", profileId: 1 });
  expect(matchGenshinMimo("＃原神MIMO服务器 档案2")).toEqual({ kind: "servers", profileId: 2 });
  expect(matchGenshinMimo("#原神MIMO绑定 os_usa")).toEqual({ kind: "prepare", profileId: 1, region: "os_usa" });
  expect(matchGenshinMimo("#原神MIMO确认绑定 abcdef012345 档案2")).toEqual({ kind: "confirm", code: "abcdef012345", profileId: 2 });
  for (const input of ["#原神MIMO绑定 612345678", "#原神MIMO绑定 os_asia extra", "#原神MIMO确认绑定", "#原神MIMO确认绑定 abc",
    "别人 #原神MIMO", "#原神MIMO绑定 https://fixture.invalid", "#原神MIMO领奖", "#原神MIMO兑换"]) expect(matchGenshinMimo(input)).toBeUndefined();
});

test("prepare and confirm use the same owner session, profile and unchanged account; profiles are never rewritten", async () => {
  const f = await fixture(), api = fakeApi(), context = privateContext();
  try {
    const before = await readFile(join(f.directory, "42.yaml"));
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport });
    const query = (message: string, ctx = context) => run(matchGenshinMimo(message)!, ctx);
    expect(await query("#原神MIMO")).toContain("12");
    expect(await query("#原神MIMO服务器")).toContain("os_usa");
    const prepared = await query("#原神MIMO绑定 os_usa");
    expect(prepared).toContain(targetUid);
    const code = codeFrom(prepared);
    expect(api.writes).toBe(0);
    expect(await query(`#原神MIMO确认绑定 ${code}`, privateContext())).toContain("确认码无效");
    expect(await query(`#原神MIMO确认绑定 ${code} 档案2`)).toContain("确认码无效");
    expect(api.writes).toBe(0);
    expect(await query(`#原神MIMO确认绑定 ${code}`)).toContain("已成功");
    expect(api.writes).toBe(1);
    expect(await query(`#原神MIMO确认绑定 ${code}`)).toContain("确认码无效");
    expect(api.writes).toBe(1);
    expect(await readFile(join(f.directory, "42.yaml"))).toEqual(before);
    expect((await f.profiles.savedRole("42", 1, "gs")).uid).toBe(uid);
  } finally { await f.close(); }
});

test("group, delegated and missing private sessions cannot read account state or create confirmation", async () => {
  const f = await fixture(), api = fakeApi();
  try {
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport });
    for (const context of [{ user_id: 42, message_type: "group" }, { user_id: 42, message_type: "private" },
      { ...privateContext(), isDelegated: true }, { ...privateContext(), profileOwner: {} as never }]) {
      expect(await run(matchGenshinMimo("#原神MIMO绑定 os_usa")!, context)).toContain("本人");
    }
    expect(api.reads).toBe(0);
    expect(api.writes).toBe(0);
    expect(await run(matchGenshinMimo("#原神MIMO帮助")!, {})).toBe("https://www.lotusshared.cn/yunzai/");
  } finally { await f.close(); }
});

test("a mixed profile reads its verified overseas account while preserving the ordinary selected domestic role", async () => {
  const f = await fixture(), api = fakeApi(), context = privateContext();
  try {
    const mixed = profile(1);
    mixed.account.current_uid.gs = "100123456";
    mixed.account.game_roles.gs = [{ uid: "100123456", region: "cn_gf01", game_biz: "hk4e_cn" }];
    await writeFile(join(f.directory, "42.yaml"), Bun.YAML.stringify(mixed));
    const before = await readFile(join(f.directory, "42.yaml"));
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport });
    expect(await run(matchGenshinMimo("#原神MIMO")!, context)).toContain("12");
    const prepared = await run(matchGenshinMimo("#原神MIMO绑定 os_usa")!, context);
    expect(prepared).toContain(targetUid);
    expect(codeFrom(prepared)).toHaveLength(12);
    expect((await f.profiles.savedRole("42", 1, "gs")).uid).toBe("100123456");
    expect(await readFile(join(f.directory, "42.yaml"))).toEqual(before);
    expect(api.writes).toBe(0);
  } finally { await f.close(); }
});

test("confirmation expires after five minutes and profile revision changes cancel the pending write", async () => {
  const f = await fixture(), api = fakeApi(), context = privateContext();
  let clock = 1000;
  try {
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport, now: () => clock });
    const query = (message: string) => run(matchGenshinMimo(message)!, context);
    const expired = codeFrom(await query("#原神MIMO绑定 os_usa"));
    clock += 5 * 60_000;
    expect(await query(`#原神MIMO确认绑定 ${expired}`)).toContain("确认码无效");
    const stale = codeFrom(await query("#原神MIMO绑定 os_usa"));
    await writeFile(join(f.directory, "42.yaml"), Bun.YAML.stringify({ ...profile(1), fixture_revision: "changed" }));
    expect(await query(`#原神MIMO确认绑定 ${stale}`)).toContain("发生变化");
    expect(api.writes).toBe(0);
  } finally { await f.close(); }
});

test("fresh activity changes cancel binding and an already-bound account never creates a confirmation", async () => {
  const f = await fixture(), api = fakeApi(), context = privateContext();
  try {
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport });
    const query = (message: string) => run(matchGenshinMimo(message)!, context);
    const code = codeFrom(await query("#原神MIMO绑定 os_usa"));
    api.version = 13;
    expect(await query(`#原神MIMO确认绑定 ${code}`)).toContain("发生变化");
    api.boundUid = targetUid; api.boundRegion = "os_usa";
    expect(await query("#原神MIMO绑定 os_usa")).toContain("无需重复");
    api.boundUid = "612345679";
    expect(await query("#原神MIMO绑定 os_usa")).toContain("不提供覆盖");
    api.boundUid = "0"; api.boundRegion = ""; api.missingRole = true;
    expect(await query("#原神MIMO绑定 os_usa")).toContain("未查询到");
    expect(api.writes).toBe(0);
  } finally { await f.close(); }
});

test("busy calls preserve the first operation lock until its pending read completes", async () => {
  const f = await fixture(), api = fakeApi(), context = privateContext();
  let release!: () => void, entered!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { entered = resolve; });
  api.beforeRead = async () => { entered(); await held; };
  try {
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport });
    const query = () => run(matchGenshinMimo("#原神MIMO")!, context);
    const first = query();
    await started;
    expect(await query()).toContain("进行中");
    expect(await run(matchGenshinMimo("#原神MIMO 档案2")!, context)).toContain("进行中");
    expect(await query()).toContain("进行中");
    expect(api.reads).toBe(1);
    release();
    expect(await first).toContain("12");
    expect(await query()).toContain("12");
    expect(api.reads).toBe(2);
  } finally { release(); await f.close(); }
});

test("a failed write consumes its confirmation and returns an explicit unknown outcome", async () => {
  const f = await fixture(), api = fakeApi(), context = privateContext();
  api.unknown = true;
  try {
    const run = createGenshinMimoCommand(f.profiles, new AbortController().signal, { transport: api.transport });
    const query = (message: string) => run(matchGenshinMimo(message)!, context);
    const code = codeFrom(await query("#原神MIMO绑定 os_usa"));
    expect(await query(`#原神MIMO确认绑定 ${code}`)).toContain("网络结果不明");
    expect(await query(`#原神MIMO确认绑定 ${code}`)).toContain("确认码无效");
    expect(api.writes).toBe(1);
  } finally { await f.close(); }
});
