import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import { readGenshinTeamDamage, type TeamDamagePayload } from "@lotus-yunzai/hoyo-client";
import { ImageSizeLimitError } from "@lotus-yunzai/skia";
import { lockFile } from "../../../lib/file-lock.ts";
import type { ReplyOptions } from "../../../lib/messages.ts";
import { readTeamPanelProperties } from "./damage.ts";
import { characterDamageRules } from "./miao/damage/character-rules.ts";
import { readPanel, type PanelSnapshot } from "./model.ts";
import { createGenshinPanelArchive } from "./panel.ts";
import { parseTeamDamage, selectTeam } from "./team-damage-command.ts";
import { buildTeamDamagePayload, parseTeamDamageResult, teamDamageServer } from "./team-damage-model.ts";
import { createTeamDamageQuery } from "./team-damage.ts";
import { renderTeamDamage, teamDamagePages } from "./team-damage-card.ts";
import type { PanelTheme } from "./theme.ts";
import { syntheticNationalAvatars, syntheticNationalTheme } from "./team-gcsim/synthetic-national.fixture.ts";
import { runGcsim } from "./team-gcsim/runtime.ts";

const uid = "100000001", otherUid = "100000002", furina = 10000089;
const context = { user_id: 42, message_type: "group", reply: () => true };
const profile = (selected = uid, account = "900000001") => Bun.YAML.stringify({ user: { qq: "42" }, profile: { id: 3 },
  account: { ltuid: account, stuid: account, stoken: "private-seed",
    cookie: `account_id=${account};cookie_token=private-cookie;ltuid=${account};ltoken=fixture`,
    game_roles: { gs: [uid, otherUid].map(uid => ({ uid, region: "cn_gf01", game_biz: "hk4e_cn" })) },
    current_uid: { gs: selected } } });
const character = { name: "芙宁娜", elem: "hydro", weapon: "sword", talentCons: { e: 5, q: 3 },
  attr: { keys: ["hpBase", "atkBase", "defBase", "cpct"], details: { "80+": [9000, 200, 500, 12], "90": [10000, 250, 600, 19.2] } } };
const theme: PanelTheme = { characters: { [furina]: character }, artifacts: new Map(), artifactSets: new Map([["宗室之花", "昔日宗室之仪"]]),
  async picture() { return undefined; },
  async metadata(_game, category) {
    return category === "character" ? character : { name: "无锋剑", attr: { atk: { "80+": 200, "90": 300 } } };
  },
};
const stored = { uid, _profile: 100, internal: "should stay private", avatars: { [furina]: {
  id: furina, name: "芙宁娜", elem: "hydro", level: 90, promote: 6, cons: 3, _source: "enka",
  weapon: { name: "无锋剑", promote: 6, level: 90, affix: 1 }, talent: { a: 5, e: 8, q: 10 },
  artis: { 1: { name: "宗室之花", set: "昔日宗室之仪", mainId: 10001, level: 20, star: 5, attrIds: [501201, 501223] } },
} } };
const result = { uid, zdl_tips0: "你的队伍24秒内造成总伤害20.8W，DPS为:8667", zdl_result: 8667, zdl_tips2: "良好",
  chart_data: [{ name: "芙宁娜\n20.8W" }], role_list: [{ role: "芙宁娜" }], combo_intro: "芙宁娜 E,芙宁娜 Q",
  advice: [{ content: "1.5s FURINA-Q，伤害:100000,暴击:108000" }], buff: [{ content: "1.5s 气氛值-伤害提高" }] };

test("original team aliases, adjacent profile and same-role UID syntax, with distinct game routing", () => {
  expect(parseTeamDamage("#队伍伤害详情3神鹤万心")).toMatchObject({ profileId: 3, detail: true, tokens: ["神鹤万心"] });
  expect(parseTeamDamage("#队伍伤害 3")).toMatchObject({ profileId: 3, tokens: [] });
  expect(parseTeamDamage(`#原神队伍伤害过程 ${uid} 芙芙 档案3`)).toMatchObject({ profileId: 3, detail: true, uid, tokens: ["芙芙"] });
  expect(parseTeamDamage("#队伍伤害 芙芙lv90")).toMatchObject({ profileId: 1, tokens: ["芙芙lv90"] });
  expect(parseTeamDamage("#队伍伤害全图芙芙2")).toMatchObject({ detail: true, profileId: 2 });
  expect(parseTeamDamage("#队伍伤害 芙芙\n绫华")).toMatchObject({ tokens: ["芙芙", "绫华"] });
  expect(() => parseTeamDamage("#队伍伤害256神鹤万心")).toThrow(/1 到 255/);
  expect(parseTeamDamage("#星铁队伍伤害")).toBeUndefined();
  const snapshot = readPanel(uid, stored, theme)!;
  expect(selectTeam([], snapshot).map(avatar => avatar.id)).toEqual([furina]);
  expect(selectTeam([], { ...snapshot, avatars: { ...snapshot.avatars,
    10000042: { ...snapshot.avatars[furina]!, id: 10000042, name: "刻晴", talent: {} } } }).map(avatar => avatar.id)).toEqual([furina]);
  const aliases = new Map([["枫丹茶会的水神", "芙宁娜"]]);
  expect(selectTeam(["枫丹茶会的水神"], snapshot, aliases).map(avatar => avatar.id)).toEqual([furina]);
  expect(() => selectTeam(["芙芙", "枫丹茶会的水神"], snapshot, aliases)).toThrow("只能");
  expect(() => selectTeam(["枫丹茶会的水神万叶"], snapshot, aliases)).toThrow("枫原万叶 的面板");
  expect(() => selectTeam(["芙芙旅行者"], snapshot)).toThrow(/旅行者暂不支持/);
  expect(() => selectTeam(["芙芙万叶"], snapshot)).toThrow(/枫原万叶 的面板/);
  const lineup: PanelSnapshot = { ...snapshot, avatars: Object.fromEntries(
    [[10000002, "神里绫华"], [10000063, "申鹤"], [10000047, "枫原万叶"], [10000054, "珊瑚宫心海"]].map(([id, name]) =>
      [id, { ...snapshot.avatars[furina]!, id, name }])) };
  expect(selectTeam(["神鹤"], lineup).map(avatar => avatar.name)).toEqual(["神里绫华", "申鹤", "枫原万叶", "珊瑚宫心海"]);
  expect(teamDamageServer("500000001", "cn_qd01")).toBe("cn_qd01");
  expect(teamDamageServer("800000001", "os_asia")).toBe("asia");
  expect(teamDamageServer("800000001", "cn_gf01")).toBeUndefined();
});

test("fixed provider carries the explicit projection, never follows redirects, guards timeout and result shape", async () => {
  const request: TeamDamagePayload = { uid, server: "cn_gf01", role_data: [] };
  const transport = async (url: URL, options?: RequestInit) => {
    expect(url.href).toBe("https://api.lelaer.com/ys/getTeamResult.php");
    expect(options).toMatchObject({ method: "POST", redirect: "error", credentials: "omit" });
    const headers = new Headers(options?.headers);
    expect(headers.has("Cookie")).toBe(false);
    expect(headers.has("Authorization")).toBe(false);
    expect(JSON.parse(String(options?.body))).toEqual(request);
    return Response.json({ code: 200, result });
  };
  expect(await readGenshinTeamDamage(request, {}, transport)).toEqual(result);
  const expired = readGenshinTeamDamage(request, { timeoutMs: 7 }, async (_url, options) => {
    const signal = options?.signal;
    return new Promise<Response>((_resolve, reject) => signal?.addEventListener("abort", () => reject(signal.reason), { once: true }));
  });
  await expect(expired).rejects.toThrow("计算超时");
  for (const reply of [new Response("", { status: 302 }), Response.json({ code: 500, info: "raw provider error" }),
    Response.json({ code: 200, result: [] }),
    Response.json({ code: 200, result: { ...result, uid: otherUid } }),
    new Response("{}", { headers: { "Content-Length": "8000000" } })]) {
    await expect(readGenshinTeamDamage(request, {}, async () => reply)).rejects.toThrow();
  }
});

test("official totals preserve old units, only current team is returned and detail rows paginate without loss", () => {
  const members = [{ id: furina, name: "芙宁娜", level: 90, cons: 3, weapon: "无锋剑", weaponLevel: 90, weaponAffix: 1, stats: [] }];
  const known = parseTeamDamageResult(result, members);
  expect(known).toMatchObject({ total: 208000, seconds: 24, dps: "8667", rank: "良好",
    timeline: [{ time: "1.5", action: "FURINA-Q", values: "100000 / 108000" }],
    buffs: [{ time: "1.5", name: "气氛值", detail: "伤害提高" }] });
  expect(known.contributions).toEqual([{ name: "芙宁娜", value: 208000 }]);
  expect(() => parseTeamDamageResult({ ...result, chart_data: [{ name: "胡桃\n1W" }] }, members)).toThrow(/无效/);
  expect(() => parseTeamDamageResult({ zdl_result: "拒绝" }, members)).toThrow(/没有返回/);
  const sections = { ...known, timeline: Array(29).fill(known.timeline[0]), buffs: Array(29).fill(known.buffs[0]) };
  const pages = teamDamagePages({ uid, profileId: 3, members, result: sections, detail: true });
  expect(pages.map(({ timeline, buffs }) => [timeline.length, buffs.length])).toEqual([[26, 0], [3, 23], [0, 6]]);
  expect(teamDamagePages({ uid, profileId: 3, members, result: sections, detail: false })).toEqual([]);
});

test("provider's standalone Bloom source survives while foreign actors and unverified source labels are rejected", () => {
  const members = [{ id: furina, name: "芙宁娜", level: 90, cons: 0, weapon: "无锋剑", weaponLevel: 90, weaponAffix: 1, stats: [] }];
  const reaction = { name: "绽放反应伤害\n1.2W", ename: "" };
  const parsed = parseTeamDamageResult({ ...result, chart_data: [...result.chart_data, reaction] }, members);
  expect(parsed.contributions).toContainEqual({ name: "绽放反应伤害", value: 12000 });
  for (const source of [{ name: "胡桃\n1.2W", ename: "" }, { name: "未知伤害\n1.2W", ename: "" }, { ...reaction, ename: "OtherAvatar" }]) {
    expect(() => parseTeamDamageResult({ ...result, chart_data: [source] }, members)).toThrow(/无效/);
  }
  expect(() => parseTeamDamageResult({ ...result, chart_data: [reaction], role_list: [{ role: "胡桃" }] }, members)).toThrow("其他队伍角色");
});

test("队伤按旧静态面板取数，角色没有独立单人伤害公式也可参加计算", async () => {
  const avatar = readPanel(uid, stored, theme)!.avatars[furina]!;
  const name = "static-panel-fixture";
  const candidate = { ...avatar, id: 10000999, name };
  const table = { ...character, name };
  const candidateTheme: PanelTheme = { ...theme, characters: { [candidate.id]: table },
    async metadata(...parts) { return parts[1] === "character" ? table : theme.metadata!(...parts); },
  };
  expect(Object.hasOwn(characterDamageRules, name)).toBe(false);
  expect(await readTeamPanelProperties(candidate, candidateTheme)).toMatchObject({ atkBase: 550, hp: 14778.55 });
  const unequipped = await buildTeamDamagePayload(uid, "cn_gf01", [{ ...candidate, artis: {} }], candidateTheme);
  expect(unequipped.payload.role_data).toMatchObject([{ hp: 10000, artifacts: "", artifacts_detail: [] }]);
});

test("same QQ and selected profile, notice precedes release, third-party data is minimal and old archive remains read-only", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lotus-gs-team-"));
  try {
    const profiles = join(dir, "profiles"), legacy = join(dir, "legacy"), destination = join(dir, "active");
    await Promise.all([mkdir(profiles), mkdir(legacy)]);
    const path = join(profiles, "42-3.yaml"), oldFile = join(legacy, `${uid}.json`);
    const raw = JSON.stringify(stored);
    await writeFile(path, profile());
    await writeFile(oldFile, raw);
    const calls: string[] = [];
    let changeBefore = false, changeAfter = false, long = false, renders = 0, overBudget = false, unavailable = false;
    let wire: TeamDamagePayload | undefined;
    const render: typeof renderTeamDamage = async (_card, _theme, options) => {
      renders++;
      if (unavailable) throw new Error("fixture rendering failed");
      if (overBudget && options?.page?.timeline.length === 40) throw new ImageSizeLimitError("fixture budget");
      return { png: Buffer.from("image"), engine: {} as never };
    };
    const query = createTeamDamageQuery(createProfileStore(profiles), createGenshinPanelArchive(lockFile,
      { archiveDirectory: destination, legacyDirectory: legacy }), new AbortController().signal, {
      theme: async () => theme, render, engine: "auto",
      async request(payload) {
        calls.push("provider");
        wire = payload;
        if (changeAfter) await writeFile(path, profile(otherUid));
        return long ? { ...result, advice: Array(40).fill(result.advice[0]) } : result;
      },
    });
    const scene = { ...context, async reply(message: unknown, _quote?: boolean, options?: ReplyOptions) {
      expect(message).toContain("api.lelaer.com");
      expect(message).toContain("档案 3");
      expect(message).toContain("芙宁娜");
      calls.push("notice");
      if (changeBefore) await writeFile(path, profile(otherUid));
      await options?.onDelivered?.(10);
      return true;
    } };
    expect(await query("#队伍伤害帮助", scene)).toBe("https://www.lotusshared.cn/yunzai/");
    expect(await query("#队伍伤害3 100000003 芙芙", scene)).toContain("UID 与当前档案");
    expect(await query(`#队伍伤害3 ${otherUid} 芙芙`, scene)).toContain("没有原神角色面板");
    expect(await query("#队伍伤害3芙宁娜 芙芙", scene)).toContain("只能");
    expect(await query("#队伍伤害3芙芙", { ...scene, user_id: 43 })).toContain("先登录档案 3");
    expect(await query("#队伍伤害3芙芙", { ...scene, isDelegated: true })).toContain("本人 QQ");
    expect(await query("#队伍伤害3芙芙", { ...scene, reply: () => false })).toContain("提示未能送出");
    expect(await query("#队伍伤害3芙芙", { ...scene, reply: () => undefined })).toContain("提示未能送出");
    expect(await query("#队伍伤害3芙芙", { ...scene, reply: () => true })).toContain("提示未能送出");
    expect(calls).toEqual([]);
    expect(await query("#队伍伤害3芙芙", scene)).toMatchObject({ type: "image" });
    expect(calls).toEqual(["notice", "provider"]);
    expect(Object.keys(wire!)).toEqual(["uid", "server", "role_data"]);
    expect(JSON.stringify(wire)).not.toMatch(/cookie|stoken|private|internal|fixture/);
    expect(wire?.role_data[0]).toMatchObject({ role: "芙宁娜", role_class: 3, ability3: 13, artifacts: "", hp: 14779, base_hp: 10000 });
    calls.length = 0;
    changeBefore = true;
    expect(await query("#队伍伤害3芙芙", scene)).toContain("档案已变化");
    expect(calls).toEqual(["notice"]);
    await writeFile(path, profile());
    changeBefore = false;
    changeAfter = true;
    expect(await query("#队伍伤害3芙芙", scene)).toContain("档案已变化");
    await writeFile(path, profile());
    changeAfter = false; long = true; renders = 0;
    expect(await query("#队伍伤害详情3芙芙", scene)).toMatchObject({ type: "image" });
    expect(renders).toBe(1);
    overBudget = true; renders = 0;
    expect(await query("#队伍伤害详情3芙芙", { ...scene, reply: (message, quote, options) =>
      typeof message === "string" ? scene.reply(message, quote, options) : false })).toContain("图片未能送出");
    expect(renders).toBe(2);
    renders = 0;
    expect(await query("#队伍伤害详情3芙芙", { ...scene, async reply(message, quote, options) {
      if (typeof message === "string") return scene.reply(message, quote, options);
      await options?.onDelivered?.(11);
      return true;
    } })).toMatchObject({ type: "image" });
    expect(renders).toBe(3);
    unavailable = true; renders = 0;
    expect(await query("#队伍伤害详情3芙芙", scene)).toContain("总伤害 208000 · DPS 8667 · 时间 24 秒 · 评级 良好");
    expect(renders).toBe(1);
    expect(await readFile(oldFile, "utf8")).toBe(raw);
    expect(await Bun.file(join(destination, "42", `${uid}.json`)).exists()).toBe(false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});


test("local help uses the common site without opening an account, while other games stay separate", async () => {
  const fail = async (): Promise<never> => { throw new Error("unexpected access"); };
  const query = createTeamDamageQuery({ requestContext: fail, savedRole: fail }, { readPanel: fail },
    new AbortController().signal, { engine: "local", theme: fail, render: fail, request: fail });
  const unused = { ...context, reply: fail };
  expect(await query("#原神队伍伤害帮助", unused)).toBe("https://www.lotusshared.cn/yunzai/");
  expect(await query("#队伍伤害详情3芙芙", { ...unused, isDelegated: true })).toContain("本人 QQ");
  expect(await query("#星铁队伍伤害详情3", unused)).toBeUndefined();
});

test.skipIf(!Bun.env.LOTUS_GCSIM_TEST_BIN)("explicit gcsim path reads only the owned selected archive and runs the fixed local engine", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lotus-gcsim-command-"));
  try {
    const path = join(dir, "42-3.yaml");
    await writeFile(path, profile());
    let localCalls = 0, changeDuringRun = false;
    const fail = async (): Promise<never> => { throw new Error("provider or renderer called in local mode"); };
    const query = createTeamDamageQuery(createProfileStore(dir), { async readPanel(owner, selected) {
      expect(owner).toBe("42"); expect(selected).toBe(uid);
      return { uid, avatars: Object.fromEntries(syntheticNationalAvatars.map(avatar => [avatar.id, avatar])) };
    } }, new AbortController().signal, { engine: "auto", theme: async () => syntheticNationalTheme, request: fail, render: fail,
      async local(input, options) {
        localCalls++;
        const result = await runGcsim(input, { ...options, binary: Bun.env.LOTUS_GCSIM_TEST_BIN });
        if (changeDuringRun) await writeFile(path, profile(otherUid));
        return result;
      },
    });
    const scene = { ...context, reply: fail };
    const report = await query("#队伍伤害详情3 雷国 gcsim", scene);
    expect(report).toContain("gcsim v2.52.1");
    expect(report).toContain("本人档案 3");
    expect(report).toContain("样例过程");
    expect(localCalls).toBe(1);
    expect(await query("#队伍伤害3 芙芙 gcsim", scene)).toContain("缺少 芙宁娜 的面板");
    expect(await query("#队伍伤害3 雷神 gcsim", scene)).toContain("仅支持");
    expect(localCalls).toBe(1);
    expect(await query("#队伍伤害3 雷国 gcsim", { ...scene, user_id: 43 })).toContain("先登录档案 3");
    changeDuringRun = true;
    expect(await query("#队伍伤害3 雷国 gcsim", scene)).toContain("原神档案已变化");
    expect(localCalls).toBe(2);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 35_000);
