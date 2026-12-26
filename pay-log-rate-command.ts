import { createTranslator } from "../../packages/i18n/index.ts";
import catalog from "./i18n/zh-CN.json";
import { genshinPayMoney } from "./pay-log-v2-card.ts";
import { convertGenshinPayMinor, genshinPayCurrencies, genshinPayCurrency, genshinPayReferencePrices } from "./pay-log-v2-model.ts";
import type { createGenshinPayRateReader } from "./pay-log-rate.ts";

const $t = createTranslator("genshin", catalog.messages);
export async function genshinPayRateComparison(input: string | undefined, readRate: ReturnType<typeof createGenshinPayRateReader>, signal: AbortSignal) {
  const selected = input === undefined ? undefined : genshinPayCurrency(input);
  if (input !== undefined && !selected) return $t("pay-log-v2.currency-invalid");
  const codes = selected ? [selected] : genshinPayCurrencies;
  const output: string[] = [$t("pay-log-v2.rate-title")];
  // Bound anonymous public-rate concurrency, independently of private record queries.
  for (let start = 0; start < codes.length; start += 4) {
    signal.throwIfAborted();
    const batch = await Promise.all(codes.slice(start, start + 4).map(async code => {
      const quote = await readRate(code, signal), price = genshinPayReferencePrices(code);
      const rows = selected ? price.rows : [price.rows[5]!];
      return [code, ...rows.map(row => $t("pay-log-v2.price-row", { product: row.name, amount: genshinPayMoney(row.price, code),
        converted: quote ? `≈ ${genshinPayMoney(convertGenshinPayMinor(Math.round(row.price * 100), quote.rate), "CNY")}` : "" })),
        quote ? $t("pay-log-v2.rate", { currency: code, rate: quote.rate, date: quote.date }) : $t("pay-log-v2.rate-unavailable", { currency: code }),
        price.source.kind === "archive" && "date" in price.source ? $t("pay-log-v2.price-archive", { date: price.source.date }) : $t("pay-log-v2.price-source"),
      ].join("\n");
    }));
    output.push(...batch);
  }
  return [...output, $t("pay-log-v2.compare-footer")].join("\n\n");
}
