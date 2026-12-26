import { createTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
const $t = createTranslator("genshin", messageCatalog.messages);

type Json = Record<string, unknown>;
const object = (value: unknown): Json | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Json : undefined;
const label = (value: unknown) => typeof value === "string" && value.isWellFormed() ? value.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().slice(0, 80) : "";
const fail = (): never => { throw new Error($t("panel.seven-saints-battle.invalidResponse")); };
const integer = (value: unknown, max: number) => {
  const number = typeof value === "string" && /^\d{1,12}$/u.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number >= 0 && number <= max ? number : undefined;
};
function rows(value: unknown, max: number): readonly Json[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > max) return fail();
  return value.map(entry => object(entry) ?? fail());
}
export interface SevenSaintsSchedule { readonly id: string; readonly name: string }
export function sevenSaintsSchedules(data: Json): readonly SevenSaintsSchedule[] {
  const seen = new Set<string>();
  return rows(data.schedule_list, 240).map(row => {
    const id = typeof row.id === "number" && Number.isSafeInteger(row.id) ? String(row.id) : row.id;
    const name = label(row.name);
    if (typeof id !== "string" || !/^[1-9]\d{0,15}$/u.test(id) || seen.has(id) || !name) return fail();
    seen.add(id);
    return { id, name };
  });
}
export interface SevenSaintsChallenge {
  readonly wins?: number;
  readonly honors: readonly string[];
  readonly decks: readonly { readonly name: string; readonly wins?: number; readonly characters: readonly string[] }[];
}
export function sevenSaintsChallenge(data: Json): SevenSaintsChallenge {
  if (data.basic != null && !object(data.basic)) return fail();
  const basic = object(data.basic);
  const wins = integer(basic?.win_cnt, 9999);
  if (basic?.win_cnt != null && wins === undefined) return fail();
  return { wins,
    honors: rows(data.honor_character, 100).map(row => label(row.name) || label(row.card_name)).filter(Boolean),
    decks: rows(data.deck_list, 100).map(row => {
      const deck = object(row.deck) ?? fail();
      const count = integer(row.win_cnt, 9999);
      if (row.win_cnt != null && count === undefined) return fail();
      return { name: label(deck.name), wins: count,
        characters: rows(deck.avatar_cards, 3).map(card => label(card.name) || label(card.card_name)).filter(Boolean) };
    }),
  };
}
export interface SevenSaintsMatch {
  readonly won: boolean;
  readonly type: string;
  readonly time: string;
  readonly self: string;
  readonly opponent: string;
}
export function sevenSaintsMatches(data: Json, favourites: boolean): readonly SevenSaintsMatch[] {
  return rows(data[favourites ? "favourite_matches" : "recent_matches"], 100).map(row => {
    const time = object(row.match_time) ?? fail();
    const year = integer(time.year, 9999), month = integer(time.month, 12), day = integer(time.day, 31),
      hour = integer(time.hour, 23), minute = integer(time.minute, 59);
    if (!year || year < 2020 || !month || !day || hour === undefined || minute === undefined || typeof row.is_win !== "boolean") return fail();
    const actual = new Date(Date.UTC(year, month - 1, day));
    if (actual.getUTCFullYear() !== year || actual.getUTCMonth() !== month - 1 || actual.getUTCDate() !== day) return fail();
    const self = object(row.self) ?? fail(), opponent = object(row.opposite) ?? fail();
    const pad = (number: number) => String(number).padStart(2, "0");
    return { won: row.is_win, type: label(row.match_type), self: label(self.name), opponent: label(opponent.name),
      time: `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)}` };
  });
}
