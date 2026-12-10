import { protocolConversationKey } from "../../../lib/adapters/optional-protocol.ts";
import { expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProfileStore } from "@lotus-yunzai/account";
import { issueScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import { createAvatarPhotoLedger, type AvatarPhotoContext } from "./avatar-card-original.ts";
import { createPrivateAvatarPhotoStorage } from "./avatar-photo-storage.ts";
import type { ProtocolDeliveredReceipt } from "../../../lib/messages.ts";

test("opaque original receipts persist across ledger recreation and isolate owner, conversation, expiry and revocation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "genshin-opaque-photo-"));
  let now = Date.now(), current = true;
  const controller = new AbortController(), principal = "b".repeat(64), owner = `qqbot_${principal}`;
  const store = createProfileStore(join(directory, "profiles"), { scopedOwner: owner, current: () => current });
  const protocolMessage = { scope: { adapter: "qqbot", instance: "bot", account: "a" }, conversation: { kind: "group" as const, id: "room" },
    actor: "opaque-user", messageId: "request-id", parts: [], replyTo: "provider/card:id" };
  const cap = issueScopedBusinessIdentity({protocolActor:protocolMessage.actor, authRevision: "test-authorization-v1", realmKey: "a".repeat(64), principal, conversationKey: protocolConversationKey(protocolMessage), store, dataRoot: directory,
    storageOwnerKey: owner, current: () => current, signal: controller.signal });
  const guard = { owner, current: cap.current, signal: cap.signal };
  const storage = () => createPrivateAvatarPhotoStorage(join(directory, "receipts"), guard, () => now);
  const ledger = () => createAvatarPhotoLedger(storage(), controller.signal, () => now);
  const context: AvatarPhotoContext = { profileOwner: cap, protocolMessage };
  const receipt: ProtocolDeliveredReceipt = { ...protocolMessage, id: "provider/card:id", conversationKey: cap.conversationKey };
  const photo = { root: "gallery" as const, path: ["胡桃", "画.png"], sha256: "1".repeat(64) };
  const profile = { accountId: "1000000", uid: "100004042", region: "cn_gf01", gameBiz: "hk4e_cn", profileId: 1 };
  try {
    await ledger().protocolDelivered(context, { ...receipt, conversationKey: "wrong" }, photo, profile);
    expect(await ledger().find(context)).toBeUndefined();
    await ledger().protocolDelivered(context, receipt, photo, profile);
    expect(await ledger().find(context)).toMatchObject({ photo, owner: { ...profile, qq: owner } });
    expect(await ledger().find({ ...context, protocolMessage: { ...protocolMessage, replyTo: "other" } })).toBeUndefined();
    expect(await ledger().find({ ...context, profileOwner: { ...cap } })).toBeUndefined();
    const otherCap = issueScopedBusinessIdentity({protocolActor:protocolMessage.actor, authRevision: "test-authorization-v1", realmKey: cap.realmKey, principal, conversationKey: "other-room", store, dataRoot: directory,
      storageOwnerKey: owner, current: () => current, signal: controller.signal });
    expect(await ledger().find({ ...context, profileOwner: otherCap })).toBeUndefined();
    const reboundCap = issueScopedBusinessIdentity({protocolActor:protocolMessage.actor, authRevision: "test-authorization-v2", realmKey: cap.realmKey, principal,
      conversationKey: cap.conversationKey, store, dataRoot: directory, storageOwnerKey: owner, current: () => current, signal: controller.signal });
    expect(await ledger().find({ ...context, profileOwner: reboundCap })).toBeUndefined();
    now += 10800_000;
    expect(await ledger().find(context)).toBeUndefined();
    current = false;
    expect(await ledger().find(context)).toBeUndefined();
    await expect(storage().get("any")).rejects.toThrow("revoked");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("private original receipt storage rejects directory symlinks", async () => {
  const directory = await mkdtemp(join(tmpdir(), "genshin-photo-symlink-"));
  try {
    await symlink(directory, join(directory, "linked"));
    const storage = createPrivateAvatarPhotoStorage(join(directory, "linked", "receipts"), { owner: `qqbot_${"a".repeat(64)}`, current: () => true });
    await expect(storage.set("key", "value", 30)).rejects.toThrow("unsafe");
  } finally { await rm(directory, { recursive: true, force: true }); }
});
