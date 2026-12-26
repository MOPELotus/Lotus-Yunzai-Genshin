import { gameCommandProfileId, MAX_PROFILE_ID, ProfileError, type ProfileRequestContext } from "@lotus-yunzai/account";
import { HoyoRequestError } from "@lotus-yunzai/hoyo-client";
import type { GenshinGcgBattleOptions } from "../../../packages/hoyo-client/genshin-gcg-battle.ts";
import { createTranslator } from "../../../packages/i18n/index.ts";
import type { ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import messageCatalog from "../i18n/zh-CN.json";
import { genshinCommandOwner, genshinScopedSignal } from "../scoped-context.ts";
import { ownedGenshinRole, type GenshinRoleProfiles } from "../owned-role.ts";
import { sevenSaintsChallenge, sevenSaintsMatches, sevenSaintsSchedules } from "./seven-saints-battle-model.ts";
import { renderSevenSaintsBattle } from "./seven-saints-battle-card.ts";
const $t = createTranslator("genshin", messageCatalog.messages);

const command = /^#*(?:原神)?七圣(?:召唤)?(胜冠(?:之试)?期数|胜冠之试|比赛记录|收藏比赛)(?:\s+([1-9]\d{0,15}))?(?:\s+档案\s*([1-9]\d{0,2}))?$/u;
export function matchSevenSaintsBattle(message: string) {
  const match = command.exec(message.trim().replace(/^＃/u, "#"));
  if (!match || match[2] && match[1] !== "胜冠之试") return;
  const kind = match[1]!.endsWith("期数") ? "schedules" : match[1] === "胜冠之试" ? "challenge" : "matches";
  return { kind, scheduleId: match[2], favourites: match[1] === "收藏比赛", profileId: gameCommandProfileId("gs", match[3]) } as const;
}
type Query = NonNullable<ReturnType<typeof matchSevenSaintsBattle>>;
type Image = { readonly type: "image"; readonly file: Uint8Array };
type Context = { readonly user_id?: number; readonly profileOwner?: ScopedBusinessIdentity; readonly message_type?: string;
  readonly isDelegated?: boolean; readonly privateCredentialSignal?: AbortSignal; reply(message: string | Image): unknown };
type Client = { fetchGenshinGcgBattle(source: ProfileRequestContext, options: GenshinGcgBattleOptions):
  Promise<{ readonly uid: string; readonly region: string; readonly data: Record<string, unknown>; readonly revision: string }> };

export function createSevenSaintsBattleQuery(profiles: GenshinRoleProfiles, client: Client, lifecycle: AbortSignal,
  { render = renderSevenSaintsBattle }: { readonly render?: typeof renderSevenSaintsBattle } = {}) {
  const pending = new Set<string>();
  return async (query: Query, context: Context) => {
    const owner = genshinCommandOwner(context);
    if (lifecycle.aborted || context.privateCredentialSignal?.aborted) return;
    if (!owner || context.isDelegated || !["private", "group"].includes(context.message_type ?? "")) return $t("panel.seven-saints-battle.notAllowed");
    if (query.profileId < 1 || query.profileId > MAX_PROFILE_ID) return $t("panel.seven-saints-battle.invalidProfile");
    const signal = genshinScopedSignal(context, lifecycle);
    const key = `${owner}:${query.profileId}`;
    if (pending.has(key)) return $t("panel.seven-saints-battle.busy");
    pending.add(key);
    try {
      const binding = await ownedGenshinRole(profiles, String(owner), query.profileId);
      const { uid, region, gameBiz } = binding.source.role;
      let source = binding.source;
      const verify = async () => {
        signal.throwIfAborted();
        const latest = await ownedGenshinRole(profiles, String(owner), query.profileId);
        if (latest.accountId !== binding.accountId || latest.source.revision !== source.revision || latest.source.role.uid !== uid ||
          latest.source.role.region !== region || latest.source.role.gameBiz !== gameBiz) throw new ProfileError("changed", $t("panel.seven-saints-battle.changed"));
        signal.throwIfAborted();
      };
      const read = async (options: GenshinGcgBattleOptions) => {
        await verify();
        const result = await client.fetchGenshinGcgBattle(source, options);
        source = { ...source, revision: result.revision };
        await verify();
        if (result.uid !== uid || result.region !== region) throw new Error($t("panel.seven-saints-battle.invalidResponse"));
        // A cookie refresh can update the request context used for the next read.
        source = (await ownedGenshinRole(profiles, String(owner), query.profileId)).source;
        return result.data;
      };
      let title: string, rows: string[];
      if (query.kind === "matches") {
        title = $t(query.favourites ? "panel.seven-saints-battle.favouritesTitle" : "panel.seven-saints-battle.matchesTitle");
        const matches = sevenSaintsMatches(await read({ kind: "matches", signal }), query.favourites);
        rows = matches.map(match => `${match.time} · ${$t(match.won ? "panel.seven-saints-battle.win" : "panel.seven-saints-battle.loss")}\n${match.self || "—"} ${$t("panel.seven-saints-battle.versus")} ${match.opponent || "—"}${match.type ? ` · ${match.type}` : ""}`);
        if (!rows.length) return $t("panel.seven-saints-battle.noMatches");
      } else {
        const schedules = sevenSaintsSchedules(await read({ kind: "schedules", signal }));
        if (!schedules.length) return $t("panel.seven-saints-battle.noSchedules");
        if (query.kind === "schedules") {
          title = $t("panel.seven-saints-battle.schedulesTitle");
          rows = schedules.map(schedule => `${schedule.id} · ${schedule.name}`);
        } else {
          const selected = query.scheduleId ? schedules.find(row => row.id === query.scheduleId) : schedules[0];
          if (!selected) return $t("panel.seven-saints-battle.unknownSchedule", { scheduleId: query.scheduleId!,
            command: `#七圣胜冠期数${query.profileId === 1 ? "" : ` 档案${query.profileId}`}` });
          const challenge = sevenSaintsChallenge(await read({ kind: "challenge", scheduleId: selected.id, signal }));
          title = `${$t("panel.seven-saints-battle.challengeTitle")} · ${selected.name}`;
          rows = [challenge.wins === undefined ? $t("panel.seven-saints-battle.noData") : $t("panel.seven-saints-battle.bestWins", { wins: challenge.wins }),
            `${$t("panel.seven-saints-battle.honors")} · ${challenge.honors.join("、") || "—"}`,
            ...challenge.decks.map(deck => `${deck.name || $t("panel.seven-saints-battle.decks")} · ${deck.wins === undefined ? "—" : $t("panel.seven-saints-battle.wins", { wins: deck.wins })}\n${deck.characters.join("、") || "—"}`)];
        }
      }
      const size = query.kind === "matches" ? 8 : 12, count = Math.ceil(rows.length / size);
      for (let page = 0; page < count; page++) {
        await verify();
        const chunk = rows.slice(page * size, (page + 1) * size);
        let output: Image | string;
        try { output = { type: "image", file: (await render({ uid, title, rows: chunk, page: page + 1, pageCount: count }, { signal })).png }; }
        catch { signal.throwIfAborted(); output = [`${title} · UID ${uid} · ${page + 1}/${count}`, ...chunk].join("\n"); }
        await verify();
        if (page + 1 === count) return [output, $t("panel.seven-saints-battle.navigation")] as const;
        if (await context.reply(output) !== true) return;
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ProfileError) return $t(error.code === "changed" ? "panel.seven-saints-battle.changed" : "panel.seven-saints-battle.loginRequired");
      if (error instanceof HoyoRequestError) return error.code === "profile-changed" ? $t("panel.seven-saints-battle.changed") : error.message;
      return $t("panel.seven-saints-battle.requestFailed");
    } finally { pending.delete(key); }
  };
}
