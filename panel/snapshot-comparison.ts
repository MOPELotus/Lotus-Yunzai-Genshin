import { scorePanelArtifacts } from "./artifact-score.ts";
import { estimatePanelDamage, genshinDamageEnemyLevel, readOriginalPanelNumbers, type DamageSummary, type DamageRow } from "./damage.ts";
import type { PanelAvatar } from "./model.ts";
import type { PanelTheme } from "./theme.ts";

export interface SnapshotNumberDifference {
  readonly before: number;
  readonly after: number;
  readonly delta: number;
}
export interface SnapshotDamageDifference {
  readonly key: string;
  readonly title: string;
  readonly unit?: string;
  readonly beforeCrit?: number;
  readonly afterCrit?: number;
  readonly critDelta?: number;
  readonly beforeAverage?: number;
  readonly afterAverage?: number;
  readonly averageDelta?: number;
}
export interface SnapshotComparison {
  readonly enemyLevel?: number;
  readonly attributes: readonly (SnapshotNumberDifference & { readonly key: string; readonly percent: boolean })[];
  readonly artifactScore?: SnapshotNumberDifference;
  readonly damage: readonly SnapshotDamageDifference[];
}

const attributeKeys = ["hp", "atk", "def", "mastery", "cpct", "cdmg", "recharge", "dmg"] as const;
const percentAttributes = new Set<string>(["cpct", "cdmg", "recharge", "dmg"]);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
function numberDifference(before: unknown, after: unknown): SnapshotNumberDifference | undefined {
  if (!finite(before) || !finite(after) || !Number.isFinite(after - before)) return;
  return { before, after, delta: after - before };
}
function recordedNumber(value: string | undefined) {
  const clean = value?.replace(/[,％%\s]/gu, "");
  return clean && /^[-+]?\d+(?:\.\d+)?$/u.test(clean) && Number.isFinite(Number(clean)) ? Number(clean) : undefined;
}

/** Uses the exact numeric selection used by the original profile's visible attributes. */
export function snapshotAttributeValues(avatar: PanelAvatar, stats: Awaited<ReturnType<typeof readOriginalPanelNumbers>>) {
  const recorded = new Map(avatar._lotus?.properties?.map(property => [property.key, property]));
  return Object.fromEntries(attributeKeys.flatMap(key => {
    const property = recorded.get(key === "dmg" ? avatar.elem : key);
    const physical = key === "dmg" ? recorded.get("phy") : undefined;
    const visibleProperty = physical && (recordedNumber(physical.value) ?? 0) > (recordedNumber(property?.value) ?? 0) ? physical : property;
    const staticKey = key === "dmg" && typeof stats?.values.phy === "number" && typeof stats.values.dmg === "number" && stats.values.phy > stats.values.dmg ? "phy" : key;
    const computed = stats?.values[staticKey];
    const value = typeof computed === "number" ? computed : recordedNumber(visibleProperty?.value);
    return finite(value) ? [[key, value]] : [];
  }));
}

export function snapshotDamageKey(title: string, unit: string | undefined, occurrence: number, section: "rows" | "constellation" = "rows") {
  return JSON.stringify([section, title, unit ?? "", occurrence]);
}

/** Match semantic rows rather than their positions. Ambiguous row additions are omitted. */
export function compareSnapshotDamage(before: DamageSummary | undefined, after: DamageSummary | undefined): SnapshotDamageDifference[] {
  if (!before || !after || before.engine !== after.engine || before.enemyLevel !== after.enemyLevel || before.enemyName !== after.enemyName) return [];
  const output: SnapshotDamageDifference[] = [];
  for (const section of ["rows", "constellation"] as const) {
    const group = (rows: readonly DamageRow[] | undefined) => {
      const result = new Map<string, DamageRow[]>();
      for (const row of rows ?? []) {
        const key = JSON.stringify([row.title, row.unit ?? ""]);
        const values = result.get(key) ?? [];
        values.push(row);
        result.set(key, values);
      }
      return result;
    };
    const beforeGroups = group(before[section]), afterGroups = group(after[section]);
    const occurrences = new Map<string, number>();
    for (const row of after[section] ?? []) {
      const groupKey = JSON.stringify([row.title, row.unit ?? ""]);
      const occurrence = occurrences.get(groupKey) ?? 0;
      occurrences.set(groupKey, occurrence + 1);
      const prior = beforeGroups.get(groupKey), current = afterGroups.get(groupKey);
      if (!prior || !current || prior.length !== current.length) continue;
      const baseline = prior[occurrence];
      if (!baseline || baseline.unavailable || row.unavailable) continue;
      const crit = numberDifference(baseline.crit, row.crit), average = numberDifference(baseline.average, row.average);
      if (!crit && !average) continue;
      output.push({ key: snapshotDamageKey(row.title, row.unit, occurrence, section), title: row.title, unit: row.unit,
        ...(crit && { beforeCrit: crit.before, afterCrit: crit.after, critDelta: crit.delta }),
        ...(average && { beforeAverage: average.before, afterAverage: average.after, averageDelta: average.delta }) });
    }
  }
  return output;
}

/** Both sides are recalculated with the same current rules, never stored historical damage. */
export async function compareSnapshotAvatars(before: PanelAvatar, after: PanelAvatar, theme: PanelTheme,
  { enemyLevel, signal }: { readonly enemyLevel?: number; readonly signal?: AbortSignal } = {}): Promise<SnapshotComparison> {
  signal?.throwIfAborted();
  if (before.id !== after.id || before.elem !== after.elem) throw new TypeError("equipment-snapshot-avatar-mismatch");
  const calculatedEnemyLevel = enemyLevel ?? genshinDamageEnemyLevel;
  const [beforeStats, afterStats, beforeArtifacts, afterArtifacts, beforeDamage, afterDamage] = await Promise.all([
    readOriginalPanelNumbers(before, theme), readOriginalPanelNumbers(after, theme),
    scorePanelArtifacts(before, theme), scorePanelArtifacts(after, theme),
    estimatePanelDamage(before, theme, undefined, calculatedEnemyLevel, { includeComparison: false }),
    estimatePanelDamage(after, theme, undefined, calculatedEnemyLevel, { includeComparison: false }),
  ]);
  signal?.throwIfAborted();
  const beforeValues = snapshotAttributeValues(before, beforeStats), afterValues = snapshotAttributeValues(after, afterStats);
  return {
    enemyLevel: calculatedEnemyLevel,
    attributes: attributeKeys.flatMap(key => {
      const value = numberDifference(beforeValues[key], afterValues[key]);
      return value ? [{ key, ...value, percent: percentAttributes.has(key) }] : [];
    }),
    artifactScore: numberDifference(beforeArtifacts.rating?.total, afterArtifacts.rating?.total),
    damage: compareSnapshotDamage("rows" in beforeDamage ? beforeDamage : undefined, "rows" in afterDamage ? afterDamage : undefined),
  };
}
