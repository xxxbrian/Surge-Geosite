// LOUDS succinct trie shared by sing-box (sagernet/sing common/domain/set.go) and
// mihomo (component/trie/domain_set.go). Both are modified from
// github.com/openacid/succinct and build the same breadth-first layout.

/** A []uint64 bitmap as Go builds it: words only grow when a bit index is touched. */
export class Bitmap {
  // Two 32-bit halves per uint64 word: [low, high, low, high, ...].
  private halves: number[] = [];

  get wordCount(): number {
    return this.halves.length / 2;
  }

  /** Go's setBit(&bm, i, v): grows to cover word i>>6, then ORs v into bit i&63. */
  set(index: number, value: 0 | 1): void {
    const word = Math.floor(index / 64);
    while (word >= this.wordCount) {
      this.halves.push(0, 0);
    }
    if (value === 1) {
      const bit = index % 64;
      const half = word * 2 + (bit >= 32 ? 1 : 0);
      this.halves[half] = ((this.halves[half] as number) | (1 << (bit % 32))) >>> 0;
    }
  }

  /** Iterate words as [high, low] pairs for big-endian serialization. */
  *words(): Generator<[number, number]> {
    for (let index = 0; index < this.halves.length; index += 2) {
      yield [this.halves[index + 1] as number, this.halves[index] as number];
    }
  }
}

export interface SuccinctTrie {
  leaves: Bitmap;
  labelBitmap: Bitmap;
  labels: Uint8Array;
}

/**
 * Build the succinct set from keys that are already byte-sorted and unique.
 * Mirrors newSuccinctSet (sing) / buildDomainSet (mihomo) exactly, including
 * how many bitmap words get allocated.
 */
export function buildSuccinctTrie(keys: readonly Uint8Array[]): SuccinctTrie {
  if (keys.length === 0) {
    throw new RangeError("succinct trie needs at least one key");
  }

  const leaves = new Bitmap();
  const labelBitmap = new Bitmap();
  const labels: number[] = [];
  const queueStart: number[] = [0];
  const queueEnd: number[] = [keys.length];
  const queueColumn: number[] = [0];
  let labelIndex = 0;

  for (let node = 0; node < queueStart.length; node += 1) {
    let start = queueStart[node] as number;
    const end = queueEnd[node] as number;
    const column = queueColumn[node] as number;

    if (column === (keys[start] as Uint8Array).length) {
      start += 1;
      leaves.set(node, 1);
    }

    for (let cursor = start; cursor < end; ) {
      const from = cursor;
      const label = (keys[from] as Uint8Array)[column] as number;
      while (cursor < end && (keys[cursor] as Uint8Array)[column] === label) {
        cursor += 1;
      }
      queueStart.push(from);
      queueEnd.push(cursor);
      queueColumn.push(column + 1);
      labels.push(label);
      labelBitmap.set(labelIndex, 0);
      labelIndex += 1;
    }
    labelBitmap.set(labelIndex, 1);
    labelIndex += 1;
  }

  return { leaves, labelBitmap, labels: Uint8Array.from(labels) };
}
