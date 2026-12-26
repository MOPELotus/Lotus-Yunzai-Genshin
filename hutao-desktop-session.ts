import { randomUUID } from "node:crypto";
import { createRoleJsonArchive, type AcquireRoleArchiveLock } from "@lotus-yunzai/storage";
import { createHutaoDesktopAuthorization, HutaoDesktopError, parseHutaoDesktopCallback,
  type createHutaoDesktopClient, type HutaoDesktopTokens } from "./hutao-desktop-client.ts";

interface Session {
  readonly id: string; readonly subject: string; readonly identity: string;
  readonly accessToken: string; readonly refreshToken: string | null;
  readonly expiresAt: number; readonly retryAt?: number;
}
interface State { readonly version: 1; readonly generation: string; readonly session: Session | null }
type Verify = () => Promise<void>;
type Client = ReturnType<typeof createHutaoDesktopClient>;

export interface HutaoDesktopSessionStore {
  read(owner: string, profileId: number): Promise<State>;
  change<T>(owner: string, profileId: number, verify: Verify,
    prepare: (state: State) => { readonly state: State; readonly result: T }): Promise<T>;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const secret = (value: unknown): value is string => typeof value === "string" && /^[\x21-\x7e]{1,2048}$/u.test(value);
const generation = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9-]{36}$/u.test(value);
function validate(value: unknown): State {
  if (value === null) return { version: 1, generation: "00000000-0000-0000-0000-000000000000", session: null };
  if (!isObject(value) || value.version !== 1 || !generation(value.generation)) throw new HutaoDesktopError("invalid");
  const session = value.session;
  if (session !== null && (!isObject(session) || !generation(session.id) || !secret(session.subject) || !secret(session.identity) ||
      !secret(session.accessToken) || (session.refreshToken !== null && !secret(session.refreshToken)) ||
      typeof session.expiresAt !== "number" || !Number.isSafeInteger(session.expiresAt) || session.expiresAt < 0 ||
      (session.retryAt !== undefined && (typeof session.retryAt !== "number" || !Number.isSafeInteger(session.retryAt) || session.retryAt < 0)))) {
    throw new HutaoDesktopError("invalid");
  }
  return value as unknown as State;
}

export function createHutaoDesktopSessionStore(directory: string, lockFile: AcquireRoleArchiveLock,
  scopedOwner?: Parameters<typeof createRoleJsonArchive>[2]["scopedOwner"]): HutaoDesktopSessionStore {
  const archive = createRoleJsonArchive(directory, lockFile,
    { subject: "hutao-desktop-session", lockSuffix: "hutao-desktop", maxBytes: 16 * 1024, rejectNull: true, scopedOwner });
  return {
    async read(owner, profileId) { return validate(await archive.read(owner, String(profileId))); },
    change(owner, profileId, verify, prepare) {
      return archive.update({ qq: owner, uid: String(profileId) }, verify, current => {
        const next = prepare(validate(current));
        return { document: next.state, result: next.result };
      });
    },
  };
}

export function createHutaoDesktopSessions(client: Client, store: HutaoDesktopSessionStore,
  lifecycle: AbortSignal, now = Date.now) {
  const pending = new Map<string, { readonly state: string; readonly verifier: string; readonly expiresAt: number;
    readonly binding: string; readonly identity: string }>();
  const active = new Set<string>();
  lifecycle.addEventListener("abort", () => pending.clear(), { once: true });
  const key = (owner: string, profileId: number) => JSON.stringify([owner, profileId]);
  function current(signal?: AbortSignal) { lifecycle.throwIfAborted(); signal?.throwIfAborted(); }
  async function exclusive<T>(owner: string, profileId: number, work: () => Promise<T>) {
    const id = key(owner, profileId);
    if (active.has(id)) throw new HutaoDesktopError("busy");
    active.add(id);
    try { return await work(); } finally { active.delete(id); }
  }
  async function replace(owner: string, profileId: number, expected: State, session: Session | null, verify: Verify) {
    return store.change(owner, profileId, verify, state => {
      if (state.generation !== expected.generation) throw new HutaoDesktopError("changed");
      const next: State = { version: 1, generation: randomUUID(), session };
      return { state: next, result: next };
    });
  }
  function session(tokens: HutaoDesktopTokens, subject: string, identity: string, id: string = randomUUID(), issuedAt = now()): Session {
    return { id, subject, identity, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken,
      expiresAt: issuedAt + tokens.expiresIn * 1000 };
  }
  async function refresh(owner: string, profileId: number, initial: State, identity: string, verify: Verify, signal?: AbortSignal) {
    const previous = initial.session;
    if (!previous || previous.identity !== identity) throw new HutaoDesktopError("no-session");
    if (previous.retryAt && previous.retryAt > now()) throw new HutaoDesktopError("rate-limit", Math.ceil((previous.retryAt - now()) / 1000));
    if (!previous.refreshToken) throw new HutaoDesktopError("reauthorize");
    current(signal); await verify();
    // Persist a tombstone before sending the rotating token. An interrupted process cannot reuse it.
    const claimed = await replace(owner, profileId, initial, { ...previous, refreshToken: null }, verify);
    let tokens: HutaoDesktopTokens;
    try { tokens = await client.refresh(previous.refreshToken, signal); }
    catch (error) {
      if (error instanceof HutaoDesktopError && error.code === "rate-limit") {
        await replace(owner, profileId, claimed, { ...previous, retryAt: now() + (error.seconds ?? 60) * 1000 }, verify);
        throw error;
      }
      // A timeout can occur after token consumption; only explicit slow_down permits restoration.
      throw new HutaoDesktopError("reauthorize");
    }
    const issuedAt = now();
    current(signal); await verify();
    const subject = await client.me(tokens.accessToken, signal);
    if (subject !== previous.subject) throw new HutaoDesktopError("changed");
    current(signal);
    return replace(owner, profileId, claimed, session(tokens, subject, identity, previous.id, issuedAt), verify);
  }
  return {
    begin(owner: string, profileId: number, binding: string, identity: string) {
      current();
      for (const [id, item] of pending) if (item.expiresAt <= now()) pending.delete(id);
      if (pending.size >= 256) throw new HutaoDesktopError("busy");
      const auth = createHutaoDesktopAuthorization(client.registration);
      pending.set(key(owner, profileId), { state: auth.state, verifier: auth.verifier, expiresAt: now() + 300_000, binding, identity });
      return auth.url;
    },
    complete(owner: string, profileId: number, binding: string, identity: string, raw: string, verify: Verify, signal?: AbortSignal) {
      return exclusive(owner, profileId, async () => {
        current(signal);
        const id = key(owner, profileId), attempt = pending.get(id);
        if (!attempt || attempt.expiresAt <= now() || attempt.binding !== binding || attempt.identity !== identity) {
          pending.delete(id); throw new HutaoDesktopError("callback");
        }
        let code: string;
        try { code = parseHutaoDesktopCallback(raw, client.registration.redirectUri, attempt.state); }
        catch (error) { if (error instanceof HutaoDesktopError && error.code === "cancelled") pending.delete(id); throw error; }
        pending.delete(id);
        await verify();
        const before = await store.read(owner, profileId);
        const tokens = await client.exchangeCode(code, attempt.verifier, signal);
        const issuedAt = now();
        const subject = await client.me(tokens.accessToken, signal);
        current(signal); await verify();
        await replace(owner, profileId, before, session(tokens, subject, identity, randomUUID(), issuedAt), verify);
      });
    },
    async logout(owner: string, profileId: number, verify: Verify) {
      pending.delete(key(owner, profileId));
      current();
      // Logout invalidates the generation immediately, including an in-flight download or upload.
      await store.change(owner, profileId, verify, () => ({ state: { version: 1, generation: randomUUID(), session: null }, result: undefined }));
    },
    run<T>(owner: string, profileId: number, identity: string, verify: Verify,
      operation: (request: <R>(action: (accessToken: string) => Promise<R>) => Promise<R>, verifySession: Verify) => Promise<T>, signal?: AbortSignal) {
      return exclusive(owner, profileId, async () => {
        current(signal); await verify();
        let state = await store.read(owner, profileId);
        if (!state.session || state.session.identity !== identity) throw new HutaoDesktopError("no-session");
        const sessionId = state.session.id;
        async function validateCurrent() {
          current(signal); await verify();
          const saved = await store.read(owner, profileId);
          if (saved.generation !== state.generation || saved.session?.id !== sessionId) throw new HutaoDesktopError("changed");
        }
        const request = async <R>(action: (accessToken: string) => Promise<R>) => {
          await validateCurrent();
          if (state.session!.expiresAt <= now() + 30_000) state = await refresh(owner, profileId, state, identity, verify, signal);
          let result: R;
          try { result = await action(state.session!.accessToken); }
          catch (error) {
            if (!(error instanceof HutaoDesktopError) || error.code !== "reauthorize") throw error;
            state = await refresh(owner, profileId, state, identity, verify, signal);
            result = await action(state.session!.accessToken);
          }
          await validateCurrent();
          return result;
        };
        const result = await operation(request, validateCurrent);
        await validateCurrent();
        return result;
      });
    },
  };
}
