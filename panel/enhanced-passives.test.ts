import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import { lockFile } from "../../../lib/file-lock.ts";
import type { ChatFile } from "../../../lib/chat-files.ts";
import { createPanelTransferReceiver, createPanelTransferSource } from "../../../lib/panel-transfer.ts";
import { matchPanelTransferCommand, type TransferContext } from "../../../lib/panel-transfer-command.ts";
import { buildConstellationChange } from "./equipment-change.ts";
import { enhancedPassiveInputLimit, enhancedPassiveInputMaxId, readTravelerEnhancedProudSkills } from "./enhanced-passives.ts";
import { officialPanel, readPanel } from "./model.ts";
import { createGenshinPanelArchive } from "./panel.ts";
import { createGenshinPanelExport } from "./panel-file.ts";
import { createGenshinPanelTransfer } from "./panel-transfer.ts";
import { normalizeGenshinShowcase } from "./showcase-client.ts";
import { createGenshinShowcaseStorage } from "./showcase-storage.ts";
import { createEquipmentSnapshotStore, equipmentSnapshotPanel } from "./snapshot-store.ts";
import type { PanelTheme } from "./theme.ts";

const uid = "100123456", traveler = 10000005, unknownId = 1_234_567;
const reported = [85_101, unknownId];
const catalog: PanelTheme = {
  characters: { [traveler]: { name: "空", elem: "anemo" }, 10000007: { name: "荧", elem: "anemo" },
    20000000: { name: "旅行者", elem: "anemo" }, 10000046: { name: "胡桃", elem: "pyro" } },
  artifacts: new Map(), artifactSets: new Map(), async picture() { return undefined; },
};
function showcase(id: number = traveler, field: unknown = reported, present = true) {
  return normalizeGenshinShowcase({ uid, provider: "enka" }, { avatarInfoList: [{ avatarId: id,
    propMap: { 4001: { val: "90" }, 1002: { val: "6" } }, skillLevelMap: { 10067: 8, 10068: 9 },
    talentIdList: [], equipList: [{ itemId: 11501, flat: { itemType: "ITEM_WEAPON" },
      weapon: { level: 90, promoteLevel: 6, affixMap: { 111501: 0 } } }], fightPropMap: { 2001: 1234, 20: 0.5 },
    ...(present && { enhancedProudSkillList: field }),
  }] }, catalog, () => "风鹰剑", 2000)!;
}
async function workspace(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "lotus-traveler-enhanced-"));
  try { await run(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

test("enhanced passive input bounds are local, preserve unknown IDs, and distinguish missing from empty", () => {
  expect(readTravelerEnhancedProudSkills(traveler, undefined)).toBeUndefined();
  expect(readTravelerEnhancedProudSkills(traveler, [])).toEqual([]);
  for (const id of [10000005, 10000007, 20000000]) {
    expect(readTravelerEnhancedProudSkills(id, [unknownId, 85101, unknownId])).toEqual(reported);
  }
  expect(readTravelerEnhancedProudSkills(10000046, reported)).toBeUndefined();
  expect(readTravelerEnhancedProudSkills(traveler, [enhancedPassiveInputMaxId])).toEqual([enhancedPassiveInputMaxId]);
  for (const invalid of [null, {}, "85101", ["85101"], [0], [-1], [1.5], [NaN], [Infinity],
    [enhancedPassiveInputMaxId + 1], Array(enhancedPassiveInputLimit + 1).fill(85101)]) {
    expect(readTravelerEnhancedProudSkills(traveler, invalid)).toBeUndefined();
  }
});

test("showcase normalization and JSON rereads keep the traveler field without changing stats or skill levels", () => {
  const before = showcase(traveler, undefined, false), after = showcase();
  const avatar = after.avatars[traveler]!;
  expect(avatar.enhancedProudSkillList).toEqual(reported);
  expect(avatar.talent).toEqual(before.avatars[traveler]!.talent);
  expect(avatar._lotus).toEqual(before.avatars[traveler]!._lotus);
  expect(avatar._lotus).not.toHaveProperty("enhancedProudSkillList");
  expect(readPanel(uid, JSON.parse(JSON.stringify(after)), catalog)?.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
  expect(readPanel(uid, JSON.parse(JSON.stringify(showcase(traveler, []))), catalog)?.avatars[traveler]?.enhancedProudSkillList).toEqual([]);
  expect(readPanel(uid, JSON.parse(JSON.stringify(before)), catalog)?.avatars[traveler]?.enhancedProudSkillList).toBeUndefined();
  expect(showcase(10000046).avatars[10000046]?.enhancedProudSkillList).toBeUndefined();
  const changed = buildConstellationChange({ ...avatar, cons: 0 }, 6, catalog);
  if ("message" in changed) throw new Error(changed.message);
  expect(changed.avatar._lotus).toBeUndefined();
  expect(changed.avatar.enhancedProudSkillList).toEqual(reported);
});

test("official replacement never inherits an unreported list across refreshes or element changes", () => {
  const before = showcase();
  for (const element of ["Anemo", "Geo"]) {
    const next = officialPanel(uid, [{ base: { id: traveler, name: "空", level: 90, element }, skills: [] }], catalog, 3000);
    const merged = { uid, avatars: { ...before.avatars, ...next.avatars } };
    expect(readPanel(uid, JSON.parse(JSON.stringify(merged)), catalog)?.avatars[traveler]?.enhancedProudSkillList).toBeUndefined();
    expect(before.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
  }
  const explicit = officialPanel(uid, [{ base: { id: traveler, name: "空", level: 90, element: "Geo" },
    enhancedProudSkillList: [], skills: [] }], catalog, 3000);
  expect(explicit.avatars[traveler]?.enhancedProudSkillList).toEqual([]);
});

test("private current archive, showcase archive and equipment history roundtrip the same canonical data", async () => {
  await workspace(async directory => {
    const panel = showcase(), archive = createGenshinPanelArchive(lockFile, { archiveDirectory: join(directory, "panels"), legacyDirectory: "" });
    await archive.update({ qq: "42", uid }, async () => {}, () => ({ document: panel, result: undefined }));
    expect((await archive.readPanel("42", uid, catalog))?.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
    const publicArchive = createGenshinShowcaseStorage(join(directory, "panels"), lockFile);
    await publicArchive.replace("42", panel, await publicArchive.baseline("42", uid), async () => {});
    expect((await publicArchive.read("42", uid, catalog))?.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
    const history = createEquipmentSnapshotStore(join(directory, "history"), lockFile);
    await history.save("42", panel, catalog, 0, "manual", "fixture", 3000, async () => {});
    const recorded = (await history.list("42", uid, catalog, 0))[0]!.panel;
    expect(recorded.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
    expect(recorded.avatars[traveler]?._lotus).toEqual(panel.avatars[traveler]!._lotus);
    expect(equipmentSnapshotPanel(panel).avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
    const empty = showcase(traveler, []);
    await history.save("42", empty, catalog, 0, "manual", "empty", 3001, async () => {});
    expect((await history.list("42", uid, catalog, 0))[0]?.panel.avatars[traveler]?.enhancedProudSkillList).toEqual([]);
  });
});

test("native file export and authenticated transfer import preserve traveler data without copying credentials", async () => {
  await workspace(async directory => {
    const controller = new AbortController();
    try {
      await writeFile(join(directory, "42-2.yaml"), Bun.YAML.stringify({ user: { qq: "42" }, profile: { id: 2 }, account: {
        stuid: "90042", stoken: "fixture-secret", cookie: "account_id=90042;cookie_token=fixture-secret",
        current_uid: { gs: uid }, game_roles: { gs: [{ uid, region: "cn_gf01", game_biz: "hk4e_cn" }] },
      } }));
      const profiles = createProfileStore(directory), archive = createGenshinPanelArchive(lockFile, { archiveDirectory: join(directory, "source"), legacyDirectory: "" });
      const dest = createGenshinPanelArchive(lockFile, { archiveDirectory: join(directory, "dest"), legacyDirectory: "" });
      const panel = showcase();
      await archive.update({ qq: "42", uid }, async () => {}, () => ({ document: panel, result: undefined }));
      let file: ChatFile | undefined;
      const exported = createGenshinPanelExport(profiles, archive, controller.signal, async () => catalog);
      await exported({ profileId: 2 }, { message_type: "private", user_id: 42, self_id: 99, privateCredentialSignal: controller.signal,
        async uploadFile(value) { file = value; return "confirmed"; } });
      expect(file).toBeDefined();
      const bytes = new TextDecoder().decode(file!.bytes);
      expect(bytes).not.toContain("fixture-secret");
      expect(readPanel(uid, JSON.parse(bytes), catalog, true)?.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
      const origin = "https://enhanced-passives.example.invalid";
      const source = createPanelTransferSource({ publicOrigin: origin, signal: controller.signal });
      const receive = createPanelTransferReceiver({ peers: [origin], async transport(url, init) { return source.serve(new Request(url, init))!; } });
      const from = createGenshinPanelTransfer(profiles, archive, controller.signal, async () => catalog);
      const to = createGenshinPanelTransfer(profiles, dest, controller.signal, async () => catalog);
      let code = "";
      const context = { message_type: "private", user_id: 42, self_id: 99, privateCredentialSignal: controller.signal,
        panelTransfer: { exportLevel: 1, importLevel: 1, source, receive },
        reply(value) { code = value.split(" ").at(-1)!; return true; } } satisfies TransferContext;
      await from(matchPanelTransferCommand("#导出面板数据 档案2")!, context);
      await to(matchPanelTransferCommand(`#导入面板数据 ${code} 档案2`)!, { ...context, self_id: 100 });
      expect((await dest.readPanel("42", uid, catalog))?.avatars[traveler]?.enhancedProudSkillList).toEqual(reported);
    } finally { controller.abort(); }
  });
});
