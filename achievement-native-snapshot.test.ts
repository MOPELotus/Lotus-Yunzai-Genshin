import { expect, test } from 'bun:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lockFile } from '../../lib/file-lock.ts';
import { createAchievementProgressStore, parseAchievementExport } from './achievement-progress.ts';
import { AchievementSnapshotError, collectNativeAchievements, readNativeAchievementSnapshot } from './achievement-native-snapshot.ts';

const owner = { qq: '42', profileId: 2, uid: '100000002', region: 'cn_gf01' } as const;
const server = { uid: owner.uid, region: owner.region };
function v(value: number) { let n = value; const out: number[] = []; while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); return Buffer.from(out); }
const scalar = (field: number, value: number) => Buffer.concat([v(field * 8), v(value)]);
const blob = (field: number, value: Buffer) => Buffer.concat([v(field * 8 + 2), v(value.length), value]);
const entry = (id: number, status: number, progress = 0, timestamp = 0) => Buffer.concat([
  scalar(9, id), scalar(7, status), scalar(6, progress), scalar(8, 10), scalar(4, timestamp),
]);
function frame(body: Buffer, command = 4164) {
  const head = Buffer.alloc(10), tail = Buffer.from([0x89, 0xab]);
  head.writeUInt16BE(0x4567); head.writeUInt16BE(command, 2); head.writeUInt32BE(body.length, 6);
  return Buffer.concat([head, body, tail]);
}
function candidate() {
  const collector = collectNativeAchievements(owner);
  collector.acceptFrame(frame(Buffer.concat([blob(9, entry(10, 1, 4)), blob(9, entry(11, 3, 10, 1700000000)), blob(9, entry(12, 99))])));
  collector.acceptFrame(frame(Buffer.concat([blob(13, entry(10, 2, 10, 1700000001)), scalar(20, 123)]), 4301));
  return collector.seal(server);
}
test('complete full and incremental frames produce an owned detached snapshot; unknown statuses stay unknown', () => {
  const handle = candidate(), value = readNativeAchievementSnapshot(handle, owner);
  expect(value.entries.map(row => [row.id, row.status, row.currentProgress])).toEqual([[10, 2, 10], [11, 3, 10], [12, 99, 0]]);
  expect(value.incrementalUnknownFields).toEqual([{ number: 20, wire: 0, bytes: scalar(20, 123).toString('base64') }]);
  (value.entries as unknown[]).length = 0;
  expect(readNativeAchievementSnapshot(handle, owner).entries).toHaveLength(3);
  expect(() => readNativeAchievementSnapshot(handle, { ...owner, profileId: 1 })).toThrow(AchievementSnapshotError);
  expect(() => readNativeAchievementSnapshot({ kind: 'genshin-native-snapshot' }, owner)).toThrow(AchievementSnapshotError);
});
test('frame boundaries, role identity, duplicate ids and ordering cannot yield a snapshot', () => {
  const good = frame(blob(9, entry(1, 2)));
  for (const bad of [good.subarray(0, good.length - 1), Buffer.concat([good, Buffer.from([0])]), frame(Buffer.alloc(0)),
    frame(Buffer.concat([blob(9, entry(1, 1)), blob(9, entry(1, 3))])), frame(blob(13, entry(1, 2)), 4301)]) {
    const collector = collectNativeAchievements(owner);
    expect(() => collector.acceptFrame(bad)).toThrow();
    expect(() => collector.seal(server)).toThrow();
  }
  const collector = collectNativeAchievements(owner); collector.acceptFrame(good);
  expect(() => collector.seal({ ...server, uid: '100000003' })).toThrow(AchievementSnapshotError);
  expect(() => collector.seal(server)).toThrow();
  const cancelled = collectNativeAchievements(owner); cancelled.acceptFrame(good); cancelled.abort();
  expect(() => cancelled.seal(server)).toThrow();
});

async function fixture(run: (dir: string, store: ReturnType<typeof createAchievementProgressStore>, file: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'lotus-native-achievement-'));
  try {
    const path = join(dir, 'progress'); await mkdir(join(path, owner.qq), { recursive: true });
    const file = join(path, owner.qq, owner.uid + '.json');
    await writeFile(file, JSON.stringify({ version: 1, uid: owner.uid, done: { '99': { id: 99, status: 3, date: '2024/01/02', source: 'cocogoat' } } }));
    await run(dir, createAchievementProgressStore(path, [], lockFile), file);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
test('native merge is atomic, retains legacy completion and does not mark unknown status completed', async () => fixture(async (_dir, store) => {
  const result = await store.mergeNative(owner, candidate(), async () => {});
  expect(result).toEqual({ scanned: 3, added: 2 });
  const done = await store.read(owner.qq, owner.uid);
  expect(Object.keys(done).sort()).toEqual(['10', '11', '99']);
  expect(done['99']!.date).toBe('2024/01/02'); expect(done['10']!.source).toBe('native-session');
  expect((await store.readNative(owner.qq, owner.uid))!.entries[2]!.status).toBe(99);
}));
test('legacy import preserves the native archive, including unfinished progress', async () => fixture(async (_dir, store) => {
  const collector = collectNativeAchievements(owner); collector.acceptFrame(frame(blob(9, entry(10, 1, 4))));
  await store.mergeNative(owner, collector.seal(server), async () => {});
  const before = await store.readNative(owner.qq, owner.uid);
  const input = parseAchievementExport({ info: { export_app: 'cocogoat' }, list: [{ id: 101, status: 3 }] }, owner.uid);
  const categories = [{ name: 'fixture', entries: [{ id: '101', name: 'imported', priority: 1 }] }] as never;
  await store.merge(owner, input, categories, async () => {});
  expect(await store.readNative(owner.qq, owner.uid)).toEqual(before);
  expect((await store.read(owner.qq, owner.uid))['101']).toBeDefined();
  expect((await store.read(owner.qq, owner.uid))['10']).toBeUndefined();
}));
test('ownership changes and forged handles preserve exact existing file bytes', async () => fixture(async (_dir, store, file) => {
  const before = await readFile(file, 'utf8'); let checks = 0;
  await expect(store.mergeNative(owner, candidate(), async () => { if (++checks >= 2) throw new Error('profile-changed'); })).rejects.toThrow('profile-changed');
  expect(await readFile(file, 'utf8')).toBe(before);
  await expect(store.mergeNative({ ...owner, region: 'cn_qd01' }, candidate(), async () => {})).rejects.toThrow(AchievementSnapshotError);
  await expect(store.mergeNative(owner, { kind: 'genshin-native-snapshot' }, async () => {})).rejects.toThrow(AchievementSnapshotError);
  expect(await readFile(file, 'utf8')).toBe(before);
}));
test('malformed native data cannot be silently replaced during a read or merge', async () => fixture(async (_dir, store, file) => {
  const previous = JSON.parse(await readFile(file, 'utf8')); previous.native = { version: 999 };
  await writeFile(file, JSON.stringify(previous)); const before = await readFile(file, 'utf8');
  await expect(store.readNative(owner.qq, owner.uid)).rejects.toThrow(AchievementSnapshotError);
  await expect(store.mergeNative(owner, candidate(), async () => {})).rejects.toThrow(AchievementSnapshotError);
  expect(await readFile(file, 'utf8')).toBe(before);
}));
test('first native save migrates legacy completion without changing the legacy source', async () => fixture(async (dir, _store, file) => {
  const legacy = join(dir, 'legacy'); await mkdir(legacy);
  const before = await readFile(file, 'utf8'), source = join(legacy, owner.uid + '.json');
  await writeFile(source, before); await rm(file);
  const store = createAchievementProgressStore(join(dir, 'progress'), [legacy], lockFile);
  await store.mergeNative(owner, candidate(), async () => {});
  expect((await store.read(owner.qq, owner.uid))['99']).toBeDefined();
  expect(await store.readNative(owner.qq, owner.uid)).toBeDefined();
  expect(await readFile(source, 'utf8')).toBe(before);
}));
test('an older completed read cannot overwrite a newer saved native snapshot', async () => fixture(async (_dir, store, file) => {
  const older = candidate(); await Bun.sleep(5);
  const newer = candidate(); await store.mergeNative(owner, newer, async () => {});
  const before = await readFile(file, 'utf8');
  await expect(store.mergeNative(owner, older, async () => {})).rejects.toThrow(AchievementSnapshotError);
  expect(await readFile(file, 'utf8')).toBe(before);
}));
test('a delayed seal cannot make an older full baseline overwrite a newer saved read', async () => fixture(async (_dir, store, file) => {
  const slow = collectNativeAchievements(owner);
  slow.acceptFrame(frame(blob(9, entry(10, 1, 2))));
  await Bun.sleep(5);
  const newer = candidate();
  await store.mergeNative(owner, newer, async () => {});
  const before = await readFile(file, 'utf8');
  const delayed = slow.seal(server);
  expect(readNativeAchievementSnapshot(delayed, owner).observedAt < readNativeAchievementSnapshot(newer, owner).observedAt).toBe(true);
  await expect(store.mergeNative(owner, delayed, async () => {})).rejects.toThrow(AchievementSnapshotError);
  expect(await readFile(file, 'utf8')).toBe(before);
  expect((await store.readNative(owner.qq, owner.uid))!.entries.find(row => row.id === 10)!.currentProgress).toBe(10);
}));
