import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { AcquireRoleArchiveLock } from "@lotus-yunzai/storage";
import type { ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import { createTranslator } from "../../packages/i18n/index.ts";
import catalog from "./i18n/zh-CN.json";
import { ownedGenshinRole, type GenshinRoleProfiles } from "./owned-role.ts";
import { genshinCommandOwner, genshinScope, genshinScopedSignal, genshinSessionKey } from "./scoped-context.ts";
import { genshinGachaThemeDirectory, readGenshinUigfItems } from "./gacha-detail-source.ts";
import type { createGenshinGachaHistoryStore } from "./gacha-store.ts";
import { createHutaoDesktopClient, hutaoDesktopRegistrationFromEnvironment, HutaoDesktopError,
  type HutaoDesktopFetch, type HutaoDesktopRegistration } from "./hutao-desktop-client.ts";
import { createHutaoDesktopSessions, createHutaoDesktopSessionStore } from "./hutao-desktop-session.ts";
import { createHutaoDesktopSync, HutaoDesktopPartialUploadError } from "./hutao-desktop-sync.ts";

const $t = createTranslator("genshin", catalog.messages);
const text = (key: string, values?: Record<string, string | number>) => $t(`hutao-desktop.${key}`, values);
const action = /^#?(?:原神)?胡桃云(授权|下载|上传|退出)(?:\s+档案\s*([1-9]\d{0,2}))?$/u;
const callback = /^#?(?:原神)?胡桃云回调\s+(\S{1,4096})(?:\s+档案\s*([1-9]\d{0,2}))?$/u;

/** This broad classifier also protects malformed callback input before native parsing. */
export function isHutaoDesktopCallbackMessage(raw: string) {
  return /^\s*[#＃]?\s*(?:原神\s*)?胡桃云\s*回调/u.test(raw);
}
export function matchHutaoDesktopCommand(raw: string) {
  const input = raw.trim().replace(/^＃/u, "#");
  const reply = callback.exec(input);
  if (reply) return { kind: "callback", callback: reply[1]!, profileId: Number(reply[2] ?? 1) } as const;
  const match = action.exec(input);
  if (match) return { kind: ({ 授权: "authorize", 下载: "download", 上传: "upload", 退出: "logout" } as const)[match[1] as "授权" | "下载" | "上传" | "退出"],
    profileId: Number(match[2] ?? 1) } as const;
  if (isHutaoDesktopCallbackMessage(input)) return { kind: "invalid-callback", profileId: 1 } as const;
}

interface Context {
  readonly user_id?: number; readonly profileOwner?: ScopedBusinessIdentity;
  readonly message_type?: string; readonly isDelegated?: boolean; readonly privateCredentialSignal?: AbortSignal;
}
export function createHutaoDesktopCommand(profiles: GenshinRoleProfiles,
  history: Pick<ReturnType<typeof createGenshinGachaHistoryStore>, "read" | "merge">, lifecycle: AbortSignal,
  options: { readonly lockFile: AcquireRoleArchiveLock; readonly directory?: string;
    readonly registration?: HutaoDesktopRegistration; readonly fetch?: HutaoDesktopFetch;
    readonly scopedOwner?: Parameters<typeof createHutaoDesktopSessionStore>[2];
    readonly resolveItems?: Parameters<typeof createHutaoDesktopSync>[3] } ) {
  const registration = options.registration ?? hutaoDesktopRegistrationFromEnvironment();
  const client = registration && createHutaoDesktopClient(registration, options.fetch);
  const store = createHutaoDesktopSessionStore(options.directory ??
    fileURLToPath(new URL("../../data/genshin/hutao-desktop/", import.meta.url)), options.lockFile, options.scopedOwner);
  const sessions = client && createHutaoDesktopSessions(client, store, lifecycle);
  const sync = client && sessions && createHutaoDesktopSync(client, sessions, history,
    options.resolveItems ?? (() => readGenshinUigfItems(genshinGachaThemeDirectory())));
  const bindings = new WeakMap<AbortSignal, string>();
  return async (command: NonNullable<ReturnType<typeof matchHutaoDesktopCommand>>, context: Context) => {
    if (lifecycle.aborted || context.privateCredentialSignal?.aborted) return;
    const scope = genshinScope(context), owner = genshinCommandOwner(context);
    const connection = context.privateCredentialSignal;
    const scopedSession = genshinSessionKey(context);
    if (!owner || context.isDelegated || context.message_type !== "private" ||
        (scope ? !scopedSession : !connection)) return text("privateOnly");
    const signal = genshinScopedSignal(context, lifecycle);
    try {
      if (command.kind === "logout") {
        const verify = async () => { signal.throwIfAborted(); await scope?.verify(); signal.throwIfAborted(); };
        if (sessions) await sessions.logout(owner, command.profileId, verify);
        else await store.change(owner, command.profileId, verify, () => ({
          state: { version: 1, generation: randomUUID(), session: null }, result: undefined,
        }));
        return text("loggedOut");
      }
      if (!client || !sessions || !sync) return text("unconfigured");
      if (command.kind === "invalid-callback") return text("callback");
      const initial = await ownedGenshinRole(profiles, owner, command.profileId);
      const role = initial.source.role;
      const identity = [initial.accountId, role.uid, role.gameBiz, role.region].join(":");
      let binding = scopedSession;
      if (!binding && connection) {
        binding = bindings.get(connection);
        if (!binding) { binding = randomUUID(); bindings.set(connection, binding); }
      }
      binding = `${binding}:${initial.source.revision}`;
      const verify = async () => {
        signal.throwIfAborted(); await scope?.verify();
        const current = await ownedGenshinRole(profiles, owner, command.profileId);
        if (current.accountId !== initial.accountId || current.source.revision !== initial.source.revision ||
            current.source.role.uid !== role.uid || current.source.role.region !== role.region || current.source.role.gameBiz !== role.gameBiz) {
          throw new HutaoDesktopError("changed");
        }
        signal.throwIfAborted();
      };
      await verify();
      if (command.kind === "authorize") return text("authorize", { url: sessions.begin(owner, command.profileId, binding, identity), profileId: command.profileId });
      if (command.kind === "callback") {
        await sessions.complete(owner, command.profileId, binding, identity, command.callback, verify, signal);
        return text("authorized");
      }
      const target = { owner, profileId: command.profileId, uid: role.uid, identity, verify, signal };
      if (command.kind === "download") return text("downloaded", await sync.download(target));
      return text("uploaded", await sync.upload(target));
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof HutaoDesktopPartialUploadError) return text("partialUpload", {
        uid: error.uid, saved: error.saved, sent: error.sent, total: error.total,
      });
      if (error instanceof HutaoDesktopError) {
        const keys = { configuration: "unconfigured", callback: "callback", cancelled: "callback", busy: "busy", "no-session": "noSession",
          reauthorize: "reauthorize", "rate-limit": "rateLimit", scope: "scope", entitlement: "entitlement", invalid: "invalid",
          unavailable: "unavailable", changed: "changed", "no-records": "noRecords" } as const;
        return text(keys[error.code], error.seconds ? { seconds: error.seconds } : undefined);
      }
      return text("failed");
    }
  };
}
