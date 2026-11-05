const textEncoder = new TextEncoder();

export function utf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

/** Reverse a string by code point, like Go's rune-wise reversal helpers. */
export function reverseCodePoints(value: string): string {
  return Array.from(value).reverse().join("");
}

/** Byte-wise comparison, matching Go's string ordering. */
export function compareBytes(left: Uint8Array, right: Uint8Array): number {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] as number) - (right[index] as number);
    if (diff !== 0) {
      return diff;
    }
  }
  return left.length - right.length;
}

/** Sort keys byte-wise and drop adjacent duplicates (Go's sort.Strings + slices.Compact). */
export function sortUniqueKeys(keys: Uint8Array[]): Uint8Array[] {
  keys.sort(compareBytes);
  const unique: Uint8Array[] = [];
  for (const key of keys) {
    const previous = unique[unique.length - 1];
    if (previous === undefined || compareBytes(previous, key) !== 0) {
      unique.push(key);
    }
  }
  return unique;
}

/** Growable big-endian byte sink that only relies on Uint8Array/DataView. */
export class ByteWriter {
  private buffer = new Uint8Array(1024);
  private view = new DataView(this.buffer.buffer);
  private length = 0;

  private reserve(extra: number): void {
    const required = this.length + extra;
    if (required <= this.buffer.length) {
      return;
    }
    let capacity = this.buffer.length * 2;
    while (capacity < required) {
      capacity *= 2;
    }
    const next = new Uint8Array(capacity);
    next.set(this.buffer.subarray(0, this.length));
    this.buffer = next;
    this.view = new DataView(next.buffer);
  }

  u8(value: number): void {
    this.reserve(1);
    this.buffer[this.length] = value;
    this.length += 1;
  }

  bytes(value: Uint8Array): void {
    this.reserve(value.length);
    this.buffer.set(value, this.length);
    this.length += value.length;
  }

  /** Unsigned LEB128, as written by Go's binary.PutUvarint. */
  uvarint(value: number): void {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`uvarint out of range: ${value}`);
    }
    let rest = value;
    while (rest >= 0x80) {
      this.u8((rest % 0x80) | 0x80);
      rest = Math.floor(rest / 0x80);
    }
    this.u8(rest);
  }

  /** Big-endian 64-bit integer from a non-negative safe integer. */
  i64(value: number): void {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`int64 out of range: ${value}`);
    }
    this.u64(Math.floor(value / 0x1_0000_0000) >>> 0, value >>> 0);
  }

  /** Big-endian 64-bit word given as its high and low 32-bit halves. */
  u64(high: number, low: number): void {
    this.reserve(8);
    this.view.setUint32(this.length, high >>> 0);
    this.view.setUint32(this.length + 4, low >>> 0);
    this.length += 8;
  }

  finish(): Uint8Array {
    return this.buffer.slice(0, this.length);
  }
}
