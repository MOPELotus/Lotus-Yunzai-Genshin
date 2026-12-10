import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import { lockFile } from "../../../lib/file-lock.ts";
import { createWishCommands } from "./commands.ts";
import { createWishPoolSource } from "./pools.ts";
import { createWishReincarnation } from "./reincarnation.ts";
import { createGenshinGachaHistoryStore } from "../gacha-store.ts";
import { genshinGachaPools } from "../../../packages/hoyo-client/genshin-gacha.ts";
import { createGenshinWorldBossRanking } from "../world-boss-ranking.ts";
import { createGenshinGachaRepair } from "../gacha-repair.ts";

const owner = `qqbot_${"a".repeat(64)}`;
function identity(root: string, conversationKey = "channel-one", current = () => true, permissions: readonly ("game-settings")[] = []) {
  return issueScopedBusinessIdentity({protocolActor:"synthetic-actor", realmKey: "b".repeat(64), principal: "a".repeat(64), conversationKey, authRevision: "fixture-revision",
    storageOwnerKey: owner, dataRoot: root, store: {} as never, current, permissions, signal: new AbortController().signal });
}
const time = Date.parse("2026-09-06T16:00:00+08:00");
const poolSource = createWishPoolSource({ themeDirectory: "/nonexistent", legacyDirectory: "" });

test("QQBot wishes share only owner balance and separate trusted conversations without QQ IDs", async () => {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-wish-"));
  try {
    const a = identity(root), b = identity(root, "channel-two");
    const command = createWishCommands({ lockFile, signal: a.signal, storeDirectory: root, scopedOwner: a,
      poolSource, now: () => time, random: () => 0.999, render: async () => { throw Error("text-only test"); } });
    const context = (profileOwner = a) => ({ profileOwner, isMaster: true, message_type: "guild" as const });
    expect(await command("#单抽", context())).toContain("角色池");
    expect(await command("#单抽", context(b))).toContain("角色池");
    const document = JSON.parse(await readFile(join(root, owner, "1.json"), "utf8"));
    expect(document.balance.pink).toBe(98); // scoped isMaster never grants free draws
    expect(Object.keys(document.conversations)).toHaveLength(2);
    for (const scope of [a,b]) {
      const key = `qqbot_${createHash("sha256").update(JSON.stringify([scope.realmKey,scope.owner,scope.conversationKey])).digest("hex")}`;
      expect(document.conversations[key].session.role.num5).toBe(1);
    }
    expect(await command("#单抽", { user_id: 42, profileOwner: {} as never })).not.toContain("角色池");
    a.abort();
    expect(await command("#单抽", context())).not.toContain("角色池");
    expect(JSON.parse(await readFile(join(root, owner, "1.json"), "utf8")).balance.pink).toBe(98);
  } finally { await rm(root, {recursive:true,force:true}); }
});

test("QQBot reincarnation persists scoped cooldown and cannot use numeric master privilege", async () => {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-reincarnation-"));
  try {
    const scope = identity(root);
    let rendered = 0;
    const run = createWishReincarnation({ lockFile, signal: scope.signal, scopedOwner: scope,
      stateDirectory: root, legacyDirectory: "", now: () => time, random: () => 0,
      readSettings: async () => ({ reincarnationMinutes: 30 }),
      render: async options => { rendered++; expect(await options.avatarBytes?.("42", { signal: scope.signal })).toBeUndefined(); return {png:Buffer.from("mock")} as never; } });
    const context = { profileOwner: scope, isMaster: true };
    await run(context); await run(context);
    expect(rendered).toBe(1);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test("scoped gacha stores and repair require exact owner and revoke reads/writes", async () => {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-gacha-"));
  try {
    const scope = identity(root);
    const legacy = createGenshinGachaHistoryStore(join(root,"legacy"), lockFile);
    await expect(legacy.read(owner,"123456789")).rejects.toThrow();
    const history = createGenshinGachaHistoryStore(join(root,"scoped"), lockFile, scope);
    expect(await history.read(owner,"123456789")).toEqual({});
    await expect(history.read("42","123456789")).rejects.toThrow();
    const repair = createGenshinGachaRepair(join(root,"repair.sqlite"), async()=>{throw Error("not called");}, lockFile, ()=>time, scope);
    repair.set(owner,true);
    expect(()=>repair.set("42",true)).toThrow();
    scope.abort();
    await expect(history.read(owner,"123456789")).rejects.toThrow();
    expect(()=>repair.set(owner,false)).toThrow();
  } finally { await rm(root,{recursive:true,force:true}); }
});


test("scoped gacha merges same UID independently and rejects revoked publication", async () => {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-merge-"));
  try {
    const a = identity(root), secondOwner = `qqbot_${"c".repeat(64)}`;
    const b = { owner: secondOwner, current: () => true, signal: new AbortController().signal };
    const historyA = createGenshinGachaHistoryStore(root, lockFile, a);
    const historyB = createGenshinGachaHistoryStore(root, lockFile, b);
    const uid = "123456789";
    const snapshot = (id: string) => ({ uid, region: "cn_gf01", pools: genshinGachaPools.map(pool => ({...pool,
      records: pool.type === 301 ? [{id,uid,gacha_type:"301" as const}] : [] })) });
    await historyA.merge({qq:owner,uid}, snapshot("100"), async()=>{});
    await historyB.merge({qq:secondOwner,uid}, snapshot("200"), async()=>{});
    expect((await historyA.read(owner,uid))[301]?.map((item: any)=>item.id)).toEqual(["100"]);
    expect((await historyB.read(secondOwner,uid))[301]?.map((item: any)=>item.id)).toEqual(["200"]);
    await expect(historyA.merge({qq:owner,uid}, snapshot("300"), async()=>{}, publish=>{a.abort(); publish();})).rejects.toThrow();
    const disk = JSON.parse(await readFile(join(root,owner,uid,"301.json"),"utf8"));
    expect(disk.map((item:any)=>item.id)).toEqual(["100"]);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test("world boss scoped archive never reads another owner and revokes reads", async () => {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-boss-"));
  try {
    const scope = identity(root), uid = "123456789", region = "cn_gf01";
    const ranking = createGenshinWorldBossRanking(root, lockFile, scope);
    await ranking.record({qq:owner,uid,region}, {uid,region,status:"available",groups:[{name:"test",bosses:[{name:"boss",killCount:3}]}]} as never, time, async()=>{});
    expect(await ranking.rank()).toEqual([{name:"boss",killCount:3,uid}]);
    await expect(ranking.record({qq:"42",uid,region}, {uid,region,status:"available",groups:[]} as never,time+1,async()=>{})).rejects.toThrow();
    scope.abort();
    await expect(ranking.rank()).rejects.toThrow();
  } finally { await rm(root,{recursive:true,force:true}); }
});


test("scoped game-settings permission enables administration without QQ and revocation prevents commit", async () => {
  const root = await mkdtemp(join(tmpdir(), "genshin-scoped-admin-"));
  try {
    const {parseWishSettings} = await import("../../../lib/genshin-wish-settings-model.ts");
    const denied = identity(root), allowed = identity(root, "operator", () => true, ["game-settings"]);
    let settings = parseWishSettings({}), writes = 0, revokeBeforeCommit = false;
    const command = createWishCommands({lockFile,signal:new AbortController().signal,storeDirectory:root,scopedOwner:allowed,poolSource,
      readSettings:async()=>settings,
      saveSettings:async(update,active)=>{if(revokeBeforeCommit)allowed.abort();if(!active())throw new DOMException("revoked","AbortError");settings=update(settings);writes++;return settings;}});
    const noPermission = {profileOwner:denied,isMaster:true};
    const before = await command("#抽卡设置 百连 开启",noPermission);
    expect(typeof before).toBe("string"); expect(writes).toBe(0);
    await command("#抽卡设置 百连 开启",{profileOwner:allowed});
    expect(settings.multiple).toBe(true); expect(writes).toBe(1);
    await command("#设置抽卡 粉球 77",{profileOwner:allowed});
    expect(writes).toBe(2);
    expect(Object.values(settings.groups).some(group=>group.pink===77)).toBe(true);
    await command("#抽卡设置 百连 关闭",{profileOwner:allowed,isDelegated:true});
    expect(writes).toBe(2); expect(settings.multiple).toBe(true);
    revokeBeforeCommit=true;
    await command("#抽卡设置 百连 关闭",{profileOwner:allowed});
    expect(writes).toBe(2); expect(settings.multiple).toBe(true);
  } finally { await rm(root,{recursive:true,force:true}); }
});


test("wish settings conversation key validation admits exact opaque hashes only", async () => {
  const {validWishGroup,parseWishSettings} = await import("../../../lib/genshin-wish-settings-model.ts");
  expect(validWishGroup("12345")).toBe(true);
  expect(validWishGroup(owner)).toBe(true);
  for (const bad of ["qqbot_42","qqbot_"+"a".repeat(63),"../42","0","private"]) expect(validWishGroup(bad)).toBe(false);
  const settings=parseWishSettings({groups:{[owner]:{pink:77}}});
  expect(settings.groups[owner]?.pink).toBe(77);
});
