import { achievementSessionCommands, decodeAchievementMessage, type NativeAchievementEntry } from './achievement-session-codec.ts';

export interface AchievementSessionIdentity {
  readonly qq: string;
  readonly profileId: number;
  readonly uid: string;
  readonly region: string;
}
type StoredField = { readonly number: number; readonly wire: number; readonly bytes: string };
export type StoredNativeAchievement = Omit<NativeAchievementEntry, 'unknownFields'> & { readonly unknownFields: readonly StoredField[] };
export interface NativeAchievementArchive {
  readonly version: 1;
  readonly source: 'native-session';
  readonly build: 'CNRELWin7.2.0';
  readonly identity: AchievementSessionIdentity;
  readonly observedAt: string;
  readonly entries: readonly StoredNativeAchievement[];
  readonly secondaryUintList: readonly number[];
  readonly unknownFields: readonly StoredField[];
  readonly incrementalUnknownFields: readonly StoredField[];
}
/** Opaque in-process handle; file imports cannot manufacture this capability. */
export interface NativeAchievementSnapshot { readonly kind: 'genshin-native-snapshot' }
const snapshots = new WeakMap<NativeAchievementSnapshot, NativeAchievementArchive>();
export class AchievementSnapshotError extends Error {
  constructor(readonly code: 'identity' | 'frame' | 'sequence' | 'empty' | 'entry' | 'archive' | 'snapshot') {
    super(`achievement-snapshot:${code}`); this.name = 'AchievementSnapshotError';
  }
}
function fail(code: AchievementSnapshotError['code']): never { throw new AchievementSnapshotError(code); }
function uint(value: unknown): value is number { return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff; }
function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function identity(value: unknown): AchievementSessionIdentity {
  const row = object(value);
  if (!row || typeof row.qq !== 'string' || !/^[1-9]\d{0,18}$/u.test(row.qq) ||
    !Number.isInteger(row.profileId) || Number(row.profileId) < 1 || Number(row.profileId) > 255 ||
    typeof row.uid !== 'string' || !/^[1-9]\d{7,9}$/u.test(row.uid) ||
    typeof row.region !== 'string' || !/^cn_(?:gf|qd)01$/u.test(row.region)) return fail('identity');
  return { qq: row.qq, profileId: Number(row.profileId), uid: row.uid, region: row.region };
}
function fields(value: unknown): StoredField[] {
  if (!Array.isArray(value) || value.length > 20_000) return fail('archive');
  return value.map(raw => {
    const row = object(raw);
    if (!row || !uint(row.number) || row.number < 1 || row.number > 0x1fffffff ||
      ![0, 1, 2, 3, 5].includes(Number(row.wire)) || !Number.isInteger(row.wire) ||
      typeof row.bytes !== 'string' || row.bytes.length > 6 * 1024 * 1024 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(row.bytes)) return fail('archive');
    return { number: row.number, wire: Number(row.wire), bytes: row.bytes };
  });
}
export function parseNativeAchievementArchive(value: unknown, uid: string): NativeAchievementArchive | undefined {
  if (value === undefined) return;
  const row = object(value);
  if (!row || row.version !== 1 || row.source !== 'native-session' || row.build !== 'CNRELWin7.2.0' ||
    typeof row.observedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(row.observedAt) ||
    !Number.isFinite(Date.parse(row.observedAt)) || !Array.isArray(row.entries) || row.entries.length < 1 || row.entries.length > 20_000 ||
    !Array.isArray(row.secondaryUintList) || row.secondaryUintList.length > 20_000 || !row.secondaryUintList.every(uint)) return fail('archive');
  const owner = identity(row.identity); if (owner.uid !== uid) return fail('identity');
  const seen = new Set<number>();
  const entries = row.entries.map(raw => {
    const item = object(raw);
    if (!item || !uint(item.id) || !item.id || seen.has(item.id) || !uint(item.status) ||
      !uint(item.currentProgress) || !uint(item.totalProgress) || !uint(item.finishTimestamp) ||
      !Array.isArray(item.presentFields) || item.presentFields.length > 5 ||
      item.presentFields.some(n => ![4, 6, 7, 8, 9].includes(n)) || !item.presentFields.includes(9) ||
      new Set(item.presentFields).size !== item.presentFields.length) return fail('entry');
    seen.add(item.id);
    return { id: item.id, status: item.status, currentProgress: item.currentProgress, totalProgress: item.totalProgress,
      finishTimestamp: item.finishTimestamp, presentFields: [...item.presentFields] as number[], unknownFields: fields(item.unknownFields) };
  });
  return { version: 1, source: 'native-session', build: 'CNRELWin7.2.0', identity: owner, observedAt: row.observedAt,
    entries, secondaryUintList: [...row.secondaryUintList] as number[], unknownFields: fields(row.unknownFields),
    incrementalUnknownFields: fields(row.incrementalUnknownFields ?? []) };
}
export function readNativeAchievementSnapshot(snapshot: NativeAchievementSnapshot, owner: AchievementSessionIdentity): NativeAchievementArchive {
  const saved = snapshots.get(snapshot); if (!saved) return fail('snapshot');
  if (Object.keys(saved.identity).some(key => saved.identity[key as keyof AchievementSessionIdentity] !== owner[key as keyof AchievementSessionIdentity])) return fail('identity');
  return parseNativeAchievementArchive(saved, owner.uid)!;
}

/** Feed decrypted COMPLETE frames from the authenticated transport, not file imports.
 * This validates framing and binds a candidate to the role supplied at seal(). It
 * does not authenticate a server or decrypt traffic; the session must do both.
 */
export function collectNativeAchievements(ownerInput: AchievementSessionIdentity) {
  const owner = identity(ownerInput), entries = new Map<number, StoredNativeAchievement>();
  const encodeFields = (items: NativeAchievementEntry['unknownFields']): StoredField[] => items.map(item => ({ ...item, bytes: item.bytes.toString('base64') }));
  let full = false, ended = false, secondaryUintList: readonly number[] = [], unknownFields: readonly StoredField[] = [];
  let observedAt: string | undefined;
  const incrementalUnknownFields: StoredField[] = [];
  return {
    acceptFrame(frame: Uint8Array): boolean {
      try {
        if (ended) return fail('sequence');
        if (frame.byteLength < 12 || frame.byteLength > 4 * 1024 * 1024 + 65535 + 12) return fail('frame');
        const data = Buffer.from(frame), headerBytes = data.readUInt16BE(4), bodyBytes = data.readUInt32BE(6);
        if (data.readUInt16BE(0) !== 0x4567 || data.length !== 12 + headerBytes + bodyBytes || data.readUInt16BE(data.length - 2) !== 0x89ab) return fail('frame');
        const command = data.readUInt16BE(2);
        if (command !== achievementSessionCommands.full && command !== achievementSessionCommands.incremental) return false;
        const message = decodeAchievementMessage(command, data.subarray(10 + headerBytes, data.length - 2));
        if (message.kind === 'full' ? full || !message.entries.length : !full) return fail('sequence');
        const staged = new Map<number, StoredNativeAchievement>();
        for (const item of message.entries) {
          if (!item.id || !item.presentFields.includes(9) || staged.has(item.id)) return fail('entry');
          staged.set(item.id, { ...item, presentFields: [...item.presentFields], unknownFields: encodeFields(item.unknownFields) });
        }
        for (const [id, item] of staged) entries.set(id, item);
        if (entries.size > 20_000) return fail('entry');
        if (message.kind === 'full') {
          full = true;
          // Order snapshots by receipt of their full baseline, not by when a
          // slower session eventually finishes validation and seals its data.
          observedAt = new Date().toISOString();
          secondaryUintList = [...message.secondaryUintList]; unknownFields = encodeFields(message.unknownFields);
        }
        else {
          incrementalUnknownFields.push(...encodeFields(message.unknownFields));
          if (incrementalUnknownFields.length > 20_000) return fail('entry');
        }
        return true;
      } catch (error) { ended = true; throw error; }
    },
    abort() { ended = true; },
    seal(serverRole: { uid: string; region: string }): NativeAchievementSnapshot {
      if (ended || !full || observedAt === undefined) return fail('sequence');
      ended = true;
      if (serverRole.uid !== owner.uid || serverRole.region !== owner.region) return fail('identity');
      const handle: NativeAchievementSnapshot = Object.freeze({ kind: 'genshin-native-snapshot' });
      const data: NativeAchievementArchive = { version: 1, source: 'native-session', build: 'CNRELWin7.2.0', identity: owner,
        observedAt, entries: [...entries.values()], secondaryUintList, unknownFields, incrementalUnknownFields };
      snapshots.set(handle, parseNativeAchievementArchive(data, owner.uid)!);
      return handle;
    },
  };
}
