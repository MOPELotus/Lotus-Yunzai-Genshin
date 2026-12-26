const travelerIds = new Set([10000005, 10000007, 20000000]);

// Local input bounds, not a claim about the upstream protocol's limits.
export const enhancedPassiveInputLimit = 32;
export const enhancedPassiveInputMaxId = 2_147_483_647;

/** Undefined means unreported or invalid; an empty array means explicitly reported with no unlocks. */
export function readTravelerEnhancedProudSkills(id: number, value: unknown): readonly number[] | undefined {
  if (!travelerIds.has(id) || !Array.isArray(value) || value.length > enhancedPassiveInputLimit ||
    value.some(entry => typeof entry !== "number" || !Number.isSafeInteger(entry) || entry <= 0 || entry > enhancedPassiveInputMaxId)) return;
  // Unknown IDs are retained as data. Nothing in this reader activates a rule or changes a skill level.
  return [...new Set<number>(value)].sort((a, b) => a - b);
}
