import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProfileStore } from "@lotus-yunzai/account";
import { readGenshinGcgBattle } from "../../../packages/hoyo-client/genshin-gcg-battle.ts";
import { createSevenSaintsBattleQuery, matchSevenSaintsBattle } from "./seven-saints-battle.ts";
import { sevenSaintsChallenge, sevenSaintsMatches, sevenSaintsSchedules } from "./seven-saints-battle-model.ts";

const uid = "100000001", region = "cn_gf01";
const profile = (selected = uid) => Bun.YAML.stringify({ user: { qq: "42" }, profile: { id: 1 }, account: {
  cookie: "account_id=900000001;cookie_token=fixture;ltuid=900000001;ltoken=fixture", ltuid: "900000001", ltoken: "fixture",
  stuid: "900000001", stoken: "fixture", game_roles: { gs: [{ uid: selected, region, game_biz: "hk4e_cn" }] }, current_uid: { gs: selected },
} });
const schedules = { schedule_list: [{ id: 42, name: "26年12月上" }, { id: "41", name: "26年11月下" }] };
const challenge = { basic: { win_cnt: 5 }, honor_character: [{ name: "迪卢克" }],
  deck_list: [{ deck: { name: "火焰", avatar_cards: [{ name: "迪卢克" }, { name: "莫娜" }] }, win_cnt: 3 }] };
const match = { is_win: true, match_type: "胜冠之试", match_time: { year: 2026, month: 12, day: 20, hour: 8, minute: 9 },
  self: { name: "fixture" }, opposite: { name: "对手\u0000" } };

async function fixture(run: (env: { file: string; store: ReturnType<typeof createProfileStore> }) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "lotus-gcg-battle-"));
  try {
    const file = join(directory, "42.yaml");
    await writeFile(file, profile());
    await run({ file, store: createProfileStore(directory) });
  } finally { await rm(directory, { recursive: true, force: true }); }
}

test("battle grammar keeps period IDs separate from profile IDs and unrelated games", () => {
  expect(matchSevenSaintsBattle("#七圣胜冠之试 42 档案3")).toEqual({ kind: "challenge", scheduleId: "42", favourites: false, profileId: 3 });
  expect(matchSevenSaintsBattle("#原神七圣召唤胜冠期数")).toMatchObject({ kind: "schedules", profileId: 1 });
  expect(matchSevenSaintsBattle("#七圣收藏比赛 档案2")).toMatchObject({ kind: "matches", favourites: true, profileId: 2 });
  for (const input of ["#七圣比赛记录 42", "#星铁七圣胜冠之试", "#七圣胜冠之试 0", "#七圣胜冠之试 42 extra", "#七圣比赛记录@他人"]) expect(matchSevenSaintsBattle(input)).toBeUndefined();
});

test("official GCG schedule, challenge and match routes preserve bound role identity", () => fixture(async ({ store }) => {
  const source = await store.requestContext("42", 1, "gs");
  const paths: string[] = [];
  for (const options of [{ kind: "schedules" }, { kind: "challenge", scheduleId: "42" }, { kind: "matches" }] as const) {
    const result = await readGenshinGcgBattle(source, async (url, init) => {
      paths.push(url.pathname);
      expect(url.origin).toBe("https://api-takumi-record.mihoyo.com");
      expect(url.searchParams.get("role_id")).toBe(uid);
      expect(url.searchParams.get("server")).toBe(region);
      expect(url.searchParams.get("schedule_id")).toBe(options.kind === "challenge" ? "42" : null);
      expect(init?.method).toBe("GET"); expect(init?.redirect).toBe("error");
      return Response.json({ retcode: 0, data: { ...schedules, uid, server: region } });
    }, options);
    expect(result.uid).toBe(uid);
  }
  expect(paths).toEqual(["/game_record/app/genshin/api/gcg/challenge/schedule", "/game_record/app/genshin/api/gcg/challenge/record", "/game_record/app/genshin/api/gcg/matchList"]);
  for (const data of [{ uid: "100000002" }, { server: "cn_qd01" }, { role: false }, { game_biz: "hkrpg_cn" }]) {
    await expect(readGenshinGcgBattle(source, async () => Response.json({ retcode: 0, data }), { kind: "matches" })).rejects.toMatchObject({ code: "response" });
  }
  await expect(readGenshinGcgBattle(source, async () => { throw Error("must not send"); }, { kind: "challenge", scheduleId: "42&uid=evil" })).rejects.toMatchObject({ code: "invalid-input" });
  await expect(readGenshinGcgBattle(source, async () => Response.json({ retcode: 0, data: {} }, { headers: { "x-rpc-aigis": "fixture-risk" } }), { kind: "matches" })).rejects.toMatchObject({ reason: "risk" });
}));

test("battle model validates lists, period duplicates, dates and booleans", () => {
  expect(sevenSaintsSchedules(schedules).map(row => row.id)).toEqual(["42", "41"]);
  expect(sevenSaintsChallenge(challenge)).toEqual({ wins: 5, honors: ["迪卢克"], decks: [{ name: "火焰", wins: 3, characters: ["迪卢克", "莫娜"] }] });
  expect(sevenSaintsMatches({ recent_matches: [match] }, false)[0]).toMatchObject({ won: true, time: "2026-12-20 08:09", opponent: "对手" });
  expect(sevenSaintsMatches({}, true)).toEqual([]);
  for (const data of [{ schedule_list: [schedules.schedule_list[0], schedules.schedule_list[0]] }, { schedule_list: [{}] }, { schedule_list: "bad" }]) expect(() => sevenSaintsSchedules(data)).toThrow();
  expect(() => sevenSaintsChallenge({ basic: { win_cnt: -1 } })).toThrow();
  expect(() => sevenSaintsMatches({ recent_matches: [{ ...match, is_win: "false" }] }, false)).toThrow();
  expect(() => sevenSaintsMatches({ recent_matches: [{ ...match, match_time: { ...match.match_time, month: 2, day: 30 } }] }, false)).toThrow();
});

test("owned challenge query selects available period, rejects delegation and suppresses changed accounts after rendering", () => fixture(async ({ store, file }) => {
  const calls: string[] = [];
  let mutate = false;
  const client = { async fetchGenshinGcgBattle(source: Awaited<ReturnType<typeof store.requestContext>>, options: { readonly kind: string }) {
    calls.push(options.kind);
    return { uid, region, revision: source.revision, data: options.kind === "schedules" ? schedules : options.kind === "challenge" ? challenge : { recent_matches: [match] } };
  } };
  const query = createSevenSaintsBattleQuery(store, client, new AbortController().signal, { async render(model) {
    expect(model.title).toContain("26年12月上"); expect(model.rows.join(" ")).toContain("5");
    if (mutate) await writeFile(file, profile("100000002"));
    return { png: Buffer.from("fixture"), engine: { renderer: "GPU" as const, api: "Vulkan" as const,
      device: "fixture", msaa: [0], threads: 1, textContrast: 0, textGamma: 1.4 } };
  } });
  const context = { user_id: 42, message_type: "private", reply: () => true };
  expect(await query(matchSevenSaintsBattle("#七圣胜冠之试")!, { ...context, isDelegated: true })).toContain("本人");
  expect(calls).toHaveLength(0);
  const result = await query(matchSevenSaintsBattle("#七圣胜冠之试")!, context);
  expect(Array.isArray(result) && result[0]).toMatchObject({ type: "image" });
  expect(calls).toEqual(["schedules", "challenge"]);
  mutate = true;
  expect(await query(matchSevenSaintsBattle("#七圣胜冠之试")!, context)).toContain("变更");
}));
