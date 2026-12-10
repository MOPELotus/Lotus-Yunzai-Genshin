import { expect, test } from "bun:test";
import { createExecuteCrossFixture } from "../../../test/helpers/qqbot-execute-cross.ts";
import { createQqBotDelegatedOriginalRegistry } from "../../../lib/adapters/qqbot-delegated-original.ts";
import {getQqBotDelegatedOriginalSource} from "../../../lib/adapters/qqbot-execute.ts";
import type { MessageEvent } from "../../../lib/messages.ts";
import type { ProtocolIncomingMessage } from "../../../lib/adapters/optional-protocol.ts";
import { createGenshinAvatarCards } from "./avatar-card.ts";
import type { PanelPhoto, PanelTheme } from "./theme.ts";

const photo: PanelPhoto = { root: "gallery", path: ["胡桃", "fixture.png"], sha256: "1".repeat(64) };
const image = Uint8Array.of(137, 80, 78, 71);

test("real delegated GS receipt retrieves the B-owned original for approved A/B destination aliases only", async () => {
  const stop = new AbortController(), registry = createQqBotDelegatedOriginalRegistry({ signal: stop.signal });
  let reads = 0, delivered = 0, valid = false, cloneRejected = false;
  let duringRead: (() => Promise<void>) | undefined;
  const theme: PanelTheme = { characters: {}, artifacts: new Map(), artifactSets: new Map(), async picture() { return; },
    async readPhoto(selected) { expect(selected).toEqual(photo); reads++; await duringRead?.(); return image; } };
  const f = await createExecuteCrossFixture({ protocolOriginals: registry.registrar, queryCommand: "#胡桃面板", query: async context => {
    const cap = context.profileOwner!;
    const cards = createGenshinAvatarCards(cap.store, { async fetchGenshinPersonalRecord() { throw Error("unexpected network"); } },
      async () => ({ close() {} }), cap.signal, { directory: `${cap.dataRoot}/genshin/avatar-preferences`, scopedOwner: cap,
        theme: async () => theme, photoStorage: { async get() { return null; }, async set() { throw Error("delegated receipt must use host registry"); } } });
    return { type: "protocol-delivery", message: { type: "image", file: image }, async onDelivered(receipt) {
      const registration = { ...context, normalizedMessage: "#胡桃面板", protocolOriginals: registry.registrar };
      delivered++; const source = getQqBotDelegatedOriginalSource(registration,{game:"gs",profileId:1,uid:"100000002"}); valid=!!source;
      await cards.rememberProtocolPanelOriginal({ ...registration, protocolDelegation: undefined }, receipt, photo, 1, "100000002");
      await cards.rememberProtocolPanelOriginal(registration, receipt, { ...photo, sha256: "invalid" }, 1, "100000002");
      await cards.rememberProtocolPanelOriginal(registration, { ...receipt }, photo, 1, "100000002"); // A copied receipt is never trusted.
      cloneRejected = !await request(f.destinationA);
      await cards.rememberProtocolPanelOriginal(registration, receipt, photo, 1, "100000002");
    } };
  } });
  const received: unknown[] = [];
  const request = async (base: ProtocolIncomingMessage, id = "dest-receipt-1", scopeFrom = base) => {
    const message = { ...base, messageId: `original-${base.actor}-${received.length}`, replyTo: id, parts: [{ type: "text" as const, text: "#原图" }] };
    const cap = await f.profiles.resolveProfileScope(scopeFrom, f.signal);
    const event: MessageEvent = { msg: "#原图", raw_message: "#原图", message: "#原图", post_type: "message", message_type: "group",
      isGroup: true, isPrivate: false, isMaster: false, protocolMessage: message, profileOwner: cap,
      reply: async reply => { received.push(reply); return true; } };
    return registry.handle(event, cap);
  };
  try {
    await f.consent(); await f.deliver(f.sourceA, f.command, "b");
    expect(f.destinationSent).toHaveLength(1); expect(delivered).toBe(1); expect(valid).toBe(true); expect(cloneRejected).toBe(true);
    expect(await request(f.sourceA)).toBe(false);
    expect(await request({ ...f.destinationA, actor: "outsider" })).toBe(false);
    expect(await request(f.destinationA, "unknown-receipt")).toBe(false);
    expect(await request(f.destinationA, "dest-receipt-1", f.destinationB)).toBe(false);
    expect(reads).toBe(0);
    expect(await request(f.destinationA)).toBe(true);
    expect(await request(f.destinationB)).toBe(true);
    expect(received).toEqual([{ type: "image", file: image }, { type: "image", file: image }]);
    expect(reads).toBe(2);
    duringRead = async () => { await f.profiles.revokeProtocolScope(f.destinationB.scope, f.destinationB.conversation, f.destinationB.actor, { eventId: "revoked-original-owner" }); };
    expect(await request(f.destinationA)).toBe(true); // Entered while current; revoked during the actual image read.
    expect(reads).toBe(3);
    expect(received.filter(reply => typeof reply === "object" && reply !== null && "type" in reply && reply.type === "image")).toHaveLength(2);
    expect(await request(f.destinationA)).toBe(false);
  } finally { registry.close(); stop.abort(); await f.close(); }
}, 30_000);
