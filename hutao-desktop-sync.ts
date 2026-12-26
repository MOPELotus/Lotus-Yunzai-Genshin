import { exportGenshinUigf, selectGenshinUigf, type GenshinUigfItemResolver } from "./gacha-uigf.ts";
import type { createGenshinGachaHistoryStore } from "./gacha-store.ts";
import { HutaoDesktopError, type createHutaoDesktopClient, type HutaoDesktopRecord } from "./hutao-desktop-client.ts";
import type { createHutaoDesktopSessions } from "./hutao-desktop-session.ts";

type Client = ReturnType<typeof createHutaoDesktopClient>;
type Sessions = ReturnType<typeof createHutaoDesktopSessions>;
type History = Pick<ReturnType<typeof createGenshinGachaHistoryStore>, "read" | "merge">;
export class HutaoDesktopPartialUploadError extends HutaoDesktopError {
  constructor(readonly uid: string, readonly saved: number, readonly sent: number, readonly total: number) { super("unavailable"); }
}
export interface HutaoDesktopSyncTarget {
  readonly owner: string; readonly profileId: number; readonly uid: string; readonly identity: string;
  readonly verify: () => Promise<void>; readonly signal?: AbortSignal;
}
function compareId(a: string, b: string) { return a.length - b.length || (a === b ? 0 : a < b ? -1 : 1); }
function supported(item: HutaoDesktopRecord) {
  return [200, 301, 302, 500].includes(item.QueryType) &&
    (item.GachaType === item.QueryType || (item.QueryType === 301 && item.GachaType === 400));
}

export function createHutaoDesktopSync(client: Client, sessions: Sessions, history: History,
  resolveItem: () => Promise<GenshinUigfItemResolver>, now = () => new Date()) {
  return {
    download(target: HutaoDesktopSyncTarget) {
      const { owner, profileId, uid, identity, verify, signal } = target;
      return sessions.run(owner, profileId, identity, verify, async (request, verifySession) => {
        const records: HutaoDesktopRecord[] = [];
        const seen = new Set<string>(); let before: string | undefined;
        for (let page = 0; ; page++) {
          if (page >= 1000) throw new HutaoDesktopError("invalid");
          const data = await request(token => client.records(token, uid, before, signal));
          let previous = before;
          for (const item of data.items) {
            if ((previous && compareId(item.Id, previous) >= 0) || seen.has(item.Id)) throw new HutaoDesktopError("invalid");
            previous = item.Id; seen.add(item.Id);
            if (seen.size > 250_000) throw new HutaoDesktopError("invalid");
            // The native archive supports its existing four pools; beginner records stay on the cloud.
            if (item.GachaType === 100 && item.QueryType === 100) continue;
            if (!supported(item)) throw new HutaoDesktopError("invalid");
            records.push(item);
          }
          if (!data.nextBeforeId) break;
          if (!previous || compareId(data.nextBeforeId, previous) > 0 || (before && compareId(data.nextBeforeId, before) >= 0)) throw new HutaoDesktopError("invalid");
          before = data.nextBeforeId;
        }
        if (!records.length) throw new HutaoDesktopError("no-records");
        const resolve = await resolveItem();
        const list = records.map(row => ({ gacha_type: String(row.GachaType), uigf_gacha_type: String(row.QueryType),
          id: row.Id, item_id: String(row.ItemId), count: "1", time: new Date(Date.parse(row.Time) + 8 * 3_600_000)
            .toISOString().slice(0, 19).replace("T", " ") }));
        const snapshot = selectGenshinUigf({ info: { version: "v4.2" }, hk4e: [{ uid, timezone: 8, lang: "zh-cn", list }] },
          { uid, resolveItem: resolve });
        signal?.throwIfAborted(); await verify();
        const result = await history.merge({ qq: owner, uid }, snapshot, verifySession);
        return { uid, added: result.pools.reduce((sum, pool) => sum + pool.added, 0),
          total: result.pools.reduce((sum, pool) => sum + pool.total, 0) };
      }, signal);
    },
    upload(target: HutaoDesktopSyncTarget) {
      const { owner, profileId, uid, identity, verify, signal } = target;
      return sessions.run(owner, profileId, identity, verify, async request => {
        const previous = await history.read(owner, uid);
        if (Object.values(previous).every(rows => Array.isArray(rows) && rows.length === 0)) throw new HutaoDesktopError("no-records");
        const document = exportGenshinUigf(previous, { uid, version: "v4", exportedAt: now(),
          app: { name: "Lotus-Yunzai", version: "native" }, resolveItem: await resolveItem() });
        if (!("hk4e" in document)) throw new HutaoDesktopError("invalid");
        const rows: HutaoDesktopRecord[] = document.hk4e[0].list.map(row => ({ GachaType: Number(row.gacha_type),
          QueryType: Number(row.uigf_gacha_type), ItemId: Number(row.item_id), Id: row.id,
          Time: `${row.time.replace(" ", "T")}+08:00` }));
        if (rows.length > 250_000) throw new HutaoDesktopError("invalid");
        // Validate the complete local document before transmitting the first batch.
        if (rows.some(row => !supported(row) || !Number.isSafeInteger(row.ItemId) || row.ItemId < 1 ||
            !/^[1-9]\d{0,19}$/u.test(row.Id))) throw new HutaoDesktopError("invalid");
        const canUpload = await request(token => client.uploadStatus(token, signal));
        if (canUpload === false) throw new HutaoDesktopError("entitlement");
        let saved = 0, sent = 0;
        for (let offset = 0; offset < rows.length; offset += 5000) {
          signal?.throwIfAborted(); await verify();
          const batch = rows.slice(offset, offset + 5000);
          try { saved += await request(token => client.upload(token, uid, batch, signal)); }
          catch { throw new HutaoDesktopPartialUploadError(uid, saved, sent, rows.length); }
          sent += batch.length;
        }
        return { uid, saved, sent };
      }, signal);
    },
  };
}
