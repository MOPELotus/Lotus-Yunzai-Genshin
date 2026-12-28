const liyuePolearmHolders = new Set(["钟离", "魈", "胡桃", "香菱", "申鹤", "云堇", "瑶瑶", "萍末"]);

export function isLiyueWeaponHolder({ region, allegiance, characterName }: {
  readonly region?: unknown;
  readonly allegiance?: unknown;
  readonly characterName?: unknown;
}) {
  if (typeof region === "string" && region.trim()) {
    return ["liyue", "璃月", "璃月港"].includes(region.normalize("NFKC").trim().toLowerCase());
  }
  if (typeof allegiance === "string" && allegiance.includes("璃月")) return true;
  return typeof characterName === "string" && liyuePolearmHolders.has(characterName.replace(/Pro$/u, ""));
}
