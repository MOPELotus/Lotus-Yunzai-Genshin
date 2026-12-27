import { expect, test } from "bun:test";
import { ImageSizeLimitError } from "@lotus-yunzai/skia";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProfileStore } from "@lotus-yunzai/account";
import { lockFile } from "../../../lib/file-lock.ts";
import { createGenshinPanelArchive, createGenshinPanelQuery } from "./panel.ts";
import { createGenshinShowcaseCommand, matchGenshinShowcase } from "./showcase-command.ts";
import { createGenshinShowcaseStorage } from "./showcase-storage.ts";
import type { PanelAvatar, PanelSnapshot } from "./model.ts";
import type { PanelTheme } from "./theme.ts";
import type { SnapshotComparisonDisplay } from "./snapshot-comparison-card.ts";
import { equipmentSnapshotComparisonPage, matchEquipmentSnapshot } from "./snapshot-command.ts";
const uid = "100123456", id = "10000046";
const avatar: PanelAvatar = { id: Number(id), name: "胡桃", elem: "pyro", level: 80, talent: { a: 8, e: 8, q: 8 }, artis: {},
  weapon: { name: "护摩之杖", level: 80, affix: 1 }, _source: "enka", _time: 1000 };
const panel: PanelSnapshot = { uid, _profile: 1000, avatars: { [id]: avatar } };
const theme: PanelTheme = { characters: { [id]: { name: "胡桃", elem: "pyro", star: 5 }, "10000077": { name: "瑶瑶", elem: "dendro", star: 4 } }, artifacts: new Map(), artifactSets: new Map(),
  async picture() { return undefined; } };
async function fixture(run: (args: {
  query: ReturnType<typeof createGenshinPanelQuery>; archive: ReturnType<typeof createGenshinPanelArchive>;
  context: { user_id: number; message_type: "private"; privateCredentialSignal: AbortSignal; featureAllowed: (names: readonly string[]) => boolean };
  rendered: () => PanelSnapshot | undefined; comparison: () => SnapshotComparisonDisplay | undefined; changeLogin: () => Promise<void>;
  setRenderHook: (hook: () => Promise<void>) => void;
  setFetchHook: (hook: () => Promise<void>) => void;
  archiveDirectory: string; profiles: ReturnType<typeof createProfileStore>;
  setAutoEnabled: (enabled: boolean) => void; setFeatureEnabled: (enabled: boolean) => void;
}) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "lotus-snapshot-command-")), controller = new AbortController();
  try {
    async function writeLogin(stuid: string) {
      await writeFile(join(dir, "42-2.yaml"), Bun.YAML.stringify({ user: { qq: "42" }, profile: { id: 2 }, account: {
        stuid, stoken: "fixture", cookie: `account_id=${stuid};cookie_token=fixture`,
        game_roles: { gs: [{ uid, region: "cn_gf01", game_biz: "hk4e_cn" }] }, current_uid: { gs: uid },
      } }));
    }
    await writeLogin("90042");
    let autoEnabled = true, featureEnabled = true;
    const snapshotGuards = { autoSaveEnabled: () => autoEnabled };
    const archiveDirectory = join(dir, "panels"), archive = createGenshinPanelArchive(lockFile, { archiveDirectory, legacyDirectory: "", snapshotGuards });
    await archive.update({ qq: "42", uid }, async () => {}, () => ({ document: panel, result: undefined }));
    let comparison: SnapshotComparisonDisplay | undefined;
    let rendered: PanelSnapshot | undefined, renderHook = async () => {}, fetchHook = async () => {};
    const profiles = createProfileStore(dir);
    const query = createGenshinPanelQuery(profiles, {
      async fetchGenshinPanel(source) { await fetchHook(); return { avatars: [{ base: { id: Number(id), name: "胡桃", level: 90, element: "Pyro" } }],
        revision: source.revision, refreshedCookie: false }; },
    }, lockFile, controller.signal, { archiveDirectory, legacyDirectory: "", snapshotGuards, now: () => 2000, theme: async () => theme,
      render: { async list() { return { png: Uint8Array.of(1) }; }, async detail(snapshot, _avatar, _assets, options) {
        rendered = snapshot; comparison = options?.snapshotComparison;
        expect(options?.change).toBeUndefined();
        expect(typeof options?.snapshotNotice).toBe("string");
        await renderHook();
        return { png: Uint8Array.of(2) };
      } } });
    await run({ query, archive, context: { user_id: 42, message_type: "private", privateCredentialSignal: controller.signal,
      featureAllowed: names => featureEnabled || !names.includes("装备快照") },
      rendered: () => rendered, comparison: () => comparison, changeLogin: () => writeLogin("90043"), setRenderHook: hook => { renderHook = hook; }, archiveDirectory, profiles,
      setFetchHook: hook => { fetchHook = hook; },
      setAutoEnabled: enabled => { autoEnabled = enabled; }, setFeatureEnabled: enabled => { featureEnabled = enabled; } });
  } finally { controller.abort(); await rm(dir, { recursive: true, force: true }); }
}
test("snapshot commands preserve historical panel and successful refresh saves the previous equipment", async () => {
  await fixture(async ({ query, archive, context, rendered }) => {
    expect(typeof await query("#保存装备快照 初始 档案2", context)).toBe("string");
    let entries = await archive.snapshots.list("42", uid, theme, 0);
    expect(entries).toHaveLength(1);
    const saved = entries[0]!;
    expect(saved.kind).toBe("manual");
    expect(await query("#更新面板2", context)).toEqual({ type: "image", file: Uint8Array.of(1) });
    entries = await archive.snapshots.list("42", uid, theme, 0);
    expect(entries.filter(row => row.kind === "auto")).toHaveLength(1);
    expect(entries.find(row => row.kind === "auto")?.panel.avatars[id]?.level).toBe(80);
    expect((await archive.readPanel("42", uid, theme))?.avatars[id]?.level).toBe(90);
    expect(await query(`#装备快照 ${saved.id.slice(0, 8)} 胡桃面板 档案2`, context)).toEqual({ type: "image", file: Uint8Array.of(2) });
    expect(rendered()?.avatars[id]?.level).toBe(80);
    expect((await archive.readPanel("42", uid, theme))?.avatars[id]?.level).toBe(90);
    await archive.discard("42", uid, () => 3000, async () => {});
    expect(await archive.snapshots.list("42", uid, theme, 3000)).toEqual([]);
    expect(await archive.snapshots.list("42", uid, theme, 0)).toEqual([]);
  });
});
test("snapshot commands reject delegated requests and mentions of other users", async () => {
  await fixture(async ({ query, archive, context }) => {
    await query("#保存装备快照 委托 档案2", { ...context, isDelegated: true });
    await query("#保存装备快照 他人 档案2", { ...context, message: [{ type: "at", qq: "43" }] });
    expect(await archive.snapshots.list("42", uid, theme, 0)).toEqual([]);
    await query("#保存装备快照 本人 档案2", context);
    expect(await archive.snapshots.list("43", uid, theme, 0)).toEqual([]);
  });
});

test("a login revision change during historical rendering suppresses the image", async () => {
  await fixture(async ({ query, archive, context, changeLogin, setRenderHook }) => {
    await query("#保存装备快照 初始 档案2", context);
    const saved = (await archive.snapshots.list("42", uid, theme, 0))[0]!;
    setRenderHook(changeLogin);
    const result = await query(`#装备快照 ${saved.id.slice(0, 8)} 胡桃面板 档案2`, context);
    expect(typeof result).toBe("string");
    expect(result && typeof result === "object" && "type" in result && result.type === "image").toBe(false);
  });
});

test("the existing feature gate and independent automatic switch skip history without stopping official refresh", async () => {
  await fixture(async ({ query, archive, context, setAutoEnabled }) => {
    setAutoEnabled(false);
    expect(await query("#保存装备快照 手动 档案2", context)).toContain("已保存");
    expect(await query("#更新面板2", context)).toMatchObject({ type: "image" });
    const rows = await archive.snapshots.list("42", uid, theme, 0);
    expect(rows.filter(row => row.kind === "manual")).toHaveLength(1);
    expect(rows.filter(row => row.kind === "auto")).toHaveLength(0);
    expect((await archive.readPanel("42", uid, theme))?.avatars[id]?.level).toBe(90);
  });
  await fixture(async ({ query, archive, context, setFeatureEnabled }) => {
    setFeatureEnabled(false);
    expect(await query("#保存装备快照 禁用 档案2", context)).toContain("功能已关闭");
    expect(await query("#更新面板2", context)).toMatchObject({ type: "image" });
    expect(await archive.snapshots.list("42", uid, theme, 0)).toEqual([]);
    expect((await archive.readPanel("42", uid, theme))?.avatars[id]?.level).toBe(90);
  });
});

test("revoking the snapshot feature during historical rendering suppresses delivery", async () => {
  await fixture(async ({ query, archive, context, setFeatureEnabled, setRenderHook }) => {
    await query("#保存装备快照 初始 档案2", context);
    const saved = (await archive.snapshots.list("42", uid, theme, 0))[0]!;
    setRenderHook(async () => { setFeatureEnabled(false); });
    expect(await query(`#装备快照 ${saved.id.slice(0, 8)} 胡桃面板 档案2`, context)).toContain("功能已关闭");
  });
});

test("management rebuild honors live snapshot gates while still refreshing the panel", async () => {
  for (const state of ["feature-off", "auto-off", "revoked", "default"] as const) {
    await fixture(async ({ query, archive, context, setFeatureEnabled, setAutoEnabled, setFetchHook }) => {
      if (state === "feature-off") setFeatureEnabled(false);
      if (state === "auto-off") setAutoEnabled(false);
      if (state === "revoked") setFetchHook(async () => { setFeatureEnabled(false); });
      expect(await query.rebuild("42", 2, uid, context.privateCredentialSignal, () => {},
        state === "default" ? undefined : context)).toBe(true);
      expect((await archive.readPanel("42", uid, theme))?.avatars[id]?.level).toBe(90);
      expect((await archive.snapshots.list("42", uid, theme, 0)).filter(row => row.kind === "auto"))
        .toHaveLength(state === "default" ? 1 : 0);
    });
  }
});

test("owned showcase refresh saves combined history; explicit public UID refresh never creates private history", async () => {
  await fixture(async ({ query, archive, context, archiveDirectory, profiles, setFeatureEnabled, setAutoEnabled }) => {
    let level = 80, tick = 3000;
    const storage = createGenshinShowcaseStorage(archiveDirectory, lockFile, undefined, archive.discardedAt);
    const refresh = createGenshinShowcaseCommand(profiles, lockFile, context.privateCredentialSignal, {
      privateDirectory: archiveDirectory, storage, equipmentHistory: archive,
      theme: async () => ({ ...theme, async metadata(_game: string, category: string, type: string) {
        return category === "weapon" && type === "polearm" ? { "13401": { name: "黑缨枪" } } : {};
      } }), readSelector: async () => "0", now: () => tick++,
      async fetchShowcase(target) { return { raw: { uid: target.uid, ttl: 60, avatarInfoList: [
        { avatarId: 10000077, propMap: { 4001: { val: String(level) }, 1002: { val: "6" } }, skillLevelMap: {}, equipList: [
          { itemId: 13401, flat: { itemType: "ITEM_WEAPON" }, weapon: { level: 90, promoteLevel: 6, affixMap: { 113401: 0 } } },
        ] },
      ] }, acquiredAt: tick++, until: tick + 60000 }; },
      async render() { return { png: Buffer.from("showcase"), engine: {} as never }; },
    });
    const own = { ...context, reply() {} };
    const initial = await refresh(matchGenshinShowcase("#展板更新面板2")!, own);
    if (typeof initial === "string") throw new Error(initial);
    expect(initial).toMatchObject({ type: "image" });
    let entries = await archive.snapshots.list("42", uid, theme, 0);
    expect(entries.filter(row => row.kind === "auto")).toHaveLength(1);
    await query("#保存装备快照 合并 档案2", context);
    entries = await archive.snapshots.list("42", uid, theme, 0);
    expect(entries.find(row => row.kind === "manual")?.panel.avatars["10000077"]?.level).toBe(80);
    level = 90;
    expect(await refresh(matchGenshinShowcase("#展板更新面板2")!, own)).toMatchObject({ type: "image" });
    entries = await archive.snapshots.list("42", uid, theme, 0);
    expect(entries.filter(row => row.kind === "auto")).toHaveLength(2);
    expect(entries.find(row => row.kind === "auto")?.panel.avatars["10000077"]?.level).toBe(80);
    await query("#更新面板2", context);
    entries = await archive.snapshots.list("42", uid, theme, 0);
    expect(entries.filter(row => row.kind === "auto")).toHaveLength(3);
    expect(entries.find(row => row.kind === "auto")?.panel.avatars["10000077"]?.level).toBe(90);
    expect(await refresh(matchGenshinShowcase("#展板更新面板100123457")!, own)).toMatchObject({ type: "image" });
    expect(await archive.snapshots.list("42", "100123457", theme, 0)).toEqual([]);
    setFeatureEnabled(false);
    level = 81;
    expect(await refresh(matchGenshinShowcase("#展板更新面板2")!, own)).toMatchObject({ type: "image" });
    expect((await archive.snapshots.list("42", uid, theme, 0)).filter(row => row.kind === "auto")).toHaveLength(3);
    setFeatureEnabled(true);
    setAutoEnabled(false);
    level = 82;
    expect(await refresh(matchGenshinShowcase("#展板更新面板2")!, own)).toMatchObject({ type: "image" });
    expect((await archive.snapshots.list("42", uid, theme, 0)).filter(row => row.kind === "auto")).toHaveLength(3);
    const stale = await storage.baseline("42", uid);
    await storage.replace("42", panel, stale, async () => {});
    let callbacks = 0;
    expect(await storage.replace("42", panel, stale, async () => {}, async () => { callbacks++; })).toBeUndefined();
    expect(callbacks).toBe(0);
  });
});


test("historical cards retain their archived target and compare it against the current owned panel", async () => {
  await fixture(async ({ query, archive, context, comparison, rendered }) => {
    await archive.update({ qq: "42", uid }, async () => {}, () => ({ document: { ...panel, avatars: {
      [id]: { ...avatar, _lotus: { properties: [{ key: "atk", value: "1,000.0" }] } },
    } }, result: undefined }));
    await query("#保存装备快照 属性基准 档案2", context);
    const saved = (await archive.snapshots.list("42", uid, theme, 0))[0]!;
    await archive.update({ qq: "42", uid }, async () => {}, () => ({ document: { ...panel, avatars: {
      [id]: { ...avatar, _lotus: { properties: [{ key: "atk", value: "1,200.0" }] } },
    } }, result: undefined }));
    expect(await query(`#装备快照 ${saved.id.slice(0, 8)} 胡桃面板 档案2`, context)).toMatchObject({ type: "image" });
    expect(rendered()?.avatars[id]?._lotus?.properties?.[0]?.value).toBe("1000");
    expect(comparison()).toMatchObject({ beforeLabel: "当前", afterLabel: "属性基准", values: {
      attributes: [{ key: "atk", before: 1200, after: 1000, delta: -200, percent: false }],
    } });
    const diff = await query(`#快照对比 ${saved.id.slice(0, 8)} 当前 档案2`, context);
    expect(typeof diff).toBe("string");
    expect(diff).toContain("1,000.0 → 1,200.0（差额 +200.0）");
    expect(diff).toContain("非历史战斗记录");
    expect((await archive.readPanel("42", uid, theme))?.avatars[id]?._lotus?.properties?.[0]?.value).toBe("1200");
  });
});


test("snapshot comparison pagination preserves every row while bounding each protocol reply", () => {
  const rows = Array.from({ length: 2001 }, (_, i) => `row-${i}`);
  const collected: string[] = [];
  for (let page = 1; page <= 17; page++) {
    const result = equipmentSnapshotComparisonPage(rows, page);
    expect(result.pages).toBe(17);
    expect(result.rows!.length).toBeLessThanOrEqual(120);
    expect(Math.ceil((result.rows!.length + 2) / 16)).toBeLessThanOrEqual(8);
    collected.push(...result.rows!);
  }
  expect(collected).toEqual(rows);
  expect(equipmentSnapshotComparisonPage(rows, 18).rows).toBeUndefined();
  expect(equipmentSnapshotComparisonPage(rows, 0).rows).toBeUndefined();
  expect(matchEquipmentSnapshot("#装备快照对比 aaaaaaaa 当前 第2页 档案2")).toMatchObject({ kind: "diff", page: 2, profileId: 2 });
  expect(matchEquipmentSnapshot("#快照对比 aaaaaaaa 第3页")).toMatchObject({ kind: "diff", page: 3 });
  expect(matchEquipmentSnapshot("#快照对比 aaaaaaaa 第0页")).toBeUndefined();
});

test("deleting a selected history or changing its current baseline during drawing suppresses stale comparison delivery", async () => {
  for (const action of ["delete", "baseline"] as const) await fixture(async ({ query, archive, context, setRenderHook }) => {
    await query("#保存装备快照 初始 档案2", context);
    const saved = (await archive.snapshots.list("42", uid, theme, 0))[0]!;
    setRenderHook(async () => {
      if (action === "delete") await archive.snapshots.remove("42", uid, theme, 0, [saved.id], async () => {});
      else await archive.update({ qq: "42", uid }, async () => {}, () => ({ document: { ...panel, avatars: {
        [id]: { ...avatar, weapon: { ...avatar.weapon!, level: 90 } },
      } }, result: undefined }));
    });
    const result = await query(`#装备快照 ${saved.id.slice(0, 8)} 胡桃面板 档案2`, context);
    expect(typeof result).toBe("string");
    expect(result).toContain("数据已变化");
  });
});


test("snapshot image budget failures return the existing precise size error instead of a generic failure", async () => {
  await fixture(async ({ query, archive, context, setRenderHook }) => {
    await query("#保存装备快照 初始 档案2", context);
    const saved = (await archive.snapshots.list("42", uid, theme, 0))[0]!;
    setRenderHook(async () => { throw new ImageSizeLimitError("fixture-image-budget"); });
    expect(await query(`#装备快照 ${saved.id.slice(0, 8)} 胡桃面板 档案2`, context)).toBe("fixture-image-budget");
  });
});
