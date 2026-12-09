import { expect, test } from 'bun:test';
import { achievementSessionCommands as cmds, AchievementWireError, decodeAchievementMessage } from './achievement-session-codec.ts';

function v(n: bigint | number): Buffer {
  let value = BigInt(n); const out: number[] = [];
  while (value > 127n) { out.push(Number(value & 127n) | 128); value >>= 7n; }
  out.push(Number(value)); return Buffer.from(out);
}
const scalar = (field: number, value: number | bigint) => Buffer.concat([v(field * 8), v(value)]);
const blob = (field: number, data: Buffer) => Buffer.concat([v(field * 8 + 2), v(data.length), data]);
const row = (id: number, status: number, progress = 0) => Buffer.concat([
  scalar(9, id), scalar(7, status), scalar(6, progress), scalar(8, 10), scalar(4, 1796800000),
]);

test('full and incremental preserve actual state, progress, timestamp and unknown status', () => {
  const full = decodeAchievementMessage(cmds.full, Buffer.concat([blob(9, row(81001, 1, 4)), blob(9, row(81002, 3, 10)),
    blob(14, Buffer.concat([v(1), v(300)])), scalar(14, 4)]));
  expect(full.entries.map(x => [x.id, x.status, x.currentProgress, x.totalProgress])).toEqual([[81001, 1, 4, 10], [81002, 3, 10, 10]]);
  expect(full.entries[0]!.finishTimestamp).toBe(1796800000);
  expect(full.secondaryUintList).toEqual([1, 300, 4]);
  expect(full.transportVerified).toBe(false);
  const delta = decodeAchievementMessage(cmds.incremental, blob(13, row(81001, 99, 8)));
  expect(delta.kind).toBe('incremental'); expect(delta.entries[0]!.status).toBe(99);
});

test('unknown fields retain original bytes and input buffer reuse cannot mutate them', () => {
  const unknown = Buffer.concat([v(20 * 8 + 3), scalar(2, 999), v(20 * 8 + 4)]);
  const nested = blob(9, Buffer.concat([scalar(9, 1), blob(19, Buffer.from('future'))]));
  const input = Buffer.concat([nested, unknown]);
  const result = decodeAchievementMessage(cmds.full, input); input.fill(0);
  expect(result.unknownFields[0]!.bytes).toEqual(unknown);
  expect(result.entries[0]!.unknownFields[0]!.bytes).toEqual(blob(19, Buffer.from('future')));
});

test('presence differs from explicit zero; duplicate scalar follows protobuf last value', () => {
  const result = decodeAchievementMessage(cmds.full, blob(9, Buffer.concat([scalar(9, 2), scalar(7, 1), scalar(7, 0)])));
  expect(result.entries[0]!.status).toBe(0); expect(result.entries[0]!.presentFields).toEqual([7, 9]);
  expect(result.entries[0]!.currentProgress).toBe(0);
});

test('a valid prefix is syntax only and an invalid tail never yields a partial result', () => {
  const first = blob(9, row(1, 2));
  expect(decodeAchievementMessage(cmds.full, first).transportVerified).toBe(false);
  expect(() => decodeAchievementMessage(cmds.full, Buffer.concat([first, Buffer.from([0x4a, 0x80])]))).toThrow(AchievementWireError);
  expect(decodeAchievementMessage(cmds.full, Buffer.alloc(0)).entries).toEqual([]);
});

test('rejects scalar overflow, bad wire types, malformed groups and truncation', () => {
  const bad = [blob(9, scalar(9, 0x100000000n)), blob(9, blob(7, Buffer.alloc(0))), scalar(9, 1),
    Buffer.from([0]), Buffer.from([0x4a, 0xff]), Buffer.from([0x0b, 0x14]), Buffer.from([0x0c]),
    Buffer.concat([blob(9, row(1, 1)), Buffer.from([0x79, 1, 2])]),
    Buffer.concat([Buffer.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80]), Buffer.from([2])])];
  for (const payload of bad) expect(() => decodeAchievementMessage(cmds.full, payload)).toThrow(AchievementWireError);
  const nested = blob(9, row(1, 1));
  for (let length = 1; length < nested.length; length++) {
    expect(() => decodeAchievementMessage(cmds.full, nested.subarray(0, length))).toThrow(AchievementWireError);
  }
});

test('bounded command, payload and collection counts', () => {
  expect(() => decodeAchievementMessage(946, Buffer.alloc(0))).toThrow(AchievementWireError);
  expect(() => decodeAchievementMessage(cmds.full, Buffer.alloc(4 * 1024 * 1024 + 1))).toThrow(AchievementWireError);
  expect(() => decodeAchievementMessage(cmds.full, Buffer.concat(Array.from({ length: 20_001 }, () => blob(9, scalar(9, 1)))))).toThrow(AchievementWireError);
});
