import { expect, test } from "bun:test";
import { scoreArtifacts } from "./artifact-score.ts";
import { selectAvatar, type PanelAvatar, type PanelCatalog, type PanelSnapshot } from "./model.ts";

function avatar(weapon: string): PanelAvatar {
  return {
    id: 10000149, name: "安娜丝塔夏", elem: "cryo", cons: 0, level: 90, promote: 6,
    _source: "mysPanel", talent: { a: 8, e: 9, q: 10 },
    weapon: { name: weapon, level: 90, promote: 6, affix: 1 },
    artis: { 4: { name: "宗室银瓮", set: "昔日宗室之仪", level: 20, star: 5,
      mainId: 15007, attrIds: ["501201", "501224"] } },
  };
}

test("Anastasya artifact scoring uses the latest recharge weights through both scoring settings", () => {
  for (const lolomi of [false, true]) {
    for (const [weapon, weight, label] of [["训练武器", 50, "通用"], ["银昼", 40, "专武"],
      ["银昼·合成近似名", 50, "通用"], ["训练武器", 50, "通用"]] as const) {
      const result = scoreArtifacts(avatar(weapon), lolomi);
      expect(result.missing).toBeUndefined();
      expect(result.rating?.title).toBe("安娜-" + label);
      expect(result.rating?.weights.recharge?.weight).toBe(weight);
      expect(result.rating?.weights.atk?.weight).toBe(100);
      expect(result.rating?.weights.cpct?.weight).toBe(100);
      expect(result.rating?.weights.cdmg?.weight).toBe(100);
      expect(result.rating?.weights.mastery?.weight).toBe(100);
      expect(result.rating?.items[4]?.score).toBeGreaterThan(0);
    }
  }
});

test("Anastasya's short alias resolves from the actual panel selector without an abbreviated catalog name", () => {
  const character = avatar("银昼");
  const snapshot: PanelSnapshot = { uid: "123456789", avatars: { [character.id]: character } };
  const catalog: PanelCatalog = {
    characters: { [character.id]: { name: character.name, abbr: "Anastasya" } },
    artifacts: new Map(), artifactSets: new Map(),
  };
  for (const alias of ["安娜", "Anastasya", "女皇", "冰皇", "蜜雪冰皇", "冰神", "安娜丝塔夏"]) {
    expect(selectAvatar(snapshot, alias, catalog)).toBe(character);
  }
  expect(selectAvatar(snapshot, "不存在的安娜别名", catalog)).toBeUndefined();
});
