import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises";
import { dirname, join, parse, resolve, sep } from "node:path";
import type { AvatarPhotoStorage } from "./avatar-card-original.ts";

type ScopeGuard = { readonly owner: string; readonly current: () => boolean; readonly signal?: AbortSignal };
/** Private durable receipts; no Redis or numeric-owner fallback. */
export function createPrivateAvatarPhotoStorage(directory: string, scope: ScopeGuard, now = Date.now): AvatarPhotoStorage {
  if (!/^qqbot_[a-f0-9]{64}$/u.test(scope.owner)) throw new TypeError("invalid-avatar-receipt-owner");
  const root = resolve(directory);
  function verify() { if (scope.signal?.aborted || !scope.current()) throw new DOMException("avatar-receipt-revoked", "AbortError"); }
  async function prepare() {
    verify();
    let cursor = parse(root).root;
    for (const segment of root.slice(cursor.length).split(sep).filter(Boolean)) {
      cursor = join(cursor, segment);
      await mkdir(cursor, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => { if (error.code !== "EEXIST") throw error; });
      const info = await lstat(cursor);
      if (!info.isDirectory() || info.isSymbolicLink()) throw new TypeError("unsafe-avatar-receipt-directory");
      verify();
    }
  }
  function path(key: string) {
    if (!key || key.length > 32768) throw new TypeError("invalid-avatar-receipt-key");
    return join(root, `${createHash("sha256").update(scope.owner).update("\0").update(key).digest("hex")}.json`);
  }
  return {
    async get(key) {
      await prepare();
      let handle;
      try { handle = await open(path(key), constants.O_RDONLY | constants.O_NOFOLLOW); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > 65536) return null;
        const raw = JSON.parse(await handle.readFile("utf8")) as { owner?: unknown; expiresAt?: unknown; value?: unknown };
        verify();
        if (raw.owner !== scope.owner || typeof raw.expiresAt !== "number" || raw.expiresAt <= now() || typeof raw.value !== "string") return null;
        return raw.value;
      } finally { await handle.close(); }
    },
    async set(key, value, lifetime) {
      await prepare();
      if (value.length > 8192 || !Number.isFinite(lifetime) || lifetime <= 0 || lifetime > 10800) throw new TypeError("invalid-avatar-receipt");
      const target = path(key), temporary = join(dirname(target), `.${randomUUID()}.tmp`);
      const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try {
        await handle.writeFile(JSON.stringify({ owner: scope.owner, expiresAt: now() + lifetime * 1000, value }));
        await handle.close();
        verify();
        await rename(temporary, target);
        verify();
      } finally { await handle.close().catch(() => undefined); await unlink(temporary).catch(() => undefined); }
    },
  };
}
