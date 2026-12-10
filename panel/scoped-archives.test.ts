import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lockFile } from "../../../lib/file-lock.ts";
import { createDamagePreferences } from "./damage-preferences.ts";
import { createGenshinPanelArchive } from "./panel.ts";

test("scoped panel preferences use only the exact opaque owner and fail reads and writes after revocation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "genshin-scoped-archive-"));
  const owner = `qqbot_${"d".repeat(64)}`;
  let current = true;
  const scopedOwner = { owner, current: () => current };
  const signal = new AbortController().signal;
  const preferences = createDamagePreferences(join(directory, "preferences"), lockFile, signal, "redis://127.0.0.1:1", scopedOwner);
  const archive = createGenshinPanelArchive(lockFile, { archiveDirectory: join(directory, "panels"), legacyDirectory: join(directory, "legacy"), scopedOwner });
  try {
    await expect(preferences.setLevel(owner, 95, async () => undefined)).resolves.toBe(95);
    expect(await preferences.level(owner)).toBe(95);
    await expect(preferences.setLevel("42", 90, async () => undefined)).rejects.toThrow();
    await expect(preferences.level(`qqbot_${"e".repeat(64)}`)).rejects.toThrow();
    expect(await archive.discardedAt(owner, "100000001")).toBe(0);
    current = false;
    await expect(preferences.level(owner)).rejects.toThrow();
    await expect(preferences.setLevel(owner, 90, async () => undefined)).rejects.toThrow();
    await expect(archive.discardedAt(owner, "100000001")).rejects.toThrow();
  } finally { await rm(directory, { recursive: true, force: true }); }
});
