import { createHash, randomBytes } from "node:crypto";

const api = "https://homa.snapgenshin.cn/api/desktop-auth";
const scopes = ["identity", "profile", "gacha.read", "gacha.upload"] as const;
const sourceClientId = "bb01793b-96b1-41e1-b665-0fe282aa91dc";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const reservedSchemes = new Set(["http:", "https:", "file:", "ftp:", "ftps:", "ws:", "wss:", "javascript:",
  "vbscript:", "data:", "blob:", "about:", "mailto:", "tel:", "sms:", "urn:", "chrome:", "chrome-extension:",
  "moz-extension:", "edge:", "view-source:", "resource:", "shell:", "powershell:", "intent:"]);
const decimal = /^[1-9]\d{0,19}$/u;
const maxResponseBytes = 8 * 1024 * 1024;

export type HutaoDesktopErrorCode = "configuration" | "callback" | "cancelled" | "busy" | "no-session" |
  "reauthorize" | "rate-limit" | "scope" | "entitlement" | "invalid" | "unavailable" | "changed" | "no-records";

export class HutaoDesktopError extends Error {
  constructor(readonly code: HutaoDesktopErrorCode, readonly seconds?: number) { super(`hutao-desktop:${code}`); }
}

export interface HutaoDesktopRegistration { readonly clientId: string; readonly redirectUri: string }
export interface HutaoDesktopTokens {
  readonly accessToken: string; readonly refreshToken: string; readonly expiresIn: number;
}
export interface HutaoDesktopRecord {
  readonly GachaType: number; readonly QueryType: number; readonly ItemId: number;
  readonly Time: string; readonly Id: string;
}
export interface HutaoDesktopEntry { readonly Uid: string; readonly ItemCount: number; readonly Excluded: boolean }
export type HutaoDesktopFetch = (input: string, init: RequestInit) => Promise<Response>;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function token(value: unknown): value is string {
  return typeof value === "string" && /^[\x21-\x7e]{1,2048}$/u.test(value);
}
function desktopRedirectUri(raw: string): URL | undefined {
  const redirect = URL.parse(raw);
  if (!redirect || raw.length > 2048 || !/^[\x21-\x7e]+$/u.test(raw) || /[?#\\]/u.test(raw) ||
      redirect.href !== raw || redirect.username || redirect.password || !redirect.pathname.startsWith("/")) return;
  if (redirect.protocol === "http:") {
    // Only canonical IP literals are accepted; URL aliases and hostname resolution cannot choose the receiver.
    if (redirect.hostname !== "127.0.0.1" && redirect.hostname !== "[::1]") return;
    if (redirect.port === "0") return;
    return redirect;
  }
  if (reservedSchemes.has(redirect.protocol) || !/^[a-z][a-z0-9+.-]*:$/u.test(redirect.protocol) || redirect.port) return;
  const suffix = raw.slice(redirect.protocol.length);
  // Accept both an application authority and the RFC 8252 reverse-domain, single-slash form.
  if (suffix.startsWith("//")) {
    if (!redirect.hostname || !/^[a-z0-9.-]+$/iu.test(redirect.hostname)) return;
  } else if (!suffix.startsWith("/") || redirect.hostname) return;
  return redirect;
}
export function validateHutaoDesktopRegistration(value: HutaoDesktopRegistration): HutaoDesktopRegistration {
  // Shape validation cannot establish registration. Both values must already be registered by the service for Lotus.
  if (!uuid.test(value.clientId) || value.clientId === "00000000-0000-0000-0000-000000000000" ||
      value.clientId.toLowerCase() === sourceClientId || !desktopRedirectUri(value.redirectUri)) {
    throw new HutaoDesktopError("configuration");
  }
  return { clientId: value.clientId, redirectUri: value.redirectUri };
}
export function hutaoDesktopRegistrationFromEnvironment(): HutaoDesktopRegistration | undefined {
  const clientId = Bun.env.LOTUS_HUTAO_DESKTOP_CLIENT_ID?.trim();
  const redirectUri = Bun.env.LOTUS_HUTAO_DESKTOP_REDIRECT_URI?.trim();
  if (!clientId || !redirectUri) return;
  try { return validateHutaoDesktopRegistration({ clientId, redirectUri }); } catch { return; }
}
export function createHutaoDesktopAuthorization(registration: HutaoDesktopRegistration) {
  const config = validateHutaoDesktopRegistration(registration);
  const state = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url");
  const url = new URL(`${api}/authorize`);
  url.search = new URLSearchParams({ response_type: "code", client_id: config.clientId,
    redirect_uri: config.redirectUri, scope: scopes.join(" "), state, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url") }).toString();
  return { url: url.href, state, verifier };
}
export function parseHutaoDesktopCallback(raw: string, redirectUri: string, state: string): string {
  if (raw.length > 4096 || !raw.startsWith(`${redirectUri}?`) || raw.includes("#")) throw new HutaoDesktopError("callback");
  const url = URL.parse(raw);
  if (!url || url.href !== raw || !desktopRedirectUri(redirectUri)) throw new HutaoDesktopError("callback");
  const base = new URL(url);
  base.search = "";
  // Private-use schemes have origin "null"; compare the exact registered URI instead.
  if (base.href !== redirectUri) throw new HutaoDesktopError("callback");
  for (const key of ["state", "code", "error"]) if (url.searchParams.getAll(key).length > 1) throw new HutaoDesktopError("callback");
  if (url.searchParams.get("state") !== state) throw new HutaoDesktopError("callback");
  const code = url.searchParams.get("code"), error = url.searchParams.get("error");
  if (!code && error === "access_denied") throw new HutaoDesktopError("cancelled");
  if (!token(code) || error !== null) throw new HutaoDesktopError("callback");
  return code;
}

export function isHutaoDesktopRecord(value: unknown): value is HutaoDesktopRecord {
  if (!object(value) || typeof value.Id !== "string" || !decimal.test(value.Id) ||
      !Number.isSafeInteger(value.GachaType) || !Number.isSafeInteger(value.QueryType) ||
      typeof value.ItemId !== "number" || !Number.isSafeInteger(value.ItemId) || value.ItemId < 1 ||
      typeof value.Time !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value.Time)) return false;
  const stamp = Date.parse(value.Time);
  if (!Number.isFinite(stamp)) return false;
  // Date.parse normalizes invalid calendar dates; reject them before any archive write.
  const local = Date.parse(`${value.Time.slice(0, 19)}Z`);
  return Number.isFinite(local) && new Date(local).toISOString().slice(0, 19) === value.Time.slice(0, 19);
}

async function json(response: Response): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/iu.test(response.headers.get("content-type") ?? "")) throw new HutaoDesktopError("invalid");
  const reader = response.body?.getReader();
  if (!reader) throw new HutaoDesktopError("invalid");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length;
      if (size > maxResponseBytes) throw new HutaoDesktopError("invalid");
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { throw new HutaoDesktopError("invalid"); }
  finally { await reader.cancel().catch(() => undefined); }
}
function wait(response: Response) {
  const raw = response.headers.get("retry-after") ?? "";
  return /^\d{1,6}$/u.test(raw) ? Math.max(1, Math.min(86_400, Number(raw))) : 60;
}
function validateUid(uid: string) { if (!decimal.test(uid)) throw new HutaoDesktopError("invalid"); }

export function createHutaoDesktopClient(registration: HutaoDesktopRegistration, request: HutaoDesktopFetch = fetch) {
  const config = validateHutaoDesktopRegistration(registration);
  async function send(path: string, init: RequestInit, signal?: AbortSignal) {
    signal?.throwIfAborted();
    try {
      return await request(`${api}${path}`, { ...init, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer",
        signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]) });
    } catch { signal?.throwIfAborted(); throw new HutaoDesktopError("unavailable"); }
  }
  async function exchange(fields: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<HutaoDesktopTokens> {
    // Neither authorization codes nor rotating refresh tokens are automatically replayed.
    const response = await send("/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: config.clientId, ...fields }).toString() }, signal);
    if (!response.ok) {
      const payload = await json(response).catch(() => undefined);
      if (response.status === 429 && object(payload) && payload.error === "slow_down") throw new HutaoDesktopError("rate-limit", wait(response));
      throw new HutaoDesktopError("reauthorize");
    }
    const data = await json(response);
    if (!object(data) || !token(data.access_token) || !token(data.refresh_token) || data.refresh_token === fields.refresh_token ||
        typeof data.token_type !== "string" || data.token_type.toLowerCase() !== "bearer" ||
        typeof data.expires_in !== "number" || !Number.isInteger(data.expires_in) || data.expires_in < 1 || data.expires_in > 600 ||
        typeof data.scope !== "string" || !scopes.every(scope => (data.scope as string).split(/\s+/u).includes(scope))) {
      throw new HutaoDesktopError("reauthorize");
    }
    return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresIn: data.expires_in };
  }
  async function resource(path: string, accessToken: string, init: RequestInit = {}, signal?: AbortSignal, optional = false) {
    if (!token(accessToken)) throw new HutaoDesktopError("reauthorize");
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${accessToken}`);
    const response = await send(path, { ...init, headers }, signal);
    if (optional && [404, 405].includes(response.status)) return undefined;
    if (response.status === 401) throw new HutaoDesktopError("reauthorize");
    if (!response.ok) {
      const data = await json(response).catch(() => undefined);
      if (object(data) && data.error === "insufficient_scope") throw new HutaoDesktopError("scope");
      if (object(data) && data.error === "gacha_upload_unavailable") throw new HutaoDesktopError("entitlement");
      if (response.status === 429) throw new HutaoDesktopError("rate-limit", wait(response));
      throw new HutaoDesktopError("unavailable");
    }
    return json(response);
  }
  return {
    registration: config,
    exchangeCode(code: string, verifier: string, signal?: AbortSignal) {
      return exchange({ grant_type: "authorization_code", redirect_uri: config.redirectUri, code, code_verifier: verifier }, signal);
    },
    refresh(refreshToken: string, signal?: AbortSignal) {
      if (!token(refreshToken)) throw new HutaoDesktopError("reauthorize");
      return exchange({ grant_type: "refresh_token", refresh_token: refreshToken }, signal);
    },
    async me(accessToken: string, signal?: AbortSignal) {
      const data = await resource("/me", accessToken, {}, signal);
      if (!object(data) || typeof data.sub !== "string" || !/^[\x21-\x7e]{1,256}$/u.test(data.sub)) throw new HutaoDesktopError("invalid");
      return data.sub;
    },
    async entries(accessToken: string, signal?: AbortSignal): Promise<readonly HutaoDesktopEntry[]> {
      const data = await resource("/gacha/entries", accessToken, {}, signal);
      if (!Array.isArray(data) || data.length > 1000 || !data.every(row => object(row) && typeof row.Uid === "string" && decimal.test(row.Uid) &&
          Number.isSafeInteger(row.ItemCount) && (row.ItemCount as number) >= 0 && typeof row.Excluded === "boolean")) throw new HutaoDesktopError("invalid");
      return data as HutaoDesktopEntry[];
    },
    async records(accessToken: string, uid: string, beforeId?: string, signal?: AbortSignal) {
      validateUid(uid); if (beforeId !== undefined && !decimal.test(beforeId)) throw new HutaoDesktopError("invalid");
      const data = await resource(`/gacha/records/${uid}${beforeId ? `?beforeId=${beforeId}` : ""}`, accessToken, {}, signal);
      if (!object(data) || !Array.isArray(data.Items) || data.Items.length > 5000 || !data.Items.every(isHutaoDesktopRecord) ||
          (data.NextBeforeId !== null && data.NextBeforeId !== undefined &&
            (typeof data.NextBeforeId !== "string" || !decimal.test(data.NextBeforeId) || !data.Items.length))) throw new HutaoDesktopError("invalid");
      return { items: data.Items as HutaoDesktopRecord[], nextBeforeId: (data.NextBeforeId ?? undefined) as string | undefined };
    },
    async uploadStatus(accessToken: string, signal?: AbortSignal): Promise<boolean | undefined> {
      const data = await resource("/gacha/upload-status", accessToken, {}, signal, true);
      if (data === undefined) return;
      if (!object(data) || typeof data.canUpload !== "boolean") throw new HutaoDesktopError("invalid");
      return data.canUpload;
    },
    async upload(accessToken: string, uid: string, items: readonly HutaoDesktopRecord[], signal?: AbortSignal) {
      validateUid(uid);
      if (!items.length || items.length > 5000 || !items.every(isHutaoDesktopRecord)) throw new HutaoDesktopError("invalid");
      const data = await resource("/gacha/records", accessToken, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ Uid: uid, Items: items }) }, signal);
      if (!object(data) || typeof data.saveCount !== "number" || !Number.isSafeInteger(data.saveCount) || data.saveCount < 0 || data.saveCount > items.length) throw new HutaoDesktopError("invalid");
      return data.saveCount;
    },
  };
}
