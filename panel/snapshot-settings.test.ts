import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createGenshinSnapshotSettingsSchema, readGenshinSnapshotSettings, resolveGenshinSnapshotSettings } from "./snapshot-settings.ts";

test("automatic snapshot setting defaults on and only accepts explicit booleans", () => {
  expect(resolveGenshinSnapshotSettings(undefined)).toEqual({ autoSaveEnabled: true });
  expect(resolveGenshinSnapshotSettings(null)).toEqual({ autoSaveEnabled: true });
  expect(resolveGenshinSnapshotSettings({})).toEqual({ autoSaveEnabled: true });
  expect(resolveGenshinSnapshotSettings({ auto_snapshot: false })).toEqual({ autoSaveEnabled: false });
  expect(resolveGenshinSnapshotSettings({ auto_snapshot: true, unrelated: "keep" })).toEqual({ autoSaveEnabled: true });
  for (const value of [[], "off", { auto_snapshot: null }, { auto_snapshot: "false" }, { auto_snapshot: 0 }]) {
    expect(() => resolveGenshinSnapshotSettings(value)).toThrow();
  }
});

test("game-owned snapshot schema exposes only the auto switch and validates atomic editor edits", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-snapshot-settings-"));
  try {
    const root = pathToFileURL(directory + "/"), schema = createGenshinSnapshotSettingsSchema(root);
    expect(schema.fields.map(field => field.key)).toEqual(["genshinSnapshotAutoSave"]);
    expect(await schema.read()).toEqual({ genshinSnapshotAutoSave: true });
    expect(schema.edits({ genshinSnapshotAutoSave: true }, { genshinSnapshotAutoSave: false })).toEqual([
      { path: ["genshin", "auto_snapshot"], value: false },
    ]);
    expect(schema.edits({ genshinSnapshotAutoSave: false }, { genshinSnapshotAutoSave: false })).toEqual([]);
    expect(schema.edits({ genshinSnapshotAutoSave: true }, { genshinSnapshotAutoSave: "false" })).toBeUndefined();
    expect(schema.edits({}, { genshinSnapshotAutoSave: true })).toBeUndefined();
    await mkdir(join(directory, "config/config"), { recursive: true });
    await writeFile(join(directory, "config/config/global.yaml"), "genshin:\n  auto_snapshot: false\n  unrelated: keep\n");
    expect(await readGenshinSnapshotSettings(root)).toEqual({ autoSaveEnabled: false });
    await writeFile(join(directory, "config/global.yaml"), "genshin:\n  auto_snapshot: true\n");
    expect(await readGenshinSnapshotSettings(root)).toEqual({ autoSaveEnabled: true });
    await writeFile(join(directory, "config/global.yaml"), "genshin:\n  auto_snapshot: false\n");
    expect(await schema.read()).toEqual({ genshinSnapshotAutoSave: false });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
