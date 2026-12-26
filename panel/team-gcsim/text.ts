import { createTranslator } from "../../../../packages/i18n/index.ts";
import catalog from "../../i18n/zh-CN.json";
import type { GcsimResult } from "./runtime.ts";
import { GcsimError } from "./model.ts";

const translate = createTranslator("genshin", catalog.messages);
export const gcsimText = (key: string, values?: Record<string, string | number>) => translate(`panel.team-gcsim.${key}`, values);
const number = (value: number) => Math.round(value).toLocaleString("en-US");
const actionKeys: Readonly<Record<string, string>> = { skill: "E", burst: "Q", attack: "A", charge: "CA", swap: "SWAP" };

export function gcsimFailure(error: unknown) {
  return gcsimText(error instanceof GcsimError ? error.code : "failed", { name: error instanceof GcsimError ? error.actor ?? "" : "" });
}

export function formatGcsimResult(result: GcsimResult, { profileId, uid, detail = false }:
  { profileId: number; uid: string; detail?: boolean }) {
  const warnings = [result.insufficientEnergy && gcsimText("warningEnergy"), result.cooldown && gcsimText("warningCooldown"),
    result.actionFailures.length && !result.insufficientEnergy && !result.cooldown && gcsimText("warningOther")].filter(Boolean).join(" / ");
  const lines = [gcsimText("heading"), gcsimText("profile", { profileId, uid }),
    gcsimText("engine", { version: result.version, sha: result.revision.slice(0, 12) }),
    gcsimText("summary", { seconds: result.seconds, iterations: result.iterations, dps: number(result.dps), sd: number(result.sd), total: number(result.total) }),
    ...result.actors.map(actor => gcsimText("actor", { name: actor.name, damage: number(actor.damage), share: actor.share.toFixed(1), dps: number(actor.dps) })),
    gcsimText("axis"), gcsimText("target"), ...(warnings ? [gcsimText("warning", { warnings })] : []), gcsimText("precision")];
  if (detail) lines.push(gcsimText("timeline", { seed: result.sampleSeed, actions: result.actions.map(row =>
    `${row.seconds.toFixed(2)}s ${row.actor} ${actionKeys[row.action] ?? row.action}`).join(" → ") }));
  lines.push(gcsimText("source"));
  return lines.join("\n");
}
