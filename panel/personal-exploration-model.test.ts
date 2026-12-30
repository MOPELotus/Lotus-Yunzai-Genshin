import { expect, test } from "bun:test";
import { buildPersonalExploration } from "./personal-exploration-model.ts";

const area20 = { id: 20, name: "至冬", exploration_percentage: 500,
  offerings: [{ name: "影域解析", level: 0 }, { name: "公开供奉", level: 12 }] };
const build = (data: Record<string, unknown>) => buildPersonalExploration("100000001", "cn_gf01", { stats: {}, ...data })!;

test("area 20 retains all valid named offerings including level zero", () => {
  const model = build({ world_explorations: [area20] });
  expect(model.regions[0]?.details).toContainEqual({ label: "影域解析", value: "0级" });
  expect(model.regions[0]?.details).toContainEqual({ label: "公开供奉", value: "12级" });
});

test("area 20 offerings survive official grouping as parent or consumed child", () => {
  for (const parent of [20, 2]) {
    const model = build({ world_explorations: [area20, { id: 2, name: "璃月", exploration_percentage: 1000 }],
      world_exploration_display: [{ exploration_id: parent, group: { items: [
        { area_ids: [parent === 20 ? 2 : 20], exploration_percentage: 750 },
      ] } }] });
    expect(model.regions.find(area => area.id === 20)?.details).toContainEqual({ label: "影域解析", value: "0级" });
    expect(model.regions.find(area => area.id === 20)?.details).toContainEqual({ label: "公开供奉", value: "12级" });
  }
});

test("area 20 does not invent missing names or accept malformed levels", () => {
  const model = build({ world_explorations: [{ ...area20, offerings: [
    { level: 3 }, { name: "影域解析", level: -1 }, { name: "影域解析", level: 101 },
  ] }, { id: 19, name: "空之神殿", offerings: [{ name: "摹忆中枢", level: 5 }] },
  { id: 21, name: "Unknown", offerings: [{ name: "Unknown", level: 5 }] }] });
  expect(model.regions.find(area => area.id === 20)?.details).toHaveLength(1);
  expect(model.regions.find(area => area.id === 19)?.details).toContainEqual({ label: "摹忆中枢", value: "5级" });
  expect(model.regions.find(area => area.id === 21)?.details).toHaveLength(1);
});
