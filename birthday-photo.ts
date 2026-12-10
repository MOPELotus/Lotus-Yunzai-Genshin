import { genshinScope, genshinCommandOwner, genshinScopedSignal, genshinSessionKey } from "./scoped-context.ts";
import { replyConfirmationOptions } from "../../lib/reply-confirmation.ts";
import type { MessageEvent, ReplyOptions } from "../../lib/messages.ts";
import { createTranslator as createTextTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import { gameCommandProfileId } from "@lotus-yunzai/account";
import {
  loadOfficialArtwork, MAX_PROFILE_ID, normalizeProfileRoleArtworkUrl, ProfileError, type ProfileRequestContext,
} from "@lotus-yunzai/account";
import {
  genshinCnRecordRegion, HoyoRequestError, readGameRecordPayload, type createProfileHoyoClient,
} from "@lotus-yunzai/hoyo-client";
import { ownedGenshinRole, type GenshinRoleProfiles } from "./owned-role.ts";
import { ownOperationSession, type OwnOperationContext } from "../../lib/own-operation-session.ts";

const birthdayCommand = /^#?(?:原神)?(?:留影(?:叙佳期)?|领?(?:角色)?生日卡?)(?:\s+(?:档案|profile)\s*([1-9]\d{0,2}))?$/iu;
const badgeEndpoint = "https://api-takumi.mihoyo.com/common/badge/v1/login/account";
const activityEndpoint = "https://hk4e-api.mihoyo.com/event/birthdaystar/account/";
const activityOrigin = "https://webstatic.mihoyo.com";
const expiredRetcodes = new Set([-100, 10001, 10101, 10102, 10103]);

export function matchGenshinBirthdayPhoto(message: string) {
  const match = birthdayCommand.exec(message.trim().replace(/^＃/u, "#"));
  if (match) return { profileId: gameCommandProfileId("gs", match[1]) };
}

interface BirthdayContext extends OwnOperationContext {
  readonly user_id?: number;
  readonly self_id?: number;
  readonly message_type?: string;
  readonly isDelegated?: boolean;
  readonly message?: string | readonly { readonly type: string; readonly qq?: unknown }[];
  readonly privateCredentialSignal?: AbortSignal;
  readonly inlineImageByteLimit?: number;
  readonly protocolMessage?: MessageEvent["protocolMessage"];
  reply(message: string | { readonly type: "image"; readonly file: Uint8Array }, quote?: boolean, options?: ReplyOptions): unknown;
}

interface BirthdayRole {
  readonly id: number;
  readonly name: string;
  readonly artwork: string;
}

type Transport = (url: URL, init: RequestInit) => Promise<Response>;
type Stage = "badge" | "roles" | "claim";

class BirthdayRequestError extends Error {
  constructor(readonly stage: Stage, readonly reason: "expired" | "unavailable" | "unknown") { super(reason); }
}

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function birthdayRoles(data: unknown): readonly BirthdayRole[] {
  const roles = fields(data).role;
  if (!Array.isArray(roles) || roles.length > 24) throw new BirthdayRequestError("roles", "unavailable");
  const byId = new Map<number, BirthdayRole>();
  for (const entry of roles) {
    const { role_id: rawId, name, take_picture: rawArtwork } = fields(entry);
    const id = typeof rawId === "number" || typeof rawId === "string" && /^\d{1,15}$/u.test(rawId) ? Number(rawId) : NaN;
    const artwork = normalizeProfileRoleArtworkUrl(rawArtwork);
    if (!Number.isSafeInteger(id) || id < 1 || typeof name !== "string" || !name.trim() || name.length > 40 ||
        /[\x00-\x1f\x7f]/u.test(name) || !artwork) throw new BirthdayRequestError("roles", "unavailable");
    const existing = byId.get(id);
    if (existing && (existing.artwork !== artwork || existing.name !== name)) throw new BirthdayRequestError("roles", "unavailable");
    byId.set(id, { id, name, artwork });
  }
  return [...byId.values()];
}

function eventUrl(action: "index" | "post_my_draw", uid: string, region: string) {
  const url = new URL(action, activityEndpoint);
  url.search = new URLSearchParams({ lang: "zh-cn", badge_uid: uid, badge_region: region, game_biz: "hk4e_cn",
    activity_id: "20220301153521" }).toString();
  return url;
}

function activityCookie(source: ProfileRequestContext) {
  const { cookie } = source.account;
  if (!cookie.includes("=") || /[^\x20-\x7e]/u.test(cookie)) throw new ProfileError("invalid", $t("birthday-photo.text_94e16159ff"));
  return cookie.split(";").map(field => field.trim()).filter(field => field && !/^e_hk4e_token\s*=/iu.test(field)).join("; ");
}

function sameRole(first: ProfileRequestContext, latest: ProfileRequestContext) {
  const { uid, region, gameBiz } = first.role;
  return latest.role.uid === uid && latest.role.region === region && latest.role.gameBiz === gameBiz;
}

export function createGenshinBirthdayPhotoCommand(profiles: GenshinRoleProfiles,
  client: Pick<ReturnType<typeof createProfileHoyoClient>, "refreshCredentials">, lifecycle: AbortSignal,
  { transport = fetch, loadArt = loadOfficialArtwork }: { readonly transport?: Transport; readonly loadArt?: typeof loadOfficialArtwork } = {}) {
  const active = new Set<string>();

  async function request(stage: Stage, url: URL, init: RequestInit, signal: AbortSignal) {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
    const failure = stage === "claim" ? "unknown" : "unavailable";
    let response: Response;
    try {
      response = await transport(url, { ...init, signal: deadline, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" });
    } catch {
      throw new BirthdayRequestError(stage, failure);
    }
    const payload = await readGameRecordPayload(response, 256 * 1024, deadline);
    const retcode = typeof payload?.retcode === "string" && /^-?\d{1,9}$/u.test(payload.retcode)
      ? Number(payload.retcode) : payload?.retcode;
    if (stage !== "claim" && (response.status === 401 || typeof retcode === "number" && expiredRetcodes.has(retcode))) {
      throw new BirthdayRequestError(stage, "expired");
    }
    if (!response.ok || !Number.isSafeInteger(retcode)) throw new BirthdayRequestError(stage, failure);
    return { response, retcode, data: payload?.data, message: payload?.message };
  }

  async function findPhotos(source: ProfileRequestContext, region: string, signal: AbortSignal, verify: () => Promise<unknown>) {
    const { uid } = source.role;
    const cookie = activityCookie(source);
    await verify();
    const badge = await request("badge", new URL(badgeEndpoint), {
      method: "POST", body: JSON.stringify({ uid: Number(uid), game_biz: "hk4e_cn", lang: "zh-cn", region }),
      headers: { Cookie: cookie, "Content-Type": "application/json;charset=UTF-8", Origin: activityOrigin, Referer: `${activityOrigin}/` },
    }, signal);
    const ticket = badge.response.headers.getSetCookie().map(header =>
      /^e_hk4e_token=([\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]{1,4096})(?:;|$)/u.exec(header)?.[1]).find(Boolean);
    if (badge.retcode !== 0 || !ticket) throw new BirthdayRequestError("badge", "unavailable");
    const sessionCookie = `e_hk4e_token=${ticket}; ${cookie}`;
    await verify();
    const result = await request("roles", eventUrl("index", uid, region), { headers: { Cookie: sessionCookie } }, signal);
    if (result.retcode !== 0) throw new BirthdayRequestError("roles", "unavailable");
    return { roles: birthdayRoles(result.data), sessionCookie };
  }

  return async ({ profileId }: NonNullable<ReturnType<typeof matchGenshinBirthdayPhoto>>, context: BirthdayContext) => {
    const { user_id: user, self_id: bot, message } = context;
    const scoped = genshinScope(context);
    const qq = genshinCommandOwner(context);
    const scopedSession = scoped && genshinSessionKey(context) && (context.message_type === "private" || context.message_type === "group");
    const groupSession = context.message_type === "group" ? ownOperationSession(context) : undefined;
    const session = scopedSession ? scoped.signal : context.profileOwner ? undefined :
      groupSession?.signal ?? (context.message_type === "private" ? context.privateCredentialSignal : undefined);
    if (lifecycle.aborted || session?.aborted) return;
    if (!session || !qq || context.isDelegated || (!scoped && (!user || !Number.isSafeInteger(user) || user < 1 || user === bot)) || typeof message !== "string" && message?.some(part => part.type === "at" && String(part.qq) !== String(bot))) {
      return $t("birthday-photo.text_2415381388");
    }
    if (profileId < 1 || profileId > MAX_PROFILE_ID) return $t("birthday-photo.text_3dd62228d2");
    const owner = qq;
    const signal = AbortSignal.any([genshinScopedSignal(context, lifecycle), session]);
    let key: string | undefined;
    try {
      const { source, accountId } = await ownedGenshinRole(profiles, owner, profileId);
      const { uid } = source.role;
      const region = genshinCnRecordRegion(source.role);
      if (!region) return $t("birthday-photo.text_1b67136c52");
      const accountRole = `${accountId}:${uid}`;
      if (active.has(accountRole)) return $t("birthday-photo.text_6c8e97854d");
      active.add(accountRole);
      key = accountRole;
      let revision = source.revision;

      async function verify() {
        signal.throwIfAborted();
        await scoped?.verify();
        const latest = await ownedGenshinRole(profiles, owner, profileId).catch(() => undefined);
        if (latest?.accountId !== accountId || latest.source.revision !== revision || !sameRole(source, latest.source)) {
          throw new ProfileError("changed", $t("birthday-photo.text_659fa1f783"));
        }
        signal.throwIfAborted();
        return latest.source;
      }

      const activity = await findPhotos(source, region, signal, verify).catch(async (error: unknown) => {
        if (!(error instanceof BirthdayRequestError) || error.reason !== "expired") throw error;
        await verify();
        const refreshed = await client.refreshCredentials(source);
        revision = refreshed.revision;
        return findPhotos(await verify(), region, signal, verify);
      });
      await verify();
      if (!activity.roles.length) return $t("birthday-photo.text_d51cb1ad41");
      for (const { id, name, artwork } of activity.roles) {
        if (await context.reply($t("birthday-photo.text_11380b20c6", { "name": name })) === false) return [] as const;
        const image = (await loadArt([artwork], { signal })).get(artwork);
        await verify();
        if (!image) return $t("birthday-photo.text_0d21f66a4c", { "name": name });
        if (context.inlineImageByteLimit !== undefined && image.byteLength > context.inlineImageByteLimit) {
          return $t("birthday-photo.text_930b87754d", { "name": name });
        }
        let delivered = false;
        const accepted = await context.reply({ type: "image", file: image }, false,
          scoped ? replyConfirmationOptions(context, () => { delivered = true; }) : undefined);
        if (accepted === false || scoped && (accepted !== true || !delivered)) return [] as const;
        await verify();
        const result = await request("claim", eventUrl("post_my_draw", uid, region), {
          method: "POST", body: JSON.stringify({ role_id: id }), headers: { Cookie: activity.sessionCookie },
        }, signal);
        await verify();
        if (result.retcode !== 0) {
          if (typeof result.message === "string" && /已(?:经)?(?:领取|获得|收集)/u.test(result.message)) return $t("birthday-photo.text_3b19fa5c2f", { "name": name });
          return $t("birthday-photo.text_57ce7d1dec", { "name": name });
        }
        if (await context.reply($t("birthday-photo.text_48e990f438", { "name": name })) === false) return [] as const;
      }
      return [] as const;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ProfileError) {
        if (error.code === "changed") return $t("birthday-photo.text_e551b1dc50");
        if (error.code === "missing" || error.code === "login-required") return $t("birthday-photo.text_76720712c8", { "profileId": profileId });
        if (error.code === "role-missing") return $t("birthday-photo.text_147d603571", { "profileId": profileId });
        if (error.code === "invalid") return $t("birthday-photo.text_dbd093cee6");
      }
      if (error instanceof HoyoRequestError) {
        if (error.code === "profile-changed") return $t("birthday-photo.text_010ae2cd75");
        if (error.code === "refresh") return $t("birthday-photo.text_4009c5ea64");
      }
      if (error instanceof BirthdayRequestError) {
        if (error.stage === "claim") return $t("birthday-photo.text_9a19824379");
        if (error.reason === "expired") return $t("birthday-photo.text_4009c5ea64");
        if (error.stage === "badge") return $t("birthday-photo.text_6538f39a84");
      }
      return $t("birthday-photo.text_c1e2f8fe43");
    } finally {
      if (key) active.delete(key);
    }
  };
}
