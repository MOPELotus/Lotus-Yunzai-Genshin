import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import lock from "./engine.lock.json";
import { GcsimError, type GcsimInput } from "./model.ts";

export { lock as gcsimEngineLock };
const maxOutputBytes = 24 * 1024 * 1024;
let active = 0;
const object = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function gcsimAsset() {
  const platform = `${process.platform}_${process.arch === "x64" ? "amd64" : process.arch}`;
  const asset = (lock.assets as Record<string, { url: string; sha256: string }>)[platform];
  if (!asset) throw new GcsimError("missing");
  return { ...asset, platform };
}

export function gcsimBinaryPath() {
  const custom = Bun.env.LOTUS_GENSHIN_GCSIM_BIN?.trim();
  if (custom && !isAbsolute(custom)) throw new GcsimError("integrity");
  return custom || resolve("data/genshin/gcsim", lock.version, `gcsim_${gcsimAsset().platform}`);
}

export async function verifyGcsimBinary(binary = gcsimBinaryPath(), signal?: AbortSignal) {
  signal?.throwIfAborted();
  const asset = gcsimAsset();
  const info = await stat(binary).catch(() => undefined);
  if (!info) throw new GcsimError("missing");
  if (!info.isFile() || info.size > 128 * 1024 * 1024) throw new GcsimError("integrity");
  const digest = createHash("sha256").update(await readFile(binary)).digest("hex");
  if (digest !== asset.sha256) throw new GcsimError("integrity");
  signal?.throwIfAborted();
  return binary;
}

export function parseGcsimResult(raw: unknown, sample: unknown, input: GcsimInput) {
  const result = object(raw) ?? {}, stats = object(result.statistics) ?? {}, dps = object(stats.dps) ?? {}, total = object(stats.total_damage) ?? {};
  const duration = object(stats.duration) ?? {}, settings = object(result.simulator_settings) ?? {};
  const details = result?.character_details, contributions = stats?.character_dps;
  if (result?.sim_version !== lock.revision || result.modified !== false || typeof result.config_file !== "string" || result.config_file.trim() !== input.config.trim() ||
    object(result.schema_version)?.major !== "4" || object(result.schema_version)?.minor !== "2" ||
    (Array.isArray(result.incomplete_characters) && result.incomplete_characters.length > 0) ||
    !finite(dps?.mean) || !finite(dps?.sd) || !finite(total?.mean) || duration?.mean !== input.seconds ||
    stats?.iterations !== input.iterations || settings?.iterations !== input.iterations || !Array.isArray(details) || details.length !== input.members.length ||
    details.some((row, index) => object(row)?.name !== input.members[index]?.key) || !Array.isArray(contributions) || contributions.length !== input.members.length) {
    throw new GcsimError("failed");
  }
  const actors = contributions.map((row, index) => {
    const mean = object(row)?.mean;
    if (!finite(mean)) throw new GcsimError("failed");
    return { name: input.members[index]!.name, dps: mean, damage: mean * input.seconds,
      share: (dps.mean as number) ? mean / (dps.mean as number) * 100 : 0 };
  });
  if (Math.abs(actors.reduce((sum, actor) => sum + actor.dps, 0) - (dps.mean as number)) > Math.max(1, (dps.mean as number) * 0.000001) ||
    Math.abs((total.mean as number) - (dps.mean as number) * input.seconds) > Math.max(1, (total.mean as number) * 0.000001)) {
    throw new GcsimError("failed");
  }
  const warnings = object(stats?.warnings) ?? {};
  const failed = Array.isArray(stats?.failed_actions) ? stats.failed_actions : [];
  if (failed.length > input.members.length) throw new GcsimError("failed");
  const actionFailures = failed.map((row, index) => ({ name: input.members[index]!.name,
    reasons: Object.entries(object(row) ?? {}).filter(([, value]) => Number(object(value)?.mean) > 0).map(([key]) => key) })).filter(row => row.reasons.length);
  const trace = object(sample);
  if (typeof trace?.config !== "string" || trace.config.trim() !== input.config.trim() || typeof trace.seed !== "string" ||
    !/^\d{1,20}$/u.test(trace.seed) || result.sample_seed !== trace.seed || !Array.isArray(trace.logs) ||
    !Array.isArray(trace.character_details) || trace.character_details.length !== input.members.length ||
    trace.character_details.some((row, index) => object(row)?.name !== input.members[index]?.key)) throw new GcsimError("failed");
  const actions = trace.logs.flatMap(row => {
    const log = object(row), values = object(log?.logs), index = log?.char_index, frame = log?.frame;
    if (log?.event !== "action" || !Number.isInteger(index) || typeof index !== "number" || !input.members[index] ||
      !finite(frame) || typeof values?.action !== "string") return [];
    return [{ seconds: frame / 60, actor: input.members[index]!.name, action: values.action.slice(0, 50) }];
  }).slice(0, 24);
  return { version: lock.version, revision: lock.revision, dps: dps.mean as number, sd: dps.sd as number,
    total: total.mean as number, seconds: input.seconds, iterations: input.iterations, actors,
    insufficientEnergy: warnings.insufficient_energy === true, cooldown: warnings.burst_cd === true || warnings.skill_cd === true,
    actionFailures, sampleSeed: trace.seed, actions };
}

export async function runGcsim(input: GcsimInput, { signal, binary = gcsimBinaryPath(), timeoutMs = 30_000 }:
  { signal?: AbortSignal; binary?: string; timeoutMs?: number } = {}) {
  signal?.throwIfAborted();
  if (active >= 2) throw new GcsimError("busy");
  active++;
  let directory: string | undefined;
  try {
    await verifyGcsimBinary(binary, signal);
    directory = await mkdtemp(join(tmpdir(), "lotus-gcsim-"));
    const config = join(directory, "config.txt"), result = join(directory, "result.json"), sample = join(directory, "sample.json");
    await Bun.write(config, input.config);
    const processSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    const child = Bun.spawn([binary, "-c", config, "-out", result, "-sample", sample], {
      cwd: directory, stdin: "ignore", stdout: "ignore", stderr: "ignore", signal: processSignal,
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: directory, GOMAXPROCS: "2" },
    });
    if (await child.exited !== 0 || processSignal.aborted) throw new GcsimError("failed");
    signal?.throwIfAborted();
    for (const file of [result, sample]) {
      if ((await stat(file)).size > maxOutputBytes) throw new GcsimError("failed");
    }
    return parseGcsimResult(JSON.parse(await readFile(result, "utf8")), JSON.parse(await readFile(sample, "utf8")), input);
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (error instanceof GcsimError) throw error;
    throw new GcsimError("failed");
  } finally {
    try { if (directory) await rm(directory, { recursive: true, force: true }); }
    finally { active--; }
  }
}

export type GcsimResult = Awaited<ReturnType<typeof runGcsim>>;
