import type { GenshinPayCurrency, GenshinPayQuote } from "./pay-log-v2-model.ts";
import { genshinPayCurrencies } from "./pay-log-v2-model.ts";

const maxAge = 7 * 86_400_000, ttl = 6 * 3_600_000;
export function createGenshinPayRateReader({ transport = fetch, now = Date.now }: { readonly transport?: (url: URL, init?: RequestInit) => Promise<Response>; readonly now?: () => number } = {}) {
  const cache = new Map<GenshinPayCurrency, { quote: GenshinPayQuote; at: number }>();
  const pending = new Map<GenshinPayCurrency, Promise<GenshinPayQuote | undefined>>();
  return async function quote(code: GenshinPayCurrency, signal?: AbortSignal): Promise<GenshinPayQuote | undefined> {
    if (!genshinPayCurrencies.includes(code)) throw new TypeError("genshin-pay-currency-invalid");
    const valid = (value: GenshinPayQuote) => {
      const day = /^20\d{2}-\d{2}-\d{2}$/u.test(value.date) ? Date.parse(`${value.date}T00:00:00Z`) : NaN;
      return value.base === code && value.quote === "CNY" && Number.isFinite(value.rate) && value.rate > 0 && value.rate < 1000 &&
        Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value.date && day <= now() && now() - day < maxAge;
    };
    const saved = cache.get(code);
    if (saved && valid(saved.quote) && now() - saved.at < ttl) return saved.quote;
    if (!pending.has(code)) {
      pending.set(code, (async () => {
        try {
          // Only a currency pair is sent. No user identity, purchase history or amount leaves the bot.
          const url = new URL(`https://api.frankfurter.dev/v2/rate/${code}/CNY`);
          const deadline = AbortSignal.timeout(5_000);
          const response = await transport(url, { redirect: "error", credentials: "omit", signal: deadline });
          if (!response.ok || response.redirected || response.url && response.url !== url.href || Number(response.headers.get("content-length")) > 16_384) throw new Error("rate-response");
          if (!response.body) throw new Error("rate-response");
          const reader = response.body.getReader(), parts: Uint8Array[] = [];
          let size = 0;
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              size += value.length;
              if (size > 16_384) throw new Error("rate-response");
              parts.push(value);
            }
          } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
          const value = JSON.parse(Buffer.concat(parts).toString("utf8")) as GenshinPayQuote;
          if (!valid(value) || saved && value.date < saved.quote.date) throw new Error("rate-response");
          const result = { base: code, quote: "CNY" as const, rate: value.rate, date: value.date };
          cache.set(code, { quote: result, at: now() });
          return result;
        } catch { return saved && valid(saved.quote) ? { ...saved.quote, stale: true } : undefined; }
      })().finally(() => pending.delete(code)));
    }
    signal?.throwIfAborted();
    const result = await pending.get(code);
    signal?.throwIfAborted();
    return result;
  };
}
