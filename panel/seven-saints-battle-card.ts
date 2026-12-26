import { createTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
import { renderGenshinCard } from "../card-render.ts";
import { originalFonts, nativeGenshinResourcesDirectory } from "./personal-record-card.ts";
const $t = createTranslator("genshin", messageCatalog.messages);

export async function renderSevenSaintsBattle(model: { readonly uid: string; readonly title: string; readonly rows: readonly string[];
  readonly page: number; readonly pageCount: number },
  { signal, mode = "auto" }: { readonly signal?: AbortSignal; readonly mode?: Parameters<typeof renderGenshinCard>[3] } = {}) {
  signal?.throwIfAborted();
  const font = await originalFonts(nativeGenshinResourcesDirectory(), "font", "HYWenHei-55W.ttf");
  signal?.throwIfAborted();
  const heights = model.rows.map(row => row.includes("\n") ? 76 : 52);
  const height = 150 + heights.reduce((sum, row) => sum + row, 0);
  return renderGenshinCard(570, height, ctx => {
    ctx.fillStyle = "#eee7db"; ctx.fillRect(0, 0, 570, height);
    const draw = (value: string, x: number, y: number, size: number, color = "#393e46", max = 510) => {
      ctx.font = `${size}px ${font}`; ctx.fillStyle = color; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      ctx.fillText(value, x, y, max);
    };
    draw($t("panel.seven-saints-battle.title"), 25, 30, 26, "#79643f");
    draw(model.title, 25, 67, 20);
    draw(`UID ${model.uid} · ${model.page}/${model.pageCount}`, 25, 96, 14, "#7c8189");
    let top = 119;
    model.rows.forEach((row, index) => {
      ctx.fillStyle = "#ffffffd9"; ctx.beginPath(); ctx.roundRect(15, top, 540, heights[index]! - 8, 9); ctx.fill();
      row.split("\n").forEach((line, lineIndex) => draw(line, 28, top + 22 + lineIndex * 25, lineIndex ? 15 : 17));
      top += heights[index]!;
    });
    draw("Lotus-Yunzai · 原神", 25, height - 10, 14);
  }, mode);
}
