import { randomBytes } from "node:crypto";
import { gameCommandProfileId, MAX_PROFILE_ID, ProfileError, type createProfileStore } from "@lotus-yunzai/account";
import { createTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
import {
  bindHoYoLabGenshinMimo, HoYoLabMimoError, readHoYoLabGenshinMimo,
  readHoYoLabGenshinServerAccount, readHoYoLabGenshinServers,
  type HoYoLabMimoRole, type HoYoLabMimoState,
} from "../../packages/hoyo-client/hoyolab-mimo.ts";
import type { HoyoTransport } from "../../packages/hoyo-client/credentials.ts";
import { genshinCommandOwner, genshinScope, genshinScopedSignal, genshinSessionKey, type GenshinScopedContext } from "./scoped-context.ts";

const $t = createTranslator("genshin", messageCatalog.messages);
const command = /^#原神MIMO(服务器|帮助|绑定\s+(os_(?:usa|euro|asia|cht))|确认绑定\s+([a-f0-9]{12}))?(?:\s+档案\s*([1-9]\d{0,2}))?$/iu;
const lifetime = 5 * 60_000;

export function matchGenshinMimo(message: string) {
  const match = command.exec(message.trim().replace(/^＃/u, "#"));
  if (!match) return;
  const profileId = gameCommandProfileId("gs", match[4]);
  if (match[2]) return { kind: "prepare", region: match[2].toLowerCase(), profileId } as const;
  if (match[3]) return { kind: "confirm", code: match[3].toLowerCase(), profileId } as const;
  return { kind: match[1] === "服务器" ? "servers" : match[1] === "帮助" ? "help" : "status", profileId } as const;
}

interface MimoContext extends GenshinScopedContext {
  readonly message_type?: string;
  readonly isDelegated?: boolean;
}
interface Pending {
  readonly code: string; readonly createdAt: number; readonly revision: string; readonly accountId: string;
  readonly role: HoYoLabMimoRole; readonly state: HoYoLabMimoState;
}

export function createGenshinMimoCommand(profiles: Pick<ReturnType<typeof createProfileStore>, "requestContexts">, lifecycle: AbortSignal,
  { transport = fetch, now = Date.now }: { readonly transport?: HoyoTransport; readonly now?: () => number } = {}) {
  const pending = new Map<string, Pending>(), active = new Set<string>();
  const privateSessions = new WeakMap<AbortSignal, string>();
  lifecycle.addEventListener("abort", () => pending.clear(), { once: true });
  async function readAccount(owner: string, profileId: number) {
    const sources = await profiles.requestContexts(owner, profileId, ["gs"]);
    const source = sources.find(item => item.qq === owner && item.profileId === profileId && item.game === "gs" &&
      item.role.gameBiz === "hk4e_global" && item.international);
    if (!source?.international) throw new HoYoLabMimoError("account");
    return { source, accountId: source.international.accountId };
  }
  return async (input: NonNullable<ReturnType<typeof matchGenshinMimo>>, context: MimoContext) => {
    if (input.kind === "help") return "https://www.lotusshared.cn/yunzai/";
    const scope = genshinScope(context), qq = genshinCommandOwner(context);
    if (lifecycle.aborted || context.privateCredentialSignal?.aborted || scope?.signal.aborted) return;
    const scopedSession = genshinSessionKey(context);
    const privateSignal = context.privateCredentialSignal;
    if (!qq || context.isDelegated || context.message_type !== "private" ||
        (context.profileOwner !== undefined ? !scope || !scopedSession : !privateSignal)) return $t("mimo.privateOnly");
    if (input.profileId < 1 || input.profileId > MAX_PROFILE_ID) return $t("mimo.osRequired");
    let conversation = scopedSession;
    if (!conversation && privateSignal) {
      conversation = privateSessions.get(privateSignal);
      if (!conversation) { conversation = randomBytes(16).toString("hex"); privateSessions.set(privateSignal, conversation); }
    }
    const sessionKey = JSON.stringify([conversation, qq, input.profileId]);
    const signal = genshinScopedSignal(context, lifecycle);
    let operationKey: string | undefined;
    try {
      const initial = await readAccount(qq, input.profileId);
      const { source, accountId } = initial, { uid, region, gameBiz } = source.role;
      if (!source.international || source.game !== "gs" || gameBiz !== "hk4e_global") return $t("mimo.osRequired");
      const verifyProfile = async () => {
        signal.throwIfAborted();
        await scope?.verify();
        const live = await readAccount(qq, input.profileId);
        if (live.accountId !== accountId || live.source.revision !== source.revision ||
            live.source.role.uid !== uid || live.source.role.region !== region || live.source.role.gameBiz !== gameBiz) {
          throw new HoYoLabMimoError("changed");
        }
        signal.throwIfAborted();
      };
      await verifyProfile();
      const key = JSON.stringify([accountId]);
      if (active.has(key)) return $t("mimo.busy");
      active.add(key);
      operationKey = key;
      const options = { signal, verifyProfile };
      for (const [key, value] of pending) if (now() - value.createdAt >= lifetime) pending.delete(key);
      if (input.kind === "servers") {
        const servers = await readHoYoLabGenshinServers(transport, options);
        return $t("mimo.servers", { servers: servers.map(item => `${item.region} · ${item.name}`).join("\n") });
      }
      if (input.kind === "status") {
        const state = await readHoYoLabGenshinMimo(source, transport, options);
        return $t("mimo.status", { version: state.versionId,
          account: state.boundUid ? `${state.boundUid} · ${state.boundRegion}` : $t("mimo.unbound") });
      }
      if (input.kind === "prepare") {
        pending.delete(sessionKey);
        const servers = await readHoYoLabGenshinServers(transport, options);
        if (!servers.some(item => item.region === input.region)) return $t("mimo.noRole");
        const role = await readHoYoLabGenshinServerAccount(source, input.region, transport, options);
        if (!role) return $t("mimo.noRole");
        const state = await readHoYoLabGenshinMimo(source, transport, options);
        if (state.boundUid) return state.boundUid === role.uid && state.boundRegion === role.region ?
          $t("mimo.alreadyBound", { uid: role.uid, server: role.region }) : $t("mimo.otherBound");
        await verifyProfile();
        const code = randomBytes(6).toString("hex");
        if (pending.size >= 128) pending.delete(pending.keys().next().value!);
        pending.set(sessionKey, { code, createdAt: now(), revision: source.revision, accountId, role, state });
        return $t("mimo.prepare", { uid: role.uid, server: role.region, version: state.versionId, code, profile: input.profileId });
      }
      const prepared = pending.get(sessionKey);
      if (!prepared || prepared.code !== input.code || now() - prepared.createdAt >= lifetime) return $t("mimo.confirmInvalid");
      pending.delete(sessionKey);
      if (prepared.revision !== source.revision || prepared.accountId !== accountId) return $t("mimo.profileChanged");
      await bindHoYoLabGenshinMimo(source, prepared, transport, options);
      return $t("mimo.bound", { uid: prepared.role.uid, server: prepared.role.region });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof HoYoLabMimoError) {
        if (error.reason === "changed") return $t("mimo.profileChanged");
        if (error.reason === "account") return $t("mimo.osRequired");
        if (error.reason === "unknown") return $t("mimo.unknownOutcome");
      }
      if (error instanceof ProfileError) return $t("mimo.osRequired");
      return $t("mimo.error");
    } finally { if (operationKey) active.delete(operationKey); }
  };
}
