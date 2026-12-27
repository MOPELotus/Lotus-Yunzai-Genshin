import { gameCommandProfileId, MAX_PROFILE_ID, ProfileError } from "@lotus-yunzai/account";
import { ImageSizeLimitError } from "@lotus-yunzai/skia";
import { createTranslator } from "../../../packages/i18n/index.ts";
import catalog from "../i18n/zh-CN.json";
import { genshinCommandOwner, genshinScopedSignal, type GenshinScopedContext } from "../scoped-context.ts";
import { ownedGenshinRole, type GenshinRoleProfiles } from "../owned-role.ts";
import { selectAvatar, type PanelAvatar, type PanelSnapshot } from "./model.ts";
import type { PanelTheme } from "./theme.ts";
import type { SnapshotFeatureContext } from "./snapshot-settings.ts";
import type { SnapshotComparison } from "./snapshot-comparison.ts";
import { snapshotComparisonRows, type SnapshotComparisonDisplay } from "./snapshot-comparison-card.ts";
import { compareEquipmentSnapshots, equipmentSnapshotDigest, EquipmentSnapshotError, type createEquipmentSnapshotStore, type EquipmentSnapshot } from "./snapshot-store.ts";

const t = createTranslator("genshin", catalog.messages);
const message = (key: string, values?: Readonly<Record<string, string | number>>) => t(`panel.snapshot.${key}`, values);
const identifier = "[a-f0-9]{8}(?:-[a-f0-9-]{27})?";
type Intent = { readonly profileId: number } & (
  { readonly kind: "list" } | { readonly kind: "save"; readonly name?: string } |
  { readonly kind: "remove"; readonly ids: readonly string[] } |
  { readonly kind: "diff"; readonly from: string; readonly to?: string; readonly page?: number } |
  { readonly kind: "view"; readonly id: string; readonly name: string; readonly mode: "profile" | "artifacts" | "damage" });
export function matchEquipmentSnapshot(message: string): Intent | undefined {
  const suffix = /(?:\s+档案\s*([1-9]\d{0,2}))$/u.exec(message);
  const profileId = gameCommandProfileId("gs", suffix?.[1]);
  if (profileId > MAX_PROFILE_ID) return;
  const input = (suffix ? message.slice(0, suffix.index) : message).trim();
  if (/^#(?:原神)?(?:配装|装备)?快照(?:列表)?$/u.test(input)) return { kind: "list", profileId };
  const save = /^#(?:原神)?(?:保存|创建|新建)(?:配装|装备)?快照(?:\s+([^\r\n]+))?$/u.exec(input);
  if (save) return { kind: "save", profileId, name: save[1] };
  const remove = new RegExp(`^#(?:原神)?(?:删除|移除)(?:配装|装备)?快照\\s+(${identifier}(?:\\s+${identifier}){0,49})$`, "u").exec(input);
  if (remove) return { kind: "remove", profileId, ids: remove[1]!.split(/\s+/u) };
  const diff = new RegExp(`^#(?:原神)?(?:配装|装备)?快照对比\\s+(${identifier})(?:\\s+(${identifier}|当前))?(?:\\s+第([1-9]\\d{0,2})页)?$`, "u").exec(input);
  if (diff) return { kind: "diff", profileId, from: diff[1]!, to: diff[2] === "当前" ? undefined : diff[2], ...(diff[3] && { page: Number(diff[3]) }) };
  const view = new RegExp(`^#(?:原神)?(?:配装|装备)?快照\\s+(${identifier})\\s+([^#\\r\\n]{1,30}?)(面板|伤害|圣遗物)$`, "u").exec(input);
  if (view) return { kind: "view", profileId, id: view[1]!, name: view[2]!.trim(),
    mode: view[3] === "伤害" ? "damage" : view[3] === "圣遗物" ? "artifacts" : "profile" };
}

type SnapshotContext = GenshinScopedContext & SnapshotFeatureContext & { readonly isDelegated?: boolean; readonly message?: string | readonly { readonly type: string; readonly qq?: unknown }[];
  readonly inlineImageByteLimit?: number };
type Image = { readonly type: "image"; readonly file: Uint8Array };
type SnapshotReply = string | Image | { readonly type: "forward"; readonly nodes: readonly string[] };
const date = (at: number) => new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
const reference = (entry: EquipmentSnapshot) => entry.id.slice(0, 8);
const find = (entries: readonly EquipmentSnapshot[], id: string) => {
  const matches = entries.filter(entry => entry.id === id || reference(entry) === id);
  return matches.length === 1 ? matches[0] : undefined;
};
function linesReply(lines: readonly string[]): SnapshotReply {
  if (lines.join("\n").length <= 2500) return lines.join("\n");
  const nodes: string[] = [];
  for (let index = 0; index < lines.length; index += 16) nodes.push(lines.slice(index, index + 16).join("\n"));
  return { type: "forward", nodes };
}

export function equipmentSnapshotComparisonPage(lines: readonly string[], page = 1) {
  const size = 120, pages = Math.max(1, Math.ceil(lines.length / size));
  return { pages, rows: Number.isSafeInteger(page) && page > 0 && page <= pages ? lines.slice((page - 1) * size, page * size) : undefined };
}

export function createEquipmentSnapshotCommand({ profiles, store, readPanel, discardedAt, theme, render, compare, signal, enabled = () => true, now = Date.now }: {
  readonly profiles: GenshinRoleProfiles;
  readonly store: ReturnType<typeof createEquipmentSnapshotStore>;
  readonly readPanel: (owner: string, uid: string, theme: PanelTheme, account: string) => Promise<PanelSnapshot | undefined>;
  readonly discardedAt: (owner: string, uid: string) => Promise<number>;
  readonly theme: () => Promise<PanelTheme>;
  readonly render: (snapshot: PanelSnapshot, avatar: PanelAvatar, assets: PanelTheme, mode: "profile" | "artifacts" | "damage",
    label: string, context: SnapshotContext, owner: string, comparison?: SnapshotComparisonDisplay) => Promise<Image | string>;
  readonly compare?: (before: PanelAvatar, after: PanelAvatar, assets: PanelTheme, context: SnapshotContext, owner: string) => Promise<SnapshotComparison>;
  readonly signal: AbortSignal;
  readonly enabled?: (context: SnapshotContext) => boolean | Promise<boolean>;
  readonly now?: () => number;
}) {
  return async (intent: Intent, context: SnapshotContext): Promise<SnapshotReply | undefined> => {
    const active = genshinScopedSignal(context, signal);
    if (active.aborted) return;
    const owner = genshinCommandOwner(context);
    if (!owner || context.isDelegated || Array.isArray(context.message) && context.message.some(segment => segment.type === "at" &&
      segment.qq !== "all" && String(segment.qq) !== owner)) return message("ownOnly");
    try {
      if (await enabled(context) !== true) return message("settings.disabled");
      const owned = await ownedGenshinRole(profiles, owner, intent.profileId);
      const { uid, region, gameBiz } = owned.source.role;
      const boundary = await discardedAt(owner, uid);
      async function verify() {
        active.throwIfAborted();
        if (await enabled(context) !== true) throw new EquipmentSnapshotError("disabled");
        const latest = await ownedGenshinRole(profiles, owner!, intent.profileId);
        if (latest.accountId !== owned.accountId || latest.source.revision !== owned.source.revision || latest.source.role.uid !== uid ||
          latest.source.role.region !== region || latest.source.role.gameBiz !== gameBiz || await discardedAt(owner!, uid) !== boundary) {
          throw new ProfileError("changed", "equipment-snapshot-changed");
        }
        active.throwIfAborted();
      }
      const assets = await theme();
      const entries = await store.list(owner, uid, assets, boundary);
      await verify();
      async function verifyComparison(saved: readonly EquipmentSnapshot[], currentDigest?: string) {
        await verify();
        const latest = await store.list(owner!, uid, assets, boundary);
        if (saved.some(entry => !latest.some(row => row.id === entry.id && row.digest === entry.digest))) {
          throw new ProfileError("changed", "equipment-snapshot-changed");
        }
        if (currentDigest !== undefined) {
          const current = await readPanel(owner!, uid, assets, owned.accountId);
          if (!current || equipmentSnapshotDigest(current) !== currentDigest) throw new ProfileError("changed", "equipment-snapshot-changed");
        }
        await verify();
      }
      if (intent.kind === "list") return entries.length ? linesReply([
        message("list", { uid, manual: entries.filter(row => row.kind === "manual").length, auto: entries.filter(row => row.kind === "auto").length }),
        ...entries.map(row => message("row", { id: reference(row), name: row.name, time: date(row.createdAt),
          count: Object.keys(row.panel.avatars).length, kind: message(row.kind) })),
      ]) : message("listEmpty");
      if (intent.kind === "save") {
        const current = await readPanel(owner, uid, assets, owned.accountId);
        if (!current || !Object.keys(current.avatars).length) return message("empty");
        const at = now(), name = intent.name ?? `snap-${at}`;
        const saved = await store.save(owner, current, assets, boundary, "manual", name, at, verify, { enabled: () => enabled(context) });
        return message("saved", { name: saved.name, id: reference(saved), count: Object.keys(saved.panel.avatars).length });
      }
      if (intent.kind === "remove") {
        const selected = intent.ids.map(id => find(entries, id));
        const missing = selected.findIndex(row => row === undefined);
        if (missing >= 0) return message("missing", { id: intent.ids[missing]! });
        return message("deleted", { count: await store.remove(owner, uid, assets, boundary, selected.map(row => row!.id), verify,
          { enabled: () => enabled(context) }) });
      }
      const from = find(entries, intent.kind === "view" ? intent.id : intent.from);
      if (!from) return message("missing", { id: intent.kind === "view" ? intent.id : intent.from });
      if (intent.kind === "view") {
        const avatar = selectAvatar(from.panel, intent.name, assets);
        if (!avatar) return message("unknownAvatar", { name: intent.name });
        const current = compare ? await readPanel(owner, uid, assets, owned.accountId) : undefined;
        await verify();
        const baseline = current?.avatars[String(avatar.id)];
        const comparison = compare && baseline?.elem === avatar.elem ? {
          values: await compare(baseline, avatar, assets, context, owner), beforeLabel: message("current"), afterLabel: from.name,
        } : undefined;
        const currentDigest = comparison && current ? equipmentSnapshotDigest(current) : undefined;
        await verifyComparison([from], currentDigest);
        const reply = await render(from.panel, avatar, assets, intent.mode,
          message("historyLabel", { name: from.name, time: date(from.createdAt) }), context, owner, comparison);
        await verifyComparison([from], currentDigest);
        return reply;
      }
      const selected = intent.to && find(entries, intent.to);
      if (intent.to && !selected) return message("missing", { id: intent.to });
      const to = selected ? selected.panel : await readPanel(owner, uid, assets, owned.accountId);
      if (!to) return message("empty");
      const currentDigest = selected ? undefined : equipmentSnapshotDigest(to);
      const differences = compareEquipmentSnapshots(from.panel, to);
      const lines = [message("diffTitle", { uid, from: from.name, to: selected ? selected.name : message("current") }), message("comparisonNote")];
      for (const row of differences) {
        lines.push(message("change", { name: row.avatar.name, slot: message(row.slot === "weapon" ? "weapon" : `slot${row.slot}`),
          before: row.before ?? message("unequipped"), after: row.after ?? message("unequipped") }));
        if (row.before) lines.push(row.matchingOwners.length ? message("location", { owners: row.matchingOwners.join("、") }) : message("notFound"));
        if (row.matchingOwners.length > 1) lines.push(message("ambiguous", { count: row.matchingOwners.length }));
      }
      if (!differences.length) lines.push(message("diffEmpty"));
      if (compare) {
        for (const before of Object.values(from.panel.avatars)) {
          const after = to.avatars[String(before.id)];
          if (!after || after.elem !== before.elem || equipmentSnapshotDigest({ uid, avatars: { [before.id]: before } }) ===
            equipmentSnapshotDigest({ uid, avatars: { [after.id]: after } })) continue;
          await verify();
          const display = { values: await compare(before, after, assets, context, owner), beforeLabel: from.name,
            afterLabel: selected ? selected.name : message("current") };
          const rows = snapshotComparisonRows(display);
          lines.push(message("comparison.heading", { from: `${before.name} · ${display.beforeLabel}`, to: display.afterLabel }), message("comparison.recalculated"));
          lines.push(...(rows.length ? rows.map(row => message("comparison.attribute", { name: row.label, before: row.before, after: row.after, delta: row.delta }))
            : [message("comparison.missing")]));
        }
      }
      await verifyComparison(selected ? [from, selected] : [from], currentDigest);
      const page = intent.page ?? 1, result = equipmentSnapshotComparisonPage(lines, page);
      if (!result.rows) return message("comparison.invalidPage", { pages: result.pages });
      const reply = result.pages > 1 ? [message("comparison.page", { page, pages: result.pages }), ...result.rows] : result.rows;
      if (page < result.pages) reply.push(message("comparison.nextPage", { command:
        `#装备快照对比 ${reference(from)} ${selected ? reference(selected) : "当前"} 第${page + 1}页${intent.profileId > 1 ? ` 档案${intent.profileId}` : ""}` }));
      return linesReply(reply);
    } catch (error) {
      if (active.aborted) return;
      if (error instanceof ImageSizeLimitError) return error.message;
      if (error instanceof EquipmentSnapshotError && error.code !== "corrupt") return message(error.code === "disabled" ? "settings.disabled" : error.code);
      if (error instanceof ProfileError) return message(error.code === "changed" ? "changed" : "login");
      return message("failed");
    }
  };
}
