import type { ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import { delegatedPanelOriginalGrant, isOriginalProfileOwner, type DelegatedPanelOriginalContext } from '../../../lib/delegated-panel-original.ts';
import { genshinScope } from "../scoped-context.ts";
import type { MessageEvent, ProtocolDeliveredReceipt } from "../../../lib/messages.ts";
import { isPanelPhoto, type PanelPhoto } from "./theme.ts";

export type AvatarPhotoContext = DelegatedPanelOriginalContext & Partial<Pick<MessageEvent, "self_id" | "user_id" | "group_id" |
  "protocolMessage" | "protocolOriginals" | "protocolOriginalPurpose" | "protocolDelegation" | "isDelegated" | "privateCredentialSignal" | "message_id" | "reply_id" | "lookupReply" | "lookupMediaReply">> & {
  readonly profileOwner?: ScopedBusinessIdentity;
  readonly normalizedMessage?: string;
  readonly msg?: string;
  readonly adapter?: string;
  readonly message_type?: string;
  readonly message?: string | readonly { readonly type: string; readonly id?: unknown }[];
  readonly groupOriginalSignal?: AbortSignal;
};

interface Owner {
  readonly qq?: string;
  readonly profileId: number;
  readonly uid: string;
  readonly region: string;
  readonly gameBiz: string;
  readonly accountId: string;
  readonly explicitUid?: true;
}

export interface AvatarPhotoRecord {
  readonly photo: PanelPhoto;
  readonly owner: Owner;
  readonly source: "card" | "request";
  readonly expiresAt: number;
}

export interface AvatarPhotoStorage {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string, lifetime: number): Promise<unknown>;
}

const lifetime = 3 * 60 * 60;
const capacity = 4096;

function positive(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value > 0;
}

function scope(context: AvatarPhotoContext): { adapter: "onebot" | "milky"; address: string } | undefined {
  const grant = delegatedPanelOriginalGrant(context);
  const { message_type: chat, self_id: bot, group_id: group } = context;
  const owner = grant?.actor ?? context.user_id;
  if ((context.isDelegated && !grant) || context.privateCredentialSignal?.aborted || context.groupOriginalSignal?.aborted ||
      !positive(bot) || !positive(owner) || (chat !== "group" && chat !== "private")) return;
  const peer = chat === "group" ? group : owner;
  if (!positive(peer)) return;
  const adapter = context.adapter ?? "onebot";
  if (adapter !== "onebot" && adapter !== "milky") return;
  return { adapter, address: `lotus-yunzai:genshin-avatar-original:${adapter}:${bot}:${chat}:${peer}:${owner}` };
}

function messageNumber(value: string | number | undefined, adapter: "onebot" | "milky") {
  const id = typeof value === "string" && /^-?(?:0|[1-9]\d{0,15})$/u.test(value) ? Number(value) : value;
  if (typeof id !== "number" || !Number.isSafeInteger(id)) return;
  if (adapter === "milky" ? id >= 0 : id !== 0 && id >= -2_147_483_648 && id <= 2_147_483_647) return id;
}

function decode(value: unknown, now: number, scopedOwner?: string): AvatarPhotoRecord | undefined {
  if (typeof value !== "string" || value.length > 4096) return;
  try {
    const record = JSON.parse(value) as Partial<AvatarPhotoRecord> | null;
    const owner = record?.owner;
    if (record && owner && isPanelPhoto(record.photo) && positive(owner.profileId) && owner.profileId <= 255 &&
        [owner.uid, owner.region, owner.gameBiz, owner.accountId].every(field => typeof field === "string" && field.length <= 64) &&
        (owner.qq === undefined || isOriginalProfileOwner(owner.qq) || owner.qq === scopedOwner) &&
        (owner.explicitUid === undefined || owner.explicitUid === true) &&
        (record.source === "card" || record.source === "request") && positive(record.expiresAt) &&
        record.expiresAt > now && record.expiresAt <= now + lifetime * 1000) return record as AvatarPhotoRecord;
  } catch {
    return;
  }
}

export function isAvatarOriginal(message: string) {
  return /^(?:#(?:原神)?|＃(?:原神)?)?原图$/u.test(message.trim());
}

export function createAvatarPhotoLedger(storage: AvatarPhotoStorage, signal: AbortSignal, now = Date.now) {
  const recent = new Map<string, AvatarPhotoRecord>();

  function remember(key: string, record: AvatarPhotoRecord) {
    recent.delete(key);
    recent.set(key, record);
    if (recent.size > capacity) recent.delete(recent.keys().next().value!);
  }

  async function save(key: string, record: AvatarPhotoRecord) {
    remember(key, record);
    try { await storage.set(key, JSON.stringify(record), lifetime); } catch { /* The in-process receipt remains valid. */ }
  }

  function opaque(context: AvatarPhotoContext) {
    const cap = genshinScope(context), message = context.protocolMessage;
    if (!cap || !message || context.isDelegated || signal.aborted || context.privateCredentialSignal?.aborted || context.groupOriginalSignal?.aborted) return;
    return { cap, message, address: JSON.stringify(["lotus-yunzai:genshin-avatar-original:qqbot", cap.realmKey, cap.owner, cap.authRevision, cap.conversationKey]) };
  }
  return {
    async protocolDelivered(context: AvatarPhotoContext, receipt: ProtocolDeliveredReceipt, photo: PanelPhoto, owner: Owner) {
      const room = opaque(context);
      if (!room || !isPanelPhoto(photo) || receipt.conversationKey !== room.cap.conversationKey ||
          JSON.stringify(receipt.scope) !== JSON.stringify(room.message.scope) ||
          JSON.stringify(receipt.conversation) !== JSON.stringify(room.message.conversation) ||
          receipt.actor !== room.message.actor || !receipt.id || receipt.id.length > 4096) return;
      owner = { ...owner, qq: room.cap.owner };
      const expiresAt = now() + lifetime * 1000;
      await room.cap.verify();
      await save(`${room.address}:${receipt.id}`, { photo, owner, source: "card", expiresAt });
      await room.cap.verify();
    },
    async delivered(context: AvatarPhotoContext, confirmed: number, photo: PanelPhoto, owner: Owner) {
      const room = scope(context);
      if (signal.aborted || !room || !isPanelPhoto(photo)) return;
      const sent = messageNumber(confirmed, room.adapter);
      if (sent === undefined) return;
      const received = messageNumber(context.message_id, room.adapter);
      const grant = delegatedPanelOriginalGrant(context);
      owner = grant ? { ...owner, qq: String(grant.owner) } : owner;
      const expiresAt = now() + lifetime * 1000;
      await Promise.all([
        save(`${room.address}:${sent}`, { photo, owner, source: "card", expiresAt }),
        received !== undefined && received !== sent
          ? save(`${room.address}:${received}`, { photo, owner, source: "request", expiresAt }) : undefined,
      ]);
    },
    async find(context: AvatarPhotoContext) {
      if (context.profileOwner !== undefined) {
        const scoped = opaque(context), id = scoped?.message.replyTo;
        if (!scoped || !id || id.length > 4096) return;
        const key = `${scoped.address}:${id}`;
        let record = recent.get(key);
        if (!record || record.expiresAt <= now()) {
          recent.delete(key);
          try { record = decode(await storage.get(key), now(), scoped.cap.owner); } catch { return; }
        }
        if (!record || record.owner.qq !== scoped.cap.owner || !scoped.cap.current() || signal.aborted) return;
        remember(key, record);
        return record;
      }
      const room = scope(context);
      const session = context.message_type === "group" ? context.groupOriginalSignal : context.privateCredentialSignal;
      if (context.isDelegated || signal.aborted || !room || !session || session.aborted || typeof context.message === "string" ||
          (!context.lookupMediaReply && !context.lookupReply)) return;
      const sources = context.message?.filter(part => part.type === "reply");
      const ref = sources?.[0]?.id;
      const id = messageNumber(context.reply_id, room.adapter);
      if (id === undefined || sources?.length !== 1 || (typeof ref !== "string" && typeof ref !== "number") || messageNumber(ref, room.adapter) !== id) return;
      const key = `${room.address}:${id}`;
      const local = recent.get(key);
      let record = local;
      if (!local || local.expiresAt <= now()) {
        recent.delete(key);
        try { record = decode(await storage.get(key), now()); } catch { return; }
      }
      if (!record || signal.aborted || session.aborted) return;
      const quote = await (context.lookupMediaReply ? context.lookupMediaReply(session) : context.lookupReply?.());
      const count = quote?.message.filter(part => part.type === "image").length;
      const author = record.source === "card" ? context.self_id : context.user_id;
      if (quote?.user_id !== author || count !== (record.source === "card" ? 1 : 0) || signal.aborted || session.aborted) return;
      remember(key, record);
      return record;
    },
  };
}
