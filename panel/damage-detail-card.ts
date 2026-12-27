import { createTranslator as createTextTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import { layoutTrialDamageTitles, trialDamageTitleLineHeight } from "../../../lib/panel-trial-display.ts";
import { groupPanelNumber } from "../../../lib/group-panel-rank-settings.ts";
import { Canvas } from "skia-canvas";
import { renderGenshinCard, renderGenshinCardForChat } from "../card-render.ts";
import type { EquipmentNotice } from "./card.ts";
import { damageTrialLabel, type DamageComparison, type DamageEstimate, type DamageRow } from "./damage.ts";
import type { PanelAvatar, PanelSnapshot } from "./model.ts";
import { originalProfileData } from "./original-profile.ts";
import {
  drawOriginalProfileBackdrop, drawOriginalProfileHero, fill, panel, readOriginalProfileHero, shadow, typeset,
} from "./original-profile-skia.ts";
import type { PanelTheme, Picture } from "./theme.ts";
import { drawSnapshotComparison, snapshotComparisonHeight, type SnapshotComparisonDisplay } from "./snapshot-comparison-card.ts";

type Context = Parameters<Parameters<typeof renderGenshinCard>[2]>[0];
type Mode = Parameters<typeof renderGenshinCard>[3];
type Writer = ReturnType<typeof typeset>;
type Result = Extract<DamageEstimate, { rows: unknown }>;

const x = 10;
const width = 575;
const layoutWidth = 600;
const displayWidth = 840;
const gold = "#d3bc8e";
const bright = "#fff";
const muted = "#aaa";
const dark = "#0006";
const alternate = "#32323266";
const line = "#fff4";
const legacyAxisTitles: Readonly<Record<string,string>> = {
  攻击力: $t("panel.damage-detail-card.text_0d43934fdb"), 防御力: $t("panel.damage-detail-card.text_aeed4dc439"), 生命值: $t("panel.damage-detail-card.text_dd1fad216f"), 元素充能: $t("panel.damage-detail-card.text_4e061c7460"), 伤害加成: $t("panel.damage-detail-card.text_d92e83f400"),
};
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

type DisplayDamage = (value: DamageRow["average"], unit?: DamageRow["unit"]) => string;

function fit(ctx: Context, { font, write }: Writer, value: string, left: number, y: number, size: number,
  maxWidth: number, align: CanvasTextAlign, color = bright) {
  font(size);
  const measured = ctx.measureText(value).width;
  const fittedSize = measured > maxWidth ? size * maxWidth / measured : size;
  write(value, left, y, fittedSize, { align, color });
}

function grid(ctx: Context, y: number, h: number, columns: readonly number[]) {
  for (const edge of columns) fill(ctx, line, [edge, y, .65, h]);
  fill(ctx, line, [x, y, width, .65]);
}

function heading(ctx: Context, { write }: Writer, y: number, title: string, caption = "", captionOffset = 95, height = 40) {
  fill(ctx, dark, [x, y, width, height]);
  write(title, x + 20, y + (height === 40 ? 26 : 23), 16, { color: gold });
  if (caption) write(caption, x + captionOffset, y + (height === 40 ? 26 : 23), 12, { color: muted, maxWidth: width - captionOffset - 10 });
}

function splitLine(ctx: Context, value: string, available: number) {
  const fragments = value.match(/[\p{Script=Latin}\d%#.+-]+|[（「《【]*[^\n][，。；！？、）：」》】]*/gu) ?? [];
  const lines: string[] = [];
  let pending = "";
  for (const fragment of fragments) {
    if (pending && ctx.measureText(pending + fragment).width > available) {
      lines.push(pending.trimEnd());
      pending = fragment.trimStart();
    } else pending += fragment;
  }
  if (pending) lines.push(pending.trimEnd());
  return lines;
}

function damageTable(ctx: Context, writer: Writer, texture: Picture | undefined, model: Result, top: number, profileId: number, display: DisplayDamage, titles: ReturnType<typeof layoutTrialDamageTitles>) {
  const { write } = writer;
  const entries = [...model.rows, ...model.constellation ?? []];
  const height = 115 + titles.height;
  const columns = [x, x + 100, x + 300.5, x + 438.3, x + width];
  const center = (i: number) => (columns[i]! + columns[i + 1]!) / 2;
  panel(ctx, texture, [x, top, width, height], () => {
    heading(ctx, writer, top, $t("panel.damage-detail-card.text_393374d45e"));
    const head = top + 40;
    fill(ctx, alternate, [x, head, width, 40]);
    fill(ctx, dark, [x, head, width, 40]);
    grid(ctx, head, 40, columns);
    write("#", columns[1]! - 15, head + 26, 15, { color: gold, align: "right" });
    write($t("panel.damage-detail-card.text_9b65f38ca8"), columns[2]! - 15, head + 26, 15, { color: gold, align: "right" });
    write($t("panel.damage-detail-card.text_15bccc3951"), center(2), head + 26, 15, { color: gold, align: "center" });
    write($t("panel.damage-detail-card.text_d5f4617e07"), center(3), head + 26, 15, { color: gold, align: "center" });
    entries.forEach((row, index) => {
      const { lines, top: offset, height: rowHeight } = titles.rows[index]!;
      const y = top + 80 + offset;
      const selected = index === model.selected;
      const combined = row.unavailable || row.crit === undefined;
      fill(ctx, index % 2 ? alternate : dark, [x, y, width, rowHeight]);
      fill(ctx, dark, [x, y, columns[2]! - x, rowHeight]);
      if (selected) fill(ctx, "#d3bc8e30", [x, y, width, rowHeight]);
      grid(ctx, y, rowHeight, combined ? [x, columns[1]!, columns[2]!, x + width] : columns);
      write(index + 1, columns[1]! - 15, y + 26, 15, { color: selected ? "#ffe699" : gold, align: "right" });
      lines.forEach((title, line) => fit(ctx, writer, title, columns[2]! - 15, y + 26 + line * trialDamageTitleLineHeight,
        15, 178, "right", selected ? "#ffe699" : gold));
      const damageCell = (key: "average" | "crit", left: number, maxWidth: number) => {
        const delta = row.trial?.[key];
        const change = damageTrialLabel(delta);
        fit(ctx, writer, row.unavailable ? $t("panel.damage-detail-card.text_4fd7325d79") : display(row[key], row.unit), left,
          y + (change ? 18 : 27), 18, maxWidth, "center", row.unavailable ? muted : bright);
        if (delta !== undefined && change) fit(ctx, writer, change, left, y + 35, 13, maxWidth, "center",
          delta === 0 ? muted : delta > 0 ? "#9de4b3" : "#ffad9e");
      };
      if (combined) damageCell("average", (columns[2]! + columns[4]!) / 2, 250);
      else {
        damageCell("crit", center(2), 128);
        damageCell("average", center(3), 128);
      }
    });
    const footer = top + height - 35;
    fill(ctx, "#0008", [x, footer, width, 35]);
    const profile = profileId > 1 ? $t("panel.damage-detail-card.text_a337eaf269", { "profileId": profileId }) : "";
    write($t("panel.damage-detail-card.text_0356651825", { "enemyLevel": model.enemyLevel, "enemyName": model.enemyName, "value3": model.enemyLevel, "profile": profile }),
      x + 15, footer + 22, 12, { color: muted, maxWidth: model.ruleAuthors.length ? 355 : 535 });
    if (model.ruleAuthors.length) write($t("panel.damage-detail-card.text_c620039e10") + model.ruleAuthors.join("、"), x + width - 15, footer + 22, 12,
      { color: gold, align: "right", maxWidth: 186 });
  });
}

function matrixNotes(abbr: string) {
  // Keep the original line breaks for the two fixed paragraphs in the 520px note area.
  return [
    $t("panel.damage-detail-card.text_b4bd96b1a0"),
    $t("panel.damage-detail-card.text_faa1a8fa04"),
    $t("panel.damage-detail-card.text_04bd8c08bb"),
    $t("panel.damage-detail-card.text_37f3aa9c23", { "abbr": abbr }),
  ];
}

function drawMatrix(ctx: Context, writer: Writer, texture: Picture | undefined, comparison: DamageComparison,
  selected: DamageRow, index: number, abbr: string, notes: readonly (readonly string[])[], top: number, height: number, display: DisplayDamage) {
  const { write } = writer;
  const count = comparison.axes.length;
  const first = Math.min(185, Math.max(100, width / (count + .1)));
  const columns = [x, ...Array.from({ length: count + 1 }, (_, i) => x + first + i * (width - first) / count)];
  const centers = columns.slice(1).map((edge, i) => (edge + columns[i]!) / 2);
  const axes = comparison.axes.map(axis => legacyAxisTitles[axis] ?? axis);
  panel(ctx, texture, [x, top, width, height], () => {
    heading(ctx, writer, top, $t("panel.damage-detail-card.text_5ff6169f43"), $t("panel.damage-detail-card.text_56cbcbc77e", { "abbr": abbr, "value2": index + 1, "title": selected.title }), 122);
    const head = top + 40;
    fill(ctx, dark, [x, head, width, 47]);
    grid(ctx, head, 47, columns);
    write($t("panel.damage-detail-card.text_ba0abfbf06"), centers[0]!, head + 31, 15, { align: "center", color: gold });
    axes.forEach((axis, i) => {
      write(axis, centers[i + 1]!, head + 22, 15, { align: "center", color: gold });
      const step = comparison.axisSteps?.[i];
      if (step) write("+" + step, centers[i + 1]!, head + 38, 12, { align: "center", color: muted });
    });
    for (let rowIndex = 0; rowIndex < count; rowIndex++) {
      const y = head + 47 + rowIndex * 48;
      fill(ctx, rowIndex % 2 ? alternate : dark, [x, y, width, 48]);
      fill(ctx, dark, [x, y, first, 48]);
      write(axes[rowIndex], columns[1]! - 15, y + 22, 15, { align: "right", color: gold });
      const step = comparison.axisSteps?.[rowIndex];
      if (step) write("-" + step, columns[1]! - 15, y + 38, 12, { align: "right", color: muted });
      for (let colIndex = 0; colIndex < count; colIndex++) {
        const same = rowIndex === colIndex;
        const values = same ? selected : comparison.cells[rowIndex]?.[colIndex];
        const delta = !same && typeof values?.average === "number" && typeof selected.average === "number"
          ? values.average - selected.average : undefined;
        const cell = [columns[colIndex + 1]!, y, columns[colIndex + 2]! - columns[colIndex + 1]!, 48] as const;
        fill(ctx, delta === undefined || delta === 0 ? "#32323280" : delta > 0 ? "#70171780" : "#17702980", cell);
        const mid = centers[colIndex + 1]!;
        const deltaText = delta === undefined ? "—" : (Math.round(delta) > 0 ? "+" : "") + display(delta, selected.unit);
        fit(ctx, writer, deltaText, mid, y + 22, 16, cell[2] - 8, "center", delta === undefined ? muted : bright);
        if (values && (values.average !== undefined || values.crit !== undefined)) {
          const detail = [values.average, values.crit].filter(value => value !== undefined)
            .map(value => display(value, selected.unit)).join("/");
          fit(ctx, writer, detail, mid, y + 38, 12, cell[2] - 6, "center", muted);
        }
      }
      grid(ctx, y, 48, columns);
    }
    let next = head + 47 + count * 48;
    fill(ctx, "#0008", [x, next, width, top + height - next]);
    next += 26;
    for (const lines of notes) {
      write("•", x + 27, next, 12, { color: muted });
      for (const note of lines) {
        write(note, x + 40, next, 12, { color: muted });
        next += 15;
      }
      next += 5;
    }
  });
}

function drawBuffs(ctx: Context, writer: Writer, texture: Picture | undefined,
  rows: readonly { readonly title: readonly string[]; readonly body: readonly string[]; readonly height: number }[],
  top: number, height: number) {
  const { write } = writer;
  const titleWidth = 172;
  panel(ctx, texture, [x, top, width, height], () => {
    heading(ctx, writer, top, $t("panel.damage-detail-card.text_abcbe2bec6"), $t("panel.damage-detail-card.text_73d1ff157d"), 89, 36);
    let y = top + 36;
    rows.forEach(({ title, body, height: rowHeight }, i) => {
      fill(ctx, i % 2 ? alternate : dark, [x, y, width, rowHeight]);
      fill(ctx, dark, [x, y, titleWidth, rowHeight]);
      grid(ctx, y, rowHeight, [x, x + titleWidth, x + width]);
      title.forEach((value, index) => write(value, x + titleWidth - 10, y + 22 + index * 16, 15,
        { color: gold, align: "right" }));
      body.forEach((value, index) => write(value, x + titleWidth + 10, y + 22 + index * 16, 13));
      y += rowHeight;
    });
  });
}

export async function renderDamageCard(snapshot: PanelSnapshot, avatar: PanelAvatar, theme: PanelTheme, model: Result,
  { mode = "auto", profileId = 1, change, snapshotNotice, snapshotComparison, inlineImageByteLimit, signal }: { readonly mode?: Mode; readonly profileId?: number; readonly change?: EquipmentNotice; readonly snapshotNotice?: string; readonly snapshotComparison?: SnapshotComparisonDisplay; readonly inlineImageByteLimit?: number; readonly signal?: AbortSignal } = {}) {
  const display: DisplayDamage = (value, unit) => value === undefined ? "—" :
    (typeof value === "number" ? groupPanelNumber(number.format(value), theme.commaGroup) : value) + (unit ?? "");
  const profile = await originalProfileData(snapshot, avatar, theme, { allowMissingTheme: true,
    change: change?.command, displayedTalent: change?.displayedTalent, snapshotNotice });
  if (!profile) throw new Error($t("panel.damage-detail-card.text_f3fe86cfae"));
  const [hero, texture] = await Promise.all([readOriginalProfileHero(theme, profile), theme.picture("common", "cont", "card-bg.png")]);
  const selected = model.rows[model.selected];
  const comparison = selected && model.comparison && model.comparison.axes.length >= 2 ? model.comparison : undefined;
  const measure = new Canvas(1, 1).getContext("2d");
  const measureText = typeset(measure, hero.faces);
  measureText.font(12);
  const notes = comparison ? matrixNotes(profile.data.abbr)
    .map(note => note.split("\n").flatMap(line => splitLine(measure, line, width - 55))) : [];
  const matrixHeight = comparison ? 40 + 47 + comparison.axes.length * 48 + 25 +
    notes.reduce((sum, lines) => sum + lines.length * 15 + 5, 0) : 0;
  const buffs = [...new Set(selected?.buffs ?? [])].map(message => {
    const split = /[:：]/u.exec(message);
    const sep = split?.index ?? message.length;
    measureText.font(15);
    const title = splitLine(measure, message.slice(0, sep), 159);
    measureText.font(13);
    const body = splitLine(measure, message.slice(sep + 1).trim(), 383);
    return { title, body, height: 16 + Math.max(title.length, body.length, 1) * 16 };
  });
  const buffsHeight = 36 + buffs.reduce((sum, row) => sum + row.height, 0);
  const changeHeight = snapshotNotice ? 35 : change ? change.reason ? 63 : 46 : 0;
  const tableTop = 515 + (changeHeight ? changeHeight + 10 : 0);
  measureText.font(15);
  const titles = layoutTrialDamageTitles([...model.rows, ...model.constellation ?? []], 40, model.trialTitleMode,
    line => measure.measureText(line).width <= 178);
  const tableHeight = 115 + titles.height;
  const matrixTop = tableTop + tableHeight + 10;
  const buffsTop = matrixTop + (matrixHeight ? matrixHeight + 10 : 0);
  const comparisonTop = buffsTop + buffsHeight;
  const contentEnd = comparisonTop + snapshotComparisonHeight(snapshotComparison);
  const height = contentEnd + 37;

  const draw: Parameters<typeof renderGenshinCard>[2] = ctx => {
    const writer = typeset(ctx, hero.faces);
    const { write } = writer;
    drawOriginalProfileBackdrop(ctx, hero.backdrop, height);
    drawOriginalProfileHero(ctx, writer, profile, hero);
    if (snapshotNotice) panel(ctx, texture, [x, 515, width, changeHeight], () => {
      fill(ctx, "#0008", [x, 515, width, changeHeight]);
      write(snapshotNotice, x + 15, 537, 12, { color: gold, maxWidth: 545 });
    });
    else if (change) panel(ctx, texture, [x, 515, width, changeHeight], () => {
      fill(ctx, "#0008", [x, 515, width, changeHeight]);
      const action = change.characterLevel ? $t("panel.damage-detail-card.text_51222b308a") : change.displayedTalent ? $t("panel.damage-detail-card.text_6b05b6349e") :
        change.constellation ? $t("panel.damage-detail-card.text_2ac287fec4") : $t("panel.damage-detail-card.text_29d3780830");
      write($t("panel.damage-detail-card.text_ba9b57ee66", { "action": action, "equipped": change.equipped }), x + 15, 534, 12, { color: gold, maxWidth: 545 });
      write($t("panel.damage-detail-card.text_77d3007d8e", { "command": change.command }), x + 15, 551, 12, { color: muted, maxWidth: 545 });
      if (change.reason) write(change.reason, x + 15, 568, 12, { color: muted, maxWidth: 545 });
    });
    damageTable(ctx, writer, texture, model, tableTop, profileId, display, titles);
    if (comparison && selected) drawMatrix(ctx, writer, texture, comparison, selected, model.selected, profile.data.abbr, notes, matrixTop, matrixHeight, display);
    drawBuffs(ctx, writer, texture, buffs, buffsTop, buffsHeight);
    if (snapshotComparison) drawSnapshotComparison(ctx, writer, snapshotComparison, x, comparisonTop + 5, width);
    ctx.save();
    shadow(ctx, "#000", 1, 1);
    write($t("panel.damage-detail-card.text_3867834e77"), 305, contentEnd + 24, 14, { align: "center" });
    ctx.restore();
  };
  return inlineImageByteLimit === undefined && !signal ? renderGenshinCard(layoutWidth, height, draw, mode, { displayWidth, scale: profile.scale })
    : renderGenshinCardForChat(layoutWidth, height, draw, mode, { displayWidth, inlineImageByteLimit, signal });
}
