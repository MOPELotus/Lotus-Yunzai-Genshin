import { expect, test } from "bun:test";
import { chmod, copyFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syntheticNationalAvatars as avatars, syntheticNationalTheme as theme } from "./synthetic-national.fixture.ts";
import { buildGcsimConfig, GcsimError, projectGcsimAvatar } from "./model.ts";
import { gcsimEngineLock, parseGcsimResult, runGcsim, verifyGcsimBinary } from "./runtime.ts";
import { formatGcsimResult } from "./text.ts";
import { installGcsim } from "./install.ts";
import type { PanelAvatar } from "../model.ts";

test("archive gear projects only artifact rolls and base talents into the fixed national rotation", () => {
  const input = buildGcsimConfig([...avatars].reverse(), theme);
  expect(input.members.map(member => member.key)).toEqual(["raidenshogun", "xingqiu", "xiangling", "bennett"]);
  expect(input.config).toContain('raidenshogun add weapon="thecatch" refine=5 lvl=90/90;');
  expect(input.config).toContain('bennett add set="noblesseoblige" count=4;');
  expect(input.config).toContain("xingqiu char lvl=90/90 cons=6 talent=1,9,9;");
  expect(input.members[0]!.artifactStats).toMatchObject({ hp: 4778.55, atk: 310.8, "electro%": 0.4662 });
  expect(input.members[0]!.artifactStats.er).toBeCloseTo(0.9257, 5);
  const displayed = { ...avatars[1]!, talent: { a: 1, e: 12, q: 12 } };
  expect(projectGcsimAvatar(displayed, theme).lines[0]).toContain("talent=1,9,9;");
  const refreshed = { ...displayed, refreshedTalent: { a: 2, e: 8, q: 10 } };
  expect(projectGcsimAvatar(refreshed, theme).lines[0]).toContain("talent=2,8,10;");
  expect(projectGcsimAvatar({ ...avatars[0]!, level: 80, promote: 6, weapon: { ...avatars[0]!.weapon!, level: 80, promote: 6 } }, theme).lines)
    .toContain('raidenshogun add weapon="thecatch" refine=5 lvl=80/90;');
});

test("unverified lineups, missing promotion, unknown equipment and incomplete rolls are rejected", () => {
  expect(() => buildGcsimConfig(avatars.slice(0, 3), theme)).toThrow("gcsim:unsupported");
  expect(() => buildGcsimConfig([...avatars.slice(0, 3), avatars[0]!], theme)).toThrow("gcsim:unsupported");
  const raiden = avatars[0]!, flower = raiden.artis["1"]!;
  const invalid: PanelAvatar[] = [
    { ...raiden, promote: undefined }, { ...raiden, level: 100, promote: 6 },
    { ...raiden, cons: undefined }, { ...raiden, talent: { a: 1, e: 9 } },
    { ...raiden, weapon: { ...raiden.weapon!, promote: undefined } },
    { ...raiden, weapon: { ...raiden.weapon!, name: "missing" } },
    { ...raiden, weapon: { ...raiden.weapon!, name: "无锋剑" } },
    { ...raiden, artis: { 1: { ...flower, attrIds: ["999999"] } } },
    { ...raiden, artis: { 1: { ...flower, mainId: undefined } } },
    { ...raiden, artis: { 1: { ...flower, mainId: 15009 } } },
    { ...raiden, artis: { 1: { ...flower, scoreReady: false } } },
    { ...raiden, artis: { 1: { ...flower, set: "missing" } } },
  ];
  for (const avatar of invalid) expect(() => projectGcsimAvatar(avatar, theme)).toThrow("gcsim:incomplete");
});

test("engine identity is checked before execution and missing binaries fail without any install", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-gcsim-verify-"));
  try {
    await expect(verifyGcsimBinary(join(directory, "missing"))).rejects.toMatchObject({ code: "missing" });
    const binary = join(directory, "engine");
    await writeFile(binary, "unexpected binary");
    await expect(verifyGcsimBinary(binary)).rejects.toMatchObject({ code: "integrity" });
    await expect(runGcsim(buildGcsimConfig(avatars, theme), { binary })).rejects.toBeInstanceOf(GcsimError);
    const signal = AbortSignal.abort(new Error("cancelled"));
    await expect(runGcsim(buildGcsimConfig(avatars, theme), { binary, signal })).rejects.toThrow("cancelled");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("result validation binds the fixed engine, archive roster, totals and sample seed", () => {
  const input = buildGcsimConfig(avatars, theme, 1);
  const details = input.members.map(member => ({ name: member.key }));
  const raw = { schema_version: { major: "4", minor: "2" }, sim_version: gcsimEngineLock.revision, modified: false,
    config_file: input.config, sample_seed: "42", character_details: details, simulator_settings: { iterations: 1 },
    statistics: { iterations: 1, dps: { mean: 40, sd: 1 }, total_damage: { mean: 3600 }, duration: { mean: 90 },
      character_dps: details.map(() => ({ mean: 10 })) } };
  const sample = { config: input.config, seed: "42", character_details: details, logs: [] };
  expect(parseGcsimResult(raw, sample, input).total).toBe(3600);
  for (const invalid of [
    { ...raw, sim_version: "unknown" }, { ...raw, modified: true }, { ...raw, config_file: "different equipment" },
    { ...raw, character_details: [{ name: "other" }, ...details.slice(1)] }, { ...raw, incomplete_characters: ["bennett"] },
    { ...raw, statistics: { ...raw.statistics, total_damage: { mean: 5000 } } },
    { ...raw, statistics: { ...raw.statistics, character_dps: details.map(() => ({ mean: 20 })) } },
  ]) expect(() => parseGcsimResult(invalid, sample, input)).toThrow("gcsim:failed");
  expect(() => parseGcsimResult(raw, { ...sample, seed: "43" }, input)).toThrow("gcsim:failed");
});

const binary = Bun.env.LOTUS_GCSIM_TEST_BIN;
test.skipIf(!binary)("installer reuses the verified asset, repairs execution permissions and retains both notices", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-gcsim-install-"));
  try {
    const destination = join(directory, "gcsim");
    await copyFile(binary!, destination);
    await chmod(destination, 0o600);
    expect(await installGcsim(destination)).toBe(destination);
    expect((await stat(destination)).mode & 0o777).toBe(0o700);
    expect(await readFile(join(directory, "LICENSE"), "utf8")).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
    expect(await readFile(join(directory, "LICENSE-MIT"), "utf8")).toContain("MIT License");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test.skipIf(!binary)("fixed official CLI runs mapped archive equipment, sample actions and explanatory results", async () => {
  const input = buildGcsimConfig(avatars, theme);
  const before = JSON.stringify(avatars);
  const result = await runGcsim(input, { binary });
  expect(result.revision).toBe(gcsimEngineLock.revision);
  expect(result.iterations).toBe(1000);
  expect(result.dps).toBeGreaterThan(43_500);
  expect(result.dps).toBeLessThan(49_000);
  expect(result.actors.map(actor => actor.name)).toEqual(avatars.map(avatar => avatar.name));
  expect(result.actors.reduce((sum, actor) => sum + actor.dps, 0)).toBeCloseTo(result.dps, 5);
  expect(result.actions).toHaveLength(24);
  expect(result.actions.some(row => row.actor === "雷电将军" && row.action === "skill")).toBe(true);
  expect(result.actionFailures.length).toBeGreaterThan(0);
  const report = formatGcsimResult(result, { profileId: 1, uid: "100000001", detail: true });
  expect(report).toContain("固定雷国轴");
  expect(report).toContain("1000次采样");
  expect(report).toContain("源码与许可");
  expect(report).toContain("样例过程");
  expect(JSON.stringify(avatars)).toBe(before);
  // The parent coordinator may use these non-private artifacts as run evidence.
  if (Bun.env.LOTUS_GCSIM_TEST_OUTPUT) await Bun.write(Bun.env.LOTUS_GCSIM_TEST_OUTPUT, `${JSON.stringify(result, null, 2)}\n`);
}, 35_000);
