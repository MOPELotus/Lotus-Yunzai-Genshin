import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProfileStore } from "@lotus-yunzai/account";
import { lockFile } from "../../lib/file-lock.ts";
import { createCustomerServiceCurrencyPreferences } from "../../lib/customer-service-currency-preferences.ts";
import { mergeGenshinPayLogV2, parseGenshinPayLogV2, summarizeGenshinPayLogV2, convertGenshinPayMinor, genshinPayCurrencies } from "./pay-log-v2-model.ts";
import { createGenshinPayLogCommand, matchGenshinPayLog } from "./pay-log-command.ts";
import { createGenshinPayRateReader } from "./pay-log-rate.ts";
import { genshinPayRateComparison } from "./pay-log-rate-command.ts";
import type { CustomerServicePayLog } from "../../packages/hoyo-client/customer-service-pay-log.ts";

const cn: CustomerServicePayLog = { version: 2, game: "gs", uid: "100123456", region: "cn_gf01", gameBiz: "hk4e_cn", updated: 1_798_200_000_000,
  rows: [
    { key: "income:1", kind: "income", time: "2025-12-01 12:00:00", label: "充值", amount: 12960 },
    { key: "income:2", kind: "income", time: "2026-12-01 12:00:00", label: "购买空月祝福", amount: 300 },
    { key: "pass:3", kind: "pass", time: "2026-12-01 12:00:01", label: "珍珠纪行", amount: 0 },
    { key: "income:4", kind: "income", time: "2026-12-01 12:00:02", label: "战令奖励", amount: 680 },
    { key: "income:5", kind: "income", time: "2026-12-01 12:00:03", label: "充值", amount: 8080 },
    { key: "income:6", kind: "income", time: "2026-12-01 12:00:04", label: "赠送创世结晶", amount: 1600 },
  ] };
const os: CustomerServicePayLog = { ...cn, uid: "618285856", region: "os_usa", gameBiz: "hk4e_global", rows: [
  { key: "income:1", kind: "income", time: "2026-12-01 12:00:00", label: "Top-Up", amount: 8080 },
  { key: "income:2", kind: "income", time: "2026-12-01 12:00:01", label: "Blessing of the Welkin Moon", amount: 300 },
  { key: "pass:3", kind: "pass", time: "2026-12-01 12:00:02", label: "Gnostic Chorus", amount: 0 },
] };
const owner = { user_id: 42, message_type: "private", privateCredentialSignal: new AbortController().signal };
const profile = (overseas = false) => {
  const role = overseas ? os : cn;
  return Bun.YAML.stringify({ user: { qq: "42" }, profile: { id: 1 }, account: { stuid: "900123456", ltuid: "900123456", stoken: "fixture",
    stoken_cookie: "stuid=900123456;stoken=fixture;", cookie: "ltuid=900123456;ltoken=fixture;account_id=900123456;cookie_token=fixture;",
    current_uid: { gs: role.uid }, game_roles: { gs: [{ uid: role.uid, region: role.region, game_biz: role.gameBiz }] } },
    ...(overseas && { games: { os: { cookie: "account_id=900123456;cookie_token=fixture;", verified_account_id: "900123456", verified_realm: "US",
      verified_activity_cookie: "ltuid=900123456;ltoken=fixture;", current_uid: { gs: os.uid }, game_roles: { gs: [{ uid: os.uid, region: os.region, game_biz: os.gameBiz }] } } } }) });
};

test("v2 keeps years and independent pass records, counts each top-up once and retains unknowns", () => {
  const model = summarizeGenshinPayLogV2(cn);
  expect(model).toMatchObject({ paid: 1394, currency: "CNY", unknown: 2, bars: [{ name: "2025-12", amount: 648 }, { name: "2026-12", amount: 746 }] });
  expect(model.purchases.map(row => [row.name, row.count, row.amount])).toEqual([["6480 创世结晶", 2, 1296], ["空月祝福", 1, 30], ["珍珠纪行", 1, 68]]);
  const saved = mergeGenshinPayLogV2(cn, { ...cn, updated: cn.updated + 1, rows: [cn.rows[0]!] });
  expect(saved.rows).toHaveLength(6);
  expect(() => mergeGenshinPayLogV2(cn, { ...cn, rows: [{ ...cn.rows[0]!, amount: 60 }] })).toThrow();
  expect(() => parseGenshinPayLogV2({ ...cn, rows: [...cn.rows, cn.rows[0]] }, cn)).toThrow();
  expect(() => parseGenshinPayLogV2({ ...cn, region: "os_usa" }, cn)).toThrow();
  expect(() => parseGenshinPayLogV2({ ...cn, rows: [{ ...cn.rows[0]!, time: "2026-02-30 12:00:00" }] }, cn)).toThrow();
});

test("international estimates remain in the selected currency and use dated quotes only for explicit conversion", () => {
  expect(genshinPayCurrencies).toHaveLength(16);
  expect(summarizeGenshinPayLogV2(os, "USD")).toMatchObject({ paid: 124.97, currency: "USD", overseas: true, unknown: 0 });
  expect(summarizeGenshinPayLogV2(os, "JPY")).toMatchObject({ paid: 15050, currency: "JPY" });
  expect(summarizeGenshinPayLogV2(os, "USD", { base: "USD", quote: "CNY", date: "2026-12-24", rate: 7 })).toMatchObject({ paid: 124.97, cny: 874.79 });
  expect(summarizeGenshinPayLogV2(os, "USD", { base: "JPY", quote: "CNY", date: "2026-12-24", rate: 7 }).cny).toBeUndefined();
  expect(convertGenshinPayMinor(1_000_000_000, 0.00042613)).toBe(4261.3);
});

test("FX reader sends only fixed currency pairs, shares requests, bounds dates and rejects stale regressions", async () => {
  let clock = Date.parse("2026-12-26T12:00:00Z"), calls = 0, date = "2026-12-24", fail = false;
  const rate = createGenshinPayRateReader({ now: () => clock, async transport(url, init) {
    calls++; expect(String(url)).toBe("https://api.frankfurter.dev/v2/rate/USD/CNY");
    expect(new Headers(init?.headers).get("cookie")).toBeNull();
    if (fail) throw new Error("URL-must-not-be-reported?secret=fixture");
    return Response.json({ base: "USD", quote: "CNY", rate: 7, date });
  } });
  const [a, b] = await Promise.all([rate("USD"), rate("USD")]);
  expect(a).toEqual(b); expect(calls).toBe(1);
  clock += 7 * 3_600_000; date = "2026-12-23";
  expect(await rate("USD")).toMatchObject({ date: "2026-12-24", stale: true });
  fail = true; clock += 8 * 86_400_000; expect(await rate("USD")).toBeUndefined();
});

test("owner-level currency preference is shared across consumers and isolates owners", async () => {
  const root = await mkdtemp(join(tmpdir(), "lotus-currency-"));
  try {
    const first = createCustomerServiceCurrencyPreferences(root, lockFile), second = createCustomerServiceCurrencyPreferences(root, lockFile);
    const verify = async () => {};
    await first.set("42", "USD", verify);
    expect(await second.read("42", verify)).toBe("USD"); expect(await second.read("43", verify)).toBeUndefined();
    await second.set("42", null, verify); expect(await first.read("42", verify)).toBeUndefined();
    await expect(first.set("../42", "USD", verify)).rejects.toThrow();
    expect((await stat(join(root, "42", "1.json"))).mode & 0o777).toBe(0o600);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rate response streams stop at 16 KiB, are not cached, and comparison retains local estimates", async () => {
  let cancelled = 0, calls = 0;
  const rate = createGenshinPayRateReader({ now: () => Date.parse("2026-12-26T00:00:00Z"), async transport() {
    calls++;
    return new Response(new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(new Uint8Array(8193)); }, cancel() { cancelled++; } }));
  } });
  expect(await rate("USD")).toBeUndefined(); expect(cancelled).toBe(1);
  expect(await rate("USD")).toBeUndefined(); expect(calls).toBe(2);
  const result = await genshinPayRateComparison("TRY", async () => undefined, new AbortController().signal);
  expect(result).toContain("TRY"); expect(result).toContain("2024-07-10"); expect(result).not.toContain("CNY ");
  expect(matchGenshinPayLog("#原神充值汇率 USD")).toEqual({ kind: "rate", value: "USD" });
});

test("new command uses automatic owner authorization, merges raw archives, preserves legacy and rejects raced commits", async () => {
  const root = await mkdtemp(join(tmpdir(), "lotus-payv2-"));
  try {
    const activeDirectory = join(root, "active"), preferenceDirectory = join(root, "preferences");
    await writeFile(join(root, "42.yaml"), profile());
    const path = join(activeDirectory, "42", `${cn.uid}.json`);
    const legacy = { uid: cn.uid, crystal: 60, monthData: [{ month: "1月", payNum: [0, 0, 0, 0, 0, 0, 0, 1] }] };
    await Bun.write(path, JSON.stringify({ [cn.uid]: legacy }));
    let requests = 0, authorizations = 0, race = false;
    const run = createGenshinPayLogCommand(createProfileStore(root), new AbortController().signal, { activeDirectory, preferenceDirectory, lockFile,
      async authorizeCurrent(source, _transport, _options, verify) { authorizations++; await verify?.(); return { uid: source.role.uid, region: source.role.region, gameBiz: source.role.gameBiz, authkey: "fixture-secret" }; },
      async fetchCurrent(auth, role, _transport, _options, verify) {
        requests++; expect(auth).toBe("fixture-secret"); expect(role.uid).toBe(cn.uid); await verify?.();
        if (race) await writeFile(join(root, "42.yaml"), profile() + "\nfixture_revision: 2\n");
        return { ...cn, rows: requests === 1 ? cn.rows : [cn.rows[0]!] };
      },
      async renderCurrent() { throw new Error("text-only-fixture"); },
    });
    const command = matchGenshinPayLog("#更新原神充值记录")!;
    expect(await run(command, { ...owner, message_type: "group" })).toContain("好友私聊");
    expect(await run(command, owner)).toContain("CNY 1,394.00");
    expect(authorizations).toBe(1); expect(requests).toBe(1);
    const saved = JSON.parse(await readFile(path, "utf8"));
    expect(saved.legacy).toEqual(legacy); expect(saved[cn.uid].rows).toHaveLength(6);
    expect(JSON.stringify(saved)).not.toContain("fixture-secret");
    await run(command, owner); expect(JSON.parse(await readFile(path, "utf8"))[cn.uid].rows).toHaveLength(6);
    const before = await readFile(path, "utf8"); race = true;
    expect(await run(command, owner)).toContain("档案已变化"); expect(await readFile(path, "utf8")).toBe(before);
    expect(await run(matchGenshinPayLog("#原神充值记录帮助")!, owner)).toBe("https://www.lotusshared.cn/yunzai/");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("international command accepts only its own realm link and shares selected currency", async () => {
  const root = await mkdtemp(join(tmpdir(), "lotus-payv2-os-"));
  try {
    await writeFile(join(root, "42.yaml"), profile(true));
    const run = createGenshinPayLogCommand(createProfileStore(root), new AbortController().signal, { activeDirectory: join(root, "active"), preferenceDirectory: join(root, "preferences"), lockFile,
      async fetchCurrent(_auth, role) { expect(role.gameBiz).toBe("hk4e_global"); return os; },
      async renderCurrent() { throw new Error("text-only-fixture"); }, async readRate() { return undefined; },
    });
    const link = "https://cs.hoyoverse.com/bill-record-user?authkey=fixture&game_biz=hk4e_global&auth_appid=csc";
    expect(await run(matchGenshinPayLog("#原神充值币种 USD")!, owner)).toBe("当前国际服参考币种：USD");
    expect(await run(matchGenshinPayLog(link)!, owner)).toContain("USD 124.97");
    expect(await run(matchGenshinPayLog(link.replace("cs.hoyoverse.com", "webstatic.mihoyo.com").replace("hk4e_global", "hk4e_cn"))!, owner)).toContain("不匹配");
    expect(await run(matchGenshinPayLog("#原神充值币种 重置")!, owner)).toContain("JPY");
    expect(await run(matchGenshinPayLog("#充值记录")!, owner)).toContain("JPY 15,050");
  } finally { await rm(root, { recursive: true, force: true }); }
});
