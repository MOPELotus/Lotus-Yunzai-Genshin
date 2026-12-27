import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readGenshinShowcaseServer, readGenshinShowcaseSettings } from "./showcase-config.ts";
import { createGenshinShowcaseClient, genshinShowcaseAvatarCount, genshinShowcaseName, genshinShowcaseTarget, normalizeGenshinShowcase } from "./showcase-client.ts";
import { readPanel, type PanelCatalog } from "./model.ts";
import { equipmentSnapshotDigest, equipmentSnapshotPanel } from "./snapshot-store.ts";
import { genshinPanelSourceName } from "./source-name.ts";

const uid = "100123456", role = { uid, region: "cn_gf01", gameBiz: "hk4e_cn" };
const id = 10000089;
const actor = { avatarId: id, propMap: { 4001: { val: "90" }, 1002: { val: "6" } },
  skillLevelMap: { 10891: 10, 10892: 9, 10895: 10 }, equipList: [{ itemId: 11513,
    flat: { itemType: "ITEM_WEAPON" }, weapon: { level: 90, promoteLevel: 6, affixMap: { 111513: 0 } } }] };
const catalog: PanelCatalog = { characters: { [id]: { name: "芙宁娜", elem: "hydro", star: 5,
  talentId: { 10891: "a", 10892: "e", 10895: "q" } } }, artifacts: new Map(), artifactSets: new Map() };
const signal = new AbortController().signal;
const selection = { selector: "552", url: "https://profiles.example/api/{uid}?lang=cn", name: "My Public Provider" };
const target = genshinShowcaseTarget(role, selection);
const fixtureFetch = (handler: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>): typeof fetch =>
  Object.assign(handler, { preconnect: fetch.preconnect });

test("custom selector remains region-specific and malformed or missing addresses never use an automatic provider", () => {
  expect(target.provider).toBe("custom");
  expect(genshinShowcaseName(target)).toBe(selection.name);
  expect(genshinShowcaseTarget({ uid: "618285856", region: "os_usa", gameBiz: "hk4e_global" }, selection).provider).toBe("enka");
  for (const configured of ["5", { ...selection, url: "" }, { ...selection, url: "https://user:password@profiles.example/" }]) {
    expect(() => genshinShowcaseTarget(role, configured)).toThrow("设置无效");
  }
  expect(() => genshinShowcaseTarget({ ...role, region: "os_usa" }, selection)).toThrow("区服");
});

test("custom endpoint receives public UID only and cache and cooldown do not cross service addresses", async () => {
  const calls: string[] = [];
  const client = createGenshinShowcaseClient(fixtureFetch(async (input, init) => {
    const endpoint = new URL(String(input)); calls.push(endpoint.href);
    expect(init).toMatchObject({ method: "GET", credentials: "omit", redirect: "error" });
    const headers = new Headers(init?.headers);
    expect(headers.has("Cookie")).toBe(false); expect(headers.has("Authorization")).toBe(false);
    expect(init?.body).toBeUndefined();
    return Response.json({ uid, ttl: 120, playerInfo: {}, avatarInfoList: [actor] });
  }), () => 1000);
  const first = await client(target, signal);
  expect(genshinShowcaseAvatarCount(first.raw)).toBe(1);
  expect(calls).toEqual([`https://profiles.example/api/${uid}?lang=cn`]);
  expect(await client(target, signal)).toBe(first);
  const secondTarget = genshinShowcaseTarget(role, { ...selection, url: "https://other.example/{uid}" });
  await client(secondTarget, signal);
  expect(calls).toHaveLength(2);
  const panel = normalizeGenshinShowcase(target, first.raw, catalog, value => value === 11513 ? "静水流涌之辉" : undefined, first.acquiredAt)!;
  const avatar = panel.avatars[id]!;
  expect(avatar).toMatchObject({ _source: "customGs", _lotus: { sourceName: selection.name }, weapon: { name: "静水流涌之辉" } });
  expect(genshinPanelSourceName(avatar, "fallback")).toBe(selection.name);
  expect(JSON.stringify(panel)).not.toContain("profiles.example");
  const archived = equipmentSnapshotPanel(panel);
  expect(readPanel(uid, archived, catalog, true)?.avatars[id]?._lotus?.sourceName).toBe(selection.name);
  expect(equipmentSnapshotDigest(panel)).toBe(equipmentSnapshotDigest({ ...panel, avatars: {
    [id]: { ...avatar, _lotus: { ...avatar._lotus, sourceName: "Renamed Provider" } },
  } }));
  const limited = createGenshinShowcaseClient(fixtureFetch(async input => new URL(String(input)).hostname === "profiles.example"
    ? new Response(null, { status: 429, headers: { "retry-after": "30" } })
    : Response.json({ uid, playerInfo: {}, avatarInfoList: [actor] })), () => 1000);
  await expect(limited(target, signal)).rejects.toThrow("请求过于频繁");
  await expect(limited(genshinShowcaseTarget({ ...role, uid: "100123457" }, selection), signal)).rejects.toThrow("请求过于频繁");
  await expect(limited(secondTarget, signal)).resolves.toHaveProperty("raw");
});

test("custom Miao v2 response is normalized with local metadata and rejects mismatched identity or failure envelopes", async () => {
  const data = { uid, avatars: [{ id, level: 90, promote: 6, cons: 2, talent: { 10891: 8, 10892: 9, 10895: 10 },
    weapon: { id: 11513, level: 90, promote: 6, affix: 1 }, artis: {} }] };
  const client = (reply: unknown) => createGenshinShowcaseClient(fixtureFetch(async () => Response.json(reply)), () => 1000);
  const response = await client({ status: 0, version: 2, data })(target, signal);
  expect(genshinShowcaseAvatarCount(response.raw)).toBe(1);
  expect(genshinShowcaseAvatarCount({ uid, avatarInfoList: [] })).toBe(0);
  expect(genshinShowcaseAvatarCount(null)).toBe(0);
  const panel = normalizeGenshinShowcase(target, response.raw, catalog, value => value === 11513 ? "静水流涌之辉" : undefined, 1000)!;
  expect(panel.avatars[id]).toMatchObject({ level: 90, cons: 2, talent: { a: 8, e: 9, q: 10 }, _source: "customGs" });
  for (const reply of [{ status: 0, version: 2, data: { ...data, uid: "100123457" } }, { status: 0, version: 2, data: { avatars: data.avatars } },
    { status: 1, version: 2, data }, { status: 0, version: 1, data }]) {
    await expect(client(reply)(target, signal)).rejects.toThrow("其他 UID");
  }
});

test("configured custom service values are loaded without executing legacy code and retain explicit environment priority", async () => {
  const folder = await mkdtemp(join(tmpdir(), "lotus-gs-custom-showcase-"));
  const root = pathToFileURL(folder + "/");
  const keys = ["LOTUS_GENSHIN_SHOWCASE_SERVER", "LOTUS_GENSHIN_SHOWCASE_URL", "LOTUS_GENSHIN_SHOWCASE_NAME"] as const;
  const previous = keys.map(key => Bun.env[key]); keys.forEach(key => delete Bun.env[key]);
  try {
    await mkdir(join(folder, "config"));
    await writeFile(join(folder, "config/global.yaml"), "genshin:\n  showcase_server: '552'\n  showcase_url: https://profiles.example/{uid}\n  showcase_name: My Provider\n");
    expect(await readGenshinShowcaseServer(root)).toBe("552");
    expect(await readGenshinShowcaseSettings(root)).toEqual({ selector: "552", url: "https://profiles.example/{uid}", name: "My Provider" });
    Bun.env.LOTUS_GENSHIN_SHOWCASE_URL = "https://env.example/?uid=";
    Bun.env.LOTUS_GENSHIN_SHOWCASE_NAME = "Env Provider";
    expect(await readGenshinShowcaseSettings(root)).toMatchObject({ url: "https://env.example/?uid=", name: "Env Provider" });
    Bun.env.LOTUS_GENSHIN_SHOWCASE_URL = "https://user:password@env.example/";
    await expect(readGenshinShowcaseSettings(root)).rejects.toThrow("设置无效");
  } finally {
    keys.forEach((key, index) => { if (previous[index] === undefined) delete Bun.env[key]; else Bun.env[key] = previous[index]; });
    await rm(folder, { recursive: true, force: true });
  }
});
