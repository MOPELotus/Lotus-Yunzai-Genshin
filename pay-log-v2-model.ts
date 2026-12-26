import { createTranslator } from "../../packages/i18n/index.ts";
import catalog from "./i18n/zh-CN.json";
import { isCustomerServicePayTime, type CustomerServicePayLog, type CustomerServicePayRow } from "../../packages/hoyo-client/customer-service-pay-log.ts";
import priceCatalog from "./pay-log-prices.json";

const $t = createTranslator("genshin", catalog.messages);
export type GenshinPayCurrency = keyof typeof priceCatalog;
export const genshinPayCurrencies = Object.keys(priceCatalog) as GenshinPayCurrency[];
export const defaultGenshinPayCurrency: GenshinPayCurrency = "JPY";
const aliases: Readonly<Record<string, GenshinPayCurrency>> = { 日元: "JPY", 日圆: "JPY", 日本: "JPY", 美元: "USD", 美金: "USD", 美国: "USD", 欧元: "EUR", 韩元: "KRW", 印尼盾: "IDR", 菲律宾比索: "PHP", 巴西雷亚尔: "BRL", 卢布: "RUB", 港币: "HKD", 港元: "HKD", 新台币: "TWD", 台币: "TWD", 泰铢: "THB", 土耳其里拉: "TRY", 马币: "MYR", 新加坡元: "SGD", 英镑: "GBP", 澳元: "AUD" };
export function genshinPayCurrency(input: string): GenshinPayCurrency | undefined {
  const code = input.normalize("NFKC").trim().toUpperCase();
  return Object.hasOwn(priceCatalog, code) ? code as GenshinPayCurrency : aliases[code];
}
function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
const invalid = () => new TypeError("genshin-pay-log-invalid");
export function parseGenshinPayLogV2(value: unknown, role: Pick<CustomerServicePayLog, "uid" | "region" | "gameBiz">): CustomerServicePayLog {
  const data = object(value);
  if (!data || data.version !== 2 || data.game !== "gs" || data.uid !== role.uid || data.region !== role.region || data.gameBiz !== role.gameBiz ||
      !Number.isSafeInteger(data.updated) || Number(data.updated) < 0 || Number(data.updated) > 8_640_000_000_000_000 || !Array.isArray(data.rows) || data.rows.length > 20_000) throw invalid();
  const seen = new Set<string>();
  const rows = data.rows.map((value): CustomerServicePayRow => {
    const row = object(value);
    if (!row || typeof row.key !== "string" || row.key.length > 1024 || seen.has(row.key) || !["income", "pass", "gift"].includes(String(row.kind)) ||
        !row.key.startsWith(`${row.kind}:`) || !isCustomerServicePayTime(row.time) || typeof row.label !== "string" || row.label.length > 256 ||
        /[\p{Cc}\p{Cf}]/u.test(row.label) || !Number.isSafeInteger(row.amount) || Math.abs(Number(row.amount)) > 999_999_999_999) throw invalid();
    seen.add(row.key);
    return { key: row.key, kind: row.kind as CustomerServicePayRow["kind"], time: row.time, label: row.label, amount: Number(row.amount) };
  });
  return { version: 2, game: "gs", ...role, updated: Number(data.updated), rows };
}
export function mergeGenshinPayLogV2(previous: unknown, fetched: CustomerServicePayLog) {
  const current = parseGenshinPayLogV2(fetched, fetched);
  const rows = new Map<string, CustomerServicePayRow>();
  if (previous !== undefined) for (const row of parseGenshinPayLogV2(previous, fetched).rows) rows.set(row.key, row);
  for (const row of current.rows) {
    const saved = rows.get(row.key);
    if (saved && JSON.stringify(saved) !== JSON.stringify(row)) throw invalid();
    rows.set(row.key, row);
  }
  return parseGenshinPayLogV2({ ...current, rows: [...rows.values()].sort((a, b) => a.time.localeCompare(b.time) || a.key.localeCompare(b.key)) }, fetched);
}

const tierAmounts = [[60, 120], [300, 330, 600], [980, 1090, 1960], [1980, 2240, 3960], [3280, 3880, 6560], [6480, 8080, 12960]] as const;
const cnPrices = [6, 30, 98, 198, 328, 648, 30, 68, 128];
const income = /^(?:充值|购买获取|购买获得|直接购买|创世结晶充值|充值(?:获得|获取)创世结晶|儲值|直接購買|購買獲得|チャージ|購入|直接購入|Top[ -]?Up|Direct Purchase|Purchase|Purchased)$/iu;
const month = /购买空月祝福|空月祝福购买|空月祝福|空月の祝福|Blessing of the Welkin Moon/iu;
const pass = [/珍珠纪行|珍珠紀行|天空紀行|Gnostic Hymn/iu, /珍珠之歌|真珠の歌|Gnostic Chorus/iu];
const upgrade = /纪行成歌|紀行成歌|Gnostic Chorus Upgrade|Travel Notes/iu;
const excluded = /赠送|贈送|补偿|補償|退款|返还|返還|退还|奖励|獎勵|每日|补发|返金|refund|compensation|bonus|free/iu;
function classify(row: CustomerServicePayRow, currency: GenshinPayCurrency | "CNY") {
  const prices = currency === "CNY" ? cnPrices : priceCatalog[currency].prices;
  const label = row.label.normalize("NFKC").replace(/[「」『』“”]/gu, "").trim();
  if (excluded.test(label) || row.kind === "gift") return;
  if (row.kind === "pass") {
    if (upgrade.test(label) || /进阶|進階|升级|升級|补差|補差|升档|アップグレード|upgrade/iu.test(label)) {
      const market = currency === "CNY" ? undefined : priceCatalog[currency];
      const price = currency === "CNY" ? 78 : market && "upgrade" in market && typeof market.upgrade === "number" ? market.upgrade : undefined;
      return price && upgrade.test(label) ? { product: "upgrade", name: $t("pay-log-v2.upgrade"), price } : undefined;
    }
    const index = pass.findIndex(pattern => pattern.test(label));
    return index < 0 ? undefined : { product: `pass:${index}`, name: $t(index ? "pay-log-v2.premium" : "pay-log-v2.pass"), price: prices[index + 7]! };
  }
  if (row.amount <= 0) return;
  if (row.amount === 300 && month.test(label)) return { product: "month", name: $t("pay-log-v2.month"), price: prices[6]! };
  const index = tierAmounts.findIndex(amounts => (amounts as readonly number[]).includes(row.amount));
  return index < 0 || !income.test(label) ? undefined : { product: `tier:${index}`, name: $t("pay-log-v2.tier", { amount: tierAmounts[index]![0] }), price: prices[index]! };
}
export interface GenshinPayQuote { readonly base: GenshinPayCurrency; readonly quote: "CNY"; readonly rate: number; readonly date: string; readonly stale?: boolean }
export function convertGenshinPayMinor(minor: number, rate: number) {
  if (!Number.isSafeInteger(minor) || minor < 0 || !Number.isFinite(rate) || rate <= 0 || rate > 1000) throw invalid();
  const result = (BigInt(minor) * BigInt(Math.round(rate * 1e12)) + 500_000_000_000n) / 1_000_000_000_000n;
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw invalid();
  return Number(result) / 100;
}
export function summarizeGenshinPayLogV2(data: CustomerServicePayLog, code = defaultGenshinPayCurrency, quote?: GenshinPayQuote) {
  const ledger = parseGenshinPayLogV2(data, data), overseas = ledger.gameBiz === "hk4e_global";
  const currency = overseas ? code : "CNY";
  if (overseas && !Object.hasOwn(priceCatalog, code)) throw invalid();
  const categories = new Map<string, { name: string; count: number; minor: number }>(), months = new Map<string, number>();
  let total = 0, crystal = 0, unknown = 0;
  for (const row of ledger.rows) {
    if (row.kind === "income" && row.amount > 0) crystal += row.amount;
    if (!Number.isSafeInteger(crystal)) throw invalid();
    const item = classify(row, currency);
    if (!item) { if (row.kind !== "income" || row.amount > 0) unknown++; continue; }
    const minor = Math.round(item.price * 100), category = categories.get(item.product) ?? { name: item.name, count: 0, minor: 0 };
    category.count++; category.minor += minor; total += minor;
    categories.set(item.product, category);
    months.set(row.time.slice(0, 7), (months.get(row.time.slice(0, 7)) ?? 0) + minor);
    if (![total, crystal, category.minor].every(Number.isSafeInteger)) throw invalid();
  }
  const bars = [...months].sort(([a], [b]) => a.localeCompare(b)).map(([name, minor]) => ({ name, amount: minor / 100 }));
  const purchases = [...categories.values()].map(row => ({ name: row.name, count: row.count, amount: row.minor / 100, share: total ? Math.round(row.minor / total * 10_000) / 100 : 0 }));
  const highest = bars.reduce<{ name: string; amount: number } | undefined>((best, row) => !best || row.amount >= best.amount ? row : best, undefined);
  return { uid: ledger.uid, updated: ledger.updated, crystal, bars, purchases, paid: total / 100, highest, currency, overseas, unknown,
    source: overseas ? priceCatalog[code].source : undefined,
    ...(overseas && quote?.base === code && { quote, cny: convertGenshinPayMinor(total, quote.rate) }) };
}
export type GenshinPayLogV2Summary = ReturnType<typeof summarizeGenshinPayLogV2>;

export function genshinPayReferencePrices(code: GenshinPayCurrency) {
  if (!Object.hasOwn(priceCatalog, code)) throw invalid();
  const market = priceCatalog[code];
  return { source: market.source, rows: [
    ...tierAmounts.map((amounts, i) => ({ name: $t("pay-log-v2.tier", { amount: amounts[0] }), price: market.prices[i]! })),
    { name: $t("pay-log-v2.month"), price: market.prices[6]! },
    { name: $t("pay-log-v2.pass"), price: market.prices[7]! },
    { name: $t("pay-log-v2.premium"), price: market.prices[8]! },
  ] };
}
