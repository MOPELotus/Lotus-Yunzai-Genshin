/** CNRELWin7.2.0 achievement payloads, recovered from the current native client.
 * This decodes protobuf syntax only. The caller must separately authenticate
 * the role and validate the complete transport frame before saving a snapshot.
 */
export const achievementSessionCommands = { full: 4164, incremental: 4301 } as const;
const maxBytes = 4 * 1024 * 1024;
const maxEntries = 20_000;
type WireField = { readonly number: number; readonly wire: number; readonly bytes: Buffer };
export interface NativeAchievementEntry {
  readonly id: number;
  readonly status: number;
  readonly currentProgress: number;
  readonly totalProgress: number;
  readonly finishTimestamp: number;
  readonly presentFields: readonly number[];
  readonly unknownFields: readonly WireField[];
}
export interface DecodedAchievementMessage {
  readonly kind: 'full' | 'incremental';
  readonly entries: readonly NativeAchievementEntry[];
  /** Meaning of this collection is not established; never infer completion. */
  readonly secondaryUintList: readonly number[];
  readonly unknownFields: readonly WireField[];
  readonly transportVerified: false;
}
export class AchievementWireError extends Error {
  constructor(readonly code: 'size' | 'truncated' | 'wire' | 'range' | 'count' | 'command') {
    super(`achievement-wire:${code}`);
    this.name = 'AchievementWireError';
  }
}
function fail(code: AchievementWireError['code']): never { throw new AchievementWireError(code); }
class Reader {
  position = 0;
  constructor(readonly data: Buffer) { if (data.length > maxBytes) fail('size'); }
  varint(): bigint {
    let value = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      if (this.position >= this.data.length) fail('truncated');
      const byte = this.data[this.position++]!;
      if (shift === 63n && byte > 1) fail('range');
      value |= BigInt(byte & 127) << shift;
      if (!(byte & 128)) return value;
    }
    return fail('range');
  }
  uint32() { const value = this.varint(); if (value > 0xffffffffn) fail('range'); return Number(value); }
  tag() {
    const value = this.varint(), number = Number(value >> 3n), wire = Number(value & 7n);
    if (number < 1 || number > 0x1fffffff || ![0, 1, 2, 3, 4, 5].includes(wire)) fail('wire');
    return { number, wire };
  }
  blob() {
    const length = this.varint();
    if (length > BigInt(this.data.length - this.position)) fail('truncated');
    const start = this.position; this.position += Number(length);
    return this.data.subarray(start, this.position);
  }
  skip(number: number, wire: number, depth = 0): void {
    if (wire === 0) { this.varint(); return; }
    if (wire === 2) { this.blob(); return; }
    if (wire === 3) {
      if (depth >= 16) fail('wire');
      while (this.position < this.data.length) {
        const next = this.tag();
        if (next.wire === 4) { if (next.number !== number) fail('wire'); return; }
        this.skip(next.number, next.wire, depth + 1);
      }
      return fail('truncated');
    }
    const length = wire === 1 ? 8 : wire === 5 ? 4 : fail('wire');
    if (length > this.data.length - this.position) fail('truncated');
    this.position += length;
  }
  unknown(start: number, number: number, wire: number): WireField {
    this.skip(number, wire);
    return { number, wire, bytes: Buffer.from(this.data.subarray(start, this.position)) };
  }
}
function entry(bytes: Buffer): NativeAchievementEntry {
  const r = new Reader(bytes), fields = new Map<number, number>(), unknownFields: WireField[] = [];
  while (r.position < bytes.length) {
    const start = r.position, { number, wire } = r.tag();
    if ([4, 6, 7, 8, 9].includes(number)) {
      if (wire !== 0) fail('wire');
      fields.set(number, r.uint32());
    } else {
      if (unknownFields.length >= maxEntries) fail('count');
      unknownFields.push(r.unknown(start, number, wire));
    }
  }
  return { id: fields.get(9) ?? 0, status: fields.get(7) ?? 0,
    currentProgress: fields.get(6) ?? 0, totalProgress: fields.get(8) ?? 0,
    finishTimestamp: fields.get(4) ?? 0, presentFields: [...fields.keys()].sort((a, b) => a - b), unknownFields };
}
export function decodeAchievementMessage(command: number, payload: Uint8Array): DecodedAchievementMessage {
  const kind = command === achievementSessionCommands.full ? 'full'
    : command === achievementSessionCommands.incremental ? 'incremental' : fail('command');
  if (payload.byteLength > maxBytes) fail('size');
  // Own the input so returned fields cannot change when the receive buffer is reused.
  const data = Buffer.from(payload), r = new Reader(data), entries: NativeAchievementEntry[] = [];
  const secondaryUintList: number[] = [], unknownFields: WireField[] = [];
  const collection = kind === 'full' ? 9 : 13;
  function secondary(value: number) { if (secondaryUintList.length >= maxEntries) fail('count'); secondaryUintList.push(value); }
  while (r.position < data.length) {
    const start = r.position, { number, wire } = r.tag();
    if (number === collection) {
      if (wire !== 2) fail('wire');
      if (entries.length >= maxEntries) fail('count');
      entries.push(entry(r.blob()));
    } else if (kind === 'full' && number === 14) {
      if (wire === 0) secondary(r.uint32());
      else if (wire === 2) {
        const packed = new Reader(r.blob());
        while (packed.position < packed.data.length) secondary(packed.uint32());
      } else fail('wire');
    } else {
      if (unknownFields.length >= maxEntries) fail('count');
      unknownFields.push(r.unknown(start, number, wire));
    }
  }
  return { kind, entries, secondaryUintList, unknownFields, transportVerified: false };
}
