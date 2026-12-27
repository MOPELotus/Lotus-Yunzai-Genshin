import { createTranslator } from "../../../packages/i18n/index.ts";
import catalog from "../i18n/zh-CN.json";
import { propertyLabels } from "./model.ts";
import type { SnapshotComparison } from "./snapshot-comparison.ts";
import type { typeset } from "./original-profile-skia.ts";
import type { renderGenshinCard } from "../card-render.ts";

const t = createTranslator("genshin", catalog.messages);
const message = (key: string, values?: Readonly<Record<string, string | number>>) => t(`panel.snapshot.comparison.${key}`, values);
type Context = Parameters<Parameters<typeof renderGenshinCard>[2]>[0];
type Writer = ReturnType<typeof typeset>;
export interface SnapshotComparisonDisplay {
  readonly values: SnapshotComparison;
  readonly beforeLabel: string;
  readonly afterLabel: string;
}
interface Row { readonly label: string; readonly before: string; readonly after: string; readonly delta: string; readonly change: number }
const numeric = (value: number, digits = 1, unit = "") => value.toLocaleString("en-US", {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
}) + unit;
const difference = (value: number, digits = 1, unit = "") => (value > 0 ? "+" : "") + numeric(value, digits, unit);

export function snapshotComparisonRows({ values }: SnapshotComparisonDisplay): readonly Row[] {
  const rows: Row[] = values.attributes.map(row => ({ label: propertyLabels[row.key] ?? row.key,
    before: numeric(row.before, row.key === "hp" ? 0 : 1, row.percent ? "%" : ""),
    after: numeric(row.after, row.key === "hp" ? 0 : 1, row.percent ? "%" : ""),
    delta: difference(row.delta, row.key === "hp" ? 0 : 1, row.percent ? "%" : ""), change: row.delta }));
  if (values.artifactScore) {
    const row = values.artifactScore;
    rows.push({ label: message("scoreLabel"), before: numeric(row.before), after: numeric(row.after), delta: difference(row.delta), change: row.delta });
  }
  for (const row of values.damage) {
    for (const kind of ["crit", "average"] as const) {
      const before = kind === "crit" ? row.beforeCrit : row.beforeAverage;
      const after = kind === "crit" ? row.afterCrit : row.afterAverage;
      const delta = kind === "crit" ? row.critDelta : row.averageDelta;
      if (before === undefined || after === undefined || delta === undefined) continue;
      rows.push({ label: message(kind === "crit" ? "critLabel" : "averageLabel", { title: row.title }),
        before: numeric(before, row.unit === "%" ? 1 : 0, row.unit),
        after: numeric(after, row.unit === "%" ? 1 : 0, row.unit),
        delta: difference(delta, row.unit === "%" ? 1 : 0, row.unit), change: delta });
    }
  }
  return rows;
}

// The bounded appendix keeps the established full panel height within the image transport budget.
// The text comparison retains every comparable result when an unusually large rule union exceeds this view.
const rowLimit = 50;
export function snapshotComparisonHeight(display: SnapshotComparisonDisplay | undefined): number {
  if (!display) return 0;
  const rows = snapshotComparisonRows(display);
  return 94 + Math.max(1, Math.min(rowLimit, rows.length)) * 29 + (rows.length > rowLimit ? 25 : 0);
}

export function drawSnapshotComparison(ctx: Context, { write }: Writer, display: SnapshotComparisonDisplay,
  x: number, y: number, width: number) {
  const all = snapshotComparisonRows(display), rows = all.slice(0, rowLimit), height = snapshotComparisonHeight(display);
  ctx.fillStyle = "#15171de8"; ctx.fillRect(x, y, width, height);
  write(message("heading", { from: display.beforeLabel, to: display.afterLabel }), x + 14, y + 23, 14,
    { color: "#d3bc8e", maxWidth: width - 28 });
  write(message("recalculated"), x + 14, y + 44, 10, { color: "#bbb", maxWidth: width - 28 });
  const columns = [x + width * .61, x + width * .79, x + width - 15];
  for (const [i, label] of ["before", "after", "delta"].entries()) write(message(label), columns[i]!, y + 68, 12,
    { color: "#d3bc8e", align: "right", maxWidth: width * .17 - 8 });
  if (!rows.length) write(message("missing"), x + 14, y + 102, 12, { color: "#bbb", maxWidth: width - 28 });
  rows.forEach((row, index) => {
    const top = y + 79 + index * 29;
    ctx.fillStyle = index % 2 ? "#32323266" : "#0005"; ctx.fillRect(x, top, width, 29);
    write(row.label, x + 14, top + 20, 11, { maxWidth: width * .43 - 20, color: "#d3bc8e" });
    write(row.before, columns[0]!, top + 20, 11, { align: "right", color: "#bbb", maxWidth: width * .17 - 8 });
    write(row.after, columns[1]!, top + 20, 11, { align: "right", maxWidth: width * .17 - 8 });
    write(row.delta, columns[2]!, top + 20, 11, { align: "right", color: row.change === 0 ? "#aaa" : row.change > 0 ? "#9de4b3" : "#ffad9e",
      maxWidth: width * .17 - 8 });
  });
  if (all.length > rowLimit) write(message("more", { count: all.length - rowLimit }), x + 14, y + height - 10, 10,
    { color: "#bbb", maxWidth: width - 28 });
}
