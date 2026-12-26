import { createTranslator } from "../../packages/i18n/index.ts";
import catalog from "./i18n/zh-CN.json";
import { renderGenshinCardForChat } from "./card-render.ts";
import { nativeGenshinResourcesDirectory, originalFonts } from "./panel/personal-record-card.ts";
import type { GenshinPayLogV2Summary } from "./pay-log-v2-model.ts";

const $t = createTranslator("genshin", catalog.messages);
export function genshinPayMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("zh-CN", { style: "currency", currency, currencyDisplay: "code", maximumFractionDigits: 2 }).format(amount);
}
export function genshinPayLogV2Text(model: GenshinPayLogV2Summary) {
  return [
    $t("pay-log-v2.total", { uid: model.uid, amount: genshinPayMoney(model.paid, model.currency), unknown: model.unknown }),
    $t("pay-log-v2.updated", { date: new Date(model.updated).toISOString().slice(0, 10) }),
    ...model.purchases.map(row => $t("pay-log-v2.detail", { product: row.name, count: row.count, amount: genshinPayMoney(row.amount, model.currency) })),
    ...model.bars.slice(-12).map(row => `${row.name} · ${genshinPayMoney(row.amount, model.currency)}`),
    model.overseas ? model.quote ? $t("pay-log-v2.rate", { currency: model.currency, rate: model.quote.rate, date: model.quote.date }) :
      $t("pay-log-v2.rate-unavailable", { currency: model.currency }) : "",
    model.cny !== undefined ? `≈ ${genshinPayMoney(model.cny, "CNY")}` : "",
    model.source ? model.source.kind === "archive" && "date" in model.source ? $t("pay-log-v2.price-archive", { date: model.source.date }) : $t("pay-log-v2.price-source") : "",
    $t("pay-log-v2.reference"),
  ].filter(Boolean).join("\n");
}
export async function renderGenshinPayLogV2(model: GenshinPayLogV2Summary, { mode = "auto", signal, inlineImageByteLimit }:
  { readonly mode?: Parameters<typeof renderGenshinCardForChat>[3]; readonly signal?: AbortSignal; readonly inlineImageByteLimit?: number } = {}) {
  signal?.throwIfAborted();
  const font = await originalFonts(nativeGenshinResourcesDirectory(), "font", undefined, '"Noto Sans CJK SC", sans-serif');
  const width = 760, productRows = Math.ceil(model.purchases.length / 2), monthly = model.bars.slice(-12);
  const chartY = 250 + productRows * 64, height = chartY + 395;
  return renderGenshinCardForChat(width, height, ctx => {
    const text = (value: string, x: number, y: number, size = 20, color = "#263041", align: CanvasTextAlign = "left") => {
      ctx.font = `${size}px ${font}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "middle";
      ctx.fillText(value, x, y, align === "right" ? x - 42 : align === "center" ? width - 64 : width - x - 30);
    };
    ctx.fillStyle = "#f2f4f8"; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(20, 20, width - 40, height - 75, 20); ctx.fill();
    text($t("pay-log-v2.title"), 42, 58, 30);
    text(`UID ${model.uid} · ${model.currency}`, 42, 99, 18, "#627088");
    text(genshinPayMoney(model.paid, model.currency), 42, 151, 35, "#146a95");
    if (model.cny !== undefined) text(`≈ ${genshinPayMoney(model.cny, "CNY")}`, width - 45, 154, 23, "#627088", "right");
    text($t("pay-log-v2.updated", { date: new Date(model.updated).toISOString().slice(0, 10) }), 42, 193, 16, "#627088");
    for (const [index, product] of model.purchases.entries()) {
      const x = 42 + index % 2 * 350, y = 240 + Math.floor(index / 2) * 64;
      text(`${product.name} ×${product.count}`, x, y, 18);
      text(genshinPayMoney(product.amount, model.currency), x, y + 25, 18, "#146a95");
    }
    const top = chartY + 18, bottom = chartY + 180, left = 52, chartWidth = width - 100;
    const max = Math.max(...monthly.map(row => row.amount), 1), slot = chartWidth / Math.max(monthly.length, 1);
    for (const [index, month] of monthly.entries()) {
      const x = left + slot * index, barHeight = month.amount / max * 132;
      ctx.fillStyle = "#70b7cc"; ctx.beginPath(); ctx.roundRect(x + slot * .18, bottom - barHeight, slot * .64, barHeight || 1, 3); ctx.fill();
      text(month.name, x + slot / 2, bottom + 20, monthly.length > 8 ? 12 : 16, "#627088", "center");
      if (monthly.length <= 6) text(String(month.amount), x + slot / 2, bottom - barHeight - 13, 13, "#627088", "center");
    }
    ctx.strokeStyle = "#d9dee8"; ctx.beginPath(); ctx.moveTo(left, bottom); ctx.lineTo(left + chartWidth, bottom); ctx.stroke();
    if (!monthly.length) text($t("pay-log-v2.no-records", { count: model.unknown }), 42, top + 50, 18, "#627088");
    text($t("pay-log-v2.unknown", { count: model.unknown }), 42, bottom + 58, 16, "#627088");
    const rate = model.quote ? $t("pay-log-v2.rate", { currency: model.currency, rate: model.quote.rate, date: model.quote.date }) :
      model.overseas ? $t("pay-log-v2.rate-unavailable", { currency: model.currency }) : "";
    if (rate) text(rate, 42, bottom + 87, 14, "#627088");
    if (model.source) text(model.source.kind === "archive" && "date" in model.source ? $t("pay-log-v2.price-archive", { date: model.source.date }) : $t("pay-log-v2.price-source"), 42, bottom + 116, 15, "#627088");
    text($t("pay-log-v2.reference"), 42, bottom + 145, 16, "#627088");
    ctx.shadowColor = "#fff"; ctx.shadowBlur = 2;
    text($t("pay-log-v2.footer"), width / 2, height - 30, 18, "#263041", "center");
  }, mode, { signal, inlineImageByteLimit, displayWidth: width });
}
