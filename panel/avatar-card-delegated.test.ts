import { expect, test } from "bun:test";
import { createExecuteHereFixture } from "../../../test/helpers/qqbot-execute-here.ts";
import { createQqBotDelegatedOriginalRegistry, registerQqBotDelegatedOriginal } from "../../../lib/adapters/qqbot-delegated-original.ts";
import { getQqBotDelegatedOriginalSource } from "../../../lib/adapters/qqbot-execute.ts";
import { maxChatFileBytes } from "../../../lib/chat-files.ts";
import { createGenshinAvatarCards } from "./avatar-card.ts";
import type { PanelPhoto, PanelTheme } from "./theme.ts";
import type { MessageEvent } from "../../../lib/messages.ts";

const photo: PanelPhoto = { root: "gallery", path: ["胡桃", "fixture.png"], sha256: "1".repeat(64) };
const image = Uint8Array.of(137, 80, 78, 71);
type Fixture = Awaited<ReturnType<typeof createExecuteHereFixture>>;

function cardsFor(context: MessageEvent, read: () => Promise<Uint8Array>, storageWrites: () => void) {
  const cap = context.profileOwner!;
  const theme: PanelTheme = { characters: {}, artifacts: new Map(), artifactSets: new Map(), async picture() { return; },
    async readPhoto(selected) { expect(selected).toEqual(photo); return read(); } };
  return createGenshinAvatarCards(cap.store, { async fetchGenshinPersonalRecord() { throw Error("unexpected-fixture-network"); } },
    async () => ({ close() {} }), cap.signal, { directory: `${cap.dataRoot}/genshin/avatar-preferences`, scopedOwner: cap,
      theme: async () => theme, photoStorage: { async get() { return null; }, async set() { storageWrites(); throw Error("delegated-receipt-used-normal-ledger"); } } });
}

test("confirmed same-conversation QQBot GS originals use only the actual actor receipt and remain revocable", async () => {
  const stop = new AbortController(), registry = createQqBotDelegatedOriginalRegistry({ signal: stop.signal });
  let f!: Fixture, reads = 0, callbacks = 0, storageWrites = 0;
  let invalidContextRejected = false, copiedReceiptRejected = false, mutatedReceiptRejected = false, wrongOwnerRejected = false;
  let duringRead: (() => Promise<void>) | undefined, callbackFailure: unknown;
  try {
    f = await createExecuteHereFixture({ originals: registry, query: async context => {
      expect(context.isDelegated).toBe(true);
      expect(context.protocolMessage?.actor).toBe("a");
      const cards = cardsFor(context, async () => { reads++; await duringRead?.(); return image; }, () => { storageWrites++; });
      return { type: "protocol-delivery", message: { type: "image", file: image }, async onDelivered(receipt) {
        callbacks++;
        try {
        const source = getQqBotDelegatedOriginalSource(context, { game: "gs", profileId: 1, uid: "100000002" });
        expect(source).toBeDefined();
        for (const selection of [{ game: "gs", profileId: 2, uid: "100000002" }, { game: "gs", profileId: 1, uid: "100000001" },
          { game: "gs", profileId: 1, uid: "100000002", region: "os_usa" }, { game: "gs", profileId: 1, uid: "100000002", gameBiz: "hk4e_global" }] as const) {
          expect(getQqBotDelegatedOriginalSource(context, selection)).toBeUndefined();
        }
        await cards.rememberProtocolPanelOriginal({ ...context, protocolDelegation: undefined }, receipt, photo, 1, "100000002");
        invalidContextRejected = !await f.requestOriginal(f.sourceA, receipt.id);
        await registerQqBotDelegatedOriginal(context, receipt, { game: "gs", owner: "wrong-owner", profileId: 1, uid: "100000002", region: "cn_gf01", gameBiz: "hk4e_cn" }, async () => ({ type: "image", file: image }), { lifetimeMs: 60_000 });
        wrongOwnerRejected = !await f.requestOriginal(f.sourceA, receipt.id);
        await cards.rememberProtocolPanelOriginal(context, { ...receipt }, photo, 1, "100000002");
        copiedReceiptRejected = !await f.requestOriginal(f.sourceA, receipt.id);
        const originalId = receipt.id;
        if (Reflect.set(receipt, "id", originalId + ":mutated")) {
          await cards.rememberProtocolPanelOriginal(context, receipt, photo, 1, "100000002");
          mutatedReceiptRejected = !await f.requestOriginal(f.sourceA, receipt.id);
          Reflect.set(receipt, "id", originalId);
        } else mutatedReceiptRejected = true;
        await cards.rememberProtocolPanelOriginal(context, receipt, { ...photo, sha256: "invalid" }, 1, "100000002");
        expect(await f.requestOriginal(f.sourceA, originalId)).toBe(false);
        await cards.rememberProtocolPanelOriginal(context, receipt, photo, 1, "100000002");
        } catch (error) { callbackFailure = error; throw error; }
      } };
    } });
    const code = await f.consent();
    expect(f.queryEvents).toHaveLength(0);
    expect(f.imageSends()).toHaveLength(0);
    for (const command of ["#代 群=私聊 间隔=0 -- #胡桃面板", "#代 群=全部群 间隔=0 -- #胡桃面板", "#代 间隔=0 -- #天气广州"]) {
      await f.deliver(f.sourceA, command, "b");
      expect(f.queryEvents).toHaveLength(0);
    }
    expect(await f.deliver(f.sourceA, f.command, "b")).toBe(true);
    if (callbackFailure) throw callbackFailure;
    expect(callbacks).toBe(1);
    expect(invalidContextRejected && wrongOwnerRejected && copiedReceiptRejected && mutatedReceiptRejected).toBe(true);
    expect(f.imageSends()).toHaveLength(1);
    expect(await f.requestOriginal({ ...f.sourceA, actor: "outsider" })).toBe(false);
    expect(await f.requestOriginal(f.sourceB)).toBe(false);
    expect(await f.requestOriginal({ ...f.sourceA, conversation: { ...f.sourceA.conversation, id: "another-group" } })).toBe(false);
    expect(await f.requestOriginal({ ...f.sourceA, scope: { ...f.sourceA.scope, instance: "another-instance" } })).toBe(false);
    expect(await f.requestOriginal(f.sourceA, "unknown-receipt")).toBe(false);
    expect(reads).toBe(0);
    expect(await f.requestOriginal()).toBe(true);
    expect(reads).toBe(1);
    expect(f.imageSends()).toHaveLength(2);
    const sent = f.imageSends().at(-1)!;
    expect(sent.parts).toContainEqual({ type: "image", bytes: image, name: "image.bin" });
    duringRead = async () => { await f.profiles.revokeProtocolScope(f.sourceB.scope, f.sourceB.conversation, f.sourceB.actor, { eventId: "revoked-during-original-read" }); };
    expect(await f.requestOriginal()).toBe(true);
    expect(reads).toBe(2);
    expect(f.imageSends()).toHaveLength(2);
    expect(await f.requestOriginal()).toBe(false);
    expect(storageWrites).toBe(0);
    expect(f.networkRequests).toBe(0);
    expect(code).toMatch(/^[a-f0-9]{32}$/u);
  } finally { registry.close(); stop.abort(); await f?.close(); }
}, 30_000);

test("delegated GS originals keep inline and hard byte limits even for a non-finite inline setting", async () => {
  const stop = new AbortController(), registry = createQqBotDelegatedOriginalRegistry({ signal: stop.signal });
  let f!: Fixture, bytes = image, reads = 0;
  try {
    f = await createExecuteHereFixture({ originals: registry, query: async context => {
      const cards = cardsFor(context, async () => { reads++; return bytes; }, () => { throw Error("unexpected-normal-original-ledger"); });
      return { type: "protocol-delivery", message: { type: "image", file: image }, onDelivered: receipt => cards.rememberProtocolPanelOriginal(context, receipt, photo, 1, "100000002") };
    } });
    await f.consent(); await f.deliver(f.sourceA, f.command, "b");
    f.setInlineImageByteLimit(image.byteLength - 1);
    expect(await f.requestOriginal()).toBe(true);
    expect(f.imageSends()).toHaveLength(1);
    bytes = new Uint8Array(maxChatFileBytes + 1);
    f.setInlineImageByteLimit(Number.NaN);
    expect(await f.requestOriginal()).toBe(true);
    expect(f.imageSends()).toHaveLength(1);
    bytes = image; f.setInlineImageByteLimit(undefined);
    expect(await f.requestOriginal()).toBe(true);
    expect(f.imageSends()).toHaveLength(2);
    expect(reads).toBe(3);
    expect(f.networkRequests).toBe(0);
  } finally { registry.close(); stop.abort(); await f?.close(); }
}, 30_000);

test("revoking the target after original reading but before dispatcher delivery suppresses the image", async () => {
  const stop = new AbortController(), registry = createQqBotDelegatedOriginalRegistry({ signal: stop.signal });
  let f!: Fixture, reads = 0;
  try {
    f = await createExecuteHereFixture({ originals: registry, query: async context => {
      const cards = cardsFor(context, async () => { reads++; return image; }, () => { throw Error("unexpected-normal-original-ledger"); });
      return { type: "protocol-delivery", message: { type: "image", file: image }, onDelivered: receipt => cards.rememberProtocolPanelOriginal(context, receipt, photo, 1, "100000002") };
    } });
    await f.consent(); await f.deliver(f.sourceA, f.command, "b");
    f.setBeforeReply(async () => { await f.profiles.revokeProtocolScope(f.sourceB.scope, f.sourceB.conversation, f.sourceB.actor, { eventId: "revoked-before-original-delivery" }); });
    expect(await f.requestOriginal()).toBe(true);
    expect(reads).toBe(1);
    expect(f.imageSends()).toHaveLength(1);
    expect(f.networkRequests).toBe(0);
  } finally { registry.close(); stop.abort(); await f?.close(); }
}, 30_000);

test.each([{ status: "accepted" as const }, { status: "rejected" as const }, { status: "unknown" as const }])(
  "an unconfirmed provider receipt cannot register delegated GS originals: %j", async providerReceipt => {
    const stop = new AbortController(), registry = createQqBotDelegatedOriginalRegistry({ signal: stop.signal });
    let f!: Fixture, callbacks = 0;
    try {
      f = await createExecuteHereFixture({ originals: registry, query: async context => {
        const cards = cardsFor(context, async () => { throw Error("unexpected-original-read"); }, () => { throw Error("unexpected-normal-original-ledger"); });
        return { type: "protocol-delivery", message: { type: "image", file: image }, async onDelivered(receipt) { callbacks++; await cards.rememberProtocolPanelOriginal(context, receipt, photo, 1, "100000002"); } };
      } });
      await f.consent(); f.setImageReceipt(providerReceipt); await f.deliver(f.sourceA, f.command, "b");
      expect(callbacks).toBe(0);
      expect(await f.requestOriginal(f.sourceA, "fabricated-receipt")).toBe(false);
      expect(f.networkRequests).toBe(0);
    } finally { registry.close(); stop.abort(); await f?.close(); }
  }, 30_000);
