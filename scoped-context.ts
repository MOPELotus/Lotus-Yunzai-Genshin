import type { ProtocolIncomingMessage } from "../../lib/adapters/optional-protocol.ts";
import { join, relative, resolve, sep } from "node:path";
import { isScopedBusinessIdentity, matchesScopedBusinessIdentity, type GameCommandIdentity, type ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";

export interface GenshinScopedContext {
  readonly user_id?: number;
  readonly protocolMessage?: ProtocolIncomingMessage;
  readonly profileOwner?: ScopedBusinessIdentity;
  readonly privateCredentialSignal?: AbortSignal;
}

/** Opaque authority is accepted only when issued by the host, never inferred from event fields. */
export function genshinScope(context: GenshinScopedContext): ScopedBusinessIdentity | undefined {
  const cap = context.profileOwner;
  return cap !== undefined && isScopedBusinessIdentity(cap) && cap.current() && (!context.protocolMessage || matchesScopedBusinessIdentity(cap, context.protocolMessage)) ? cap : undefined;
}
export function genshinCommandOwner(context: GenshinScopedContext): string | undefined {
  if (context.profileOwner !== undefined) return genshinScope(context)?.owner;
  const id = context.user_id;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? String(id) : undefined;
}
export function genshinScopedSignal(context: GenshinScopedContext, lifecycle: AbortSignal): AbortSignal {
  if (context.profileOwner !== undefined && !genshinScope(context)) return AbortSignal.abort(new DOMException("scoped-profile-invalid", "AbortError"));
  const scope = genshinScope(context);
  return AbortSignal.any([lifecycle, ...(scope ? [scope.signal] : []), ...(context.privateCredentialSignal ? [context.privateCredentialSignal] : [])]);
}
export function isGenshinOwnerKey(value: unknown): value is string {
  return typeof value === "string" && /^(?:[1-9]\d*|qqbot_[a-f0-9]{64})$/u.test(value);
}
export function genshinPrivatePath(scope: GameCommandIdentity | undefined, fallback: string, ...parts: string[]): string {
  if (!scope) return fallback;
  if (!isScopedBusinessIdentity(scope) || !scope.current()) throw new DOMException("scoped-profile-invalid", "AbortError");
  const root = resolve(scope.dataRoot, "genshin");
  const path = join(root, ...parts);
  if (relative(root, path).startsWith(`..${sep}`) || relative(root, path) === "..") throw new TypeError("scoped-profile-path");
  return path;
}

/** Confirmation windows are tied to a proven protocol conversation, not merely a shared profile owner. */
export function genshinSessionKey(context: GenshinScopedContext): string | undefined {
  const scope = genshinScope(context);
  if (!scope || !("conversationKey" in scope) || typeof scope.conversationKey !== "string" || !scope.conversationKey) return;
  return JSON.stringify([scope.realmKey, scope.owner, scope.conversationKey]);
}
