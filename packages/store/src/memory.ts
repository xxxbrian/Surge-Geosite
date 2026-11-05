import type { ByteRange, ObjectInfo, ObjectStore, PutOptions } from "./object-store.js";

interface MemoryObject {
  info: ObjectInfo;
  body: Uint8Array;
}

/** An in-memory store with R2 semantics, for tests and local tooling. */
export class MemoryObjectStore implements ObjectStore {
  readonly objects = new Map<string, MemoryObject>();
  #revision = 0;
  readonly #now: () => Date;

  constructor(now: () => Date = () => new Date()) {
    this.#now = now;
  }

  async get(key: string, range?: ByteRange): Promise<{ info: ObjectInfo; body: Uint8Array } | null> {
    const object = this.objects.get(key);
    if (!object) return null;
    const body = range ? object.body.slice(range.offset, range.offset + range.length) : object.body.slice();
    return { info: { ...object.info }, body };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const object = this.objects.get(key);
    return object ? { ...object.info } : null;
  }

  async put(key: string, body: string | readonly Uint8Array[], options: PutOptions = {}): Promise<ObjectInfo | null> {
    const existing = this.objects.get(key);
    const condition = options.onlyIf;
    if (condition && ("absent" in condition ? existing : existing?.info.etag !== condition.etag)) return null;

    const bytes = typeof body === "string" ? new TextEncoder().encode(body) : concat(body);
    this.#revision += 1;
    const info: ObjectInfo = { key, size: bytes.length, etag: `m${this.#revision}`, uploaded: this.#now() };
    this.objects.set(key, { info, body: bytes });
    return { ...info };
  }

  async delete(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.objects.delete(key);
  }

  async *list(prefix: string): AsyncIterable<ObjectInfo> {
    for (const key of [...this.objects.keys()].sort()) {
      const object = this.objects.get(key);
      if (object && key.startsWith(prefix)) yield { ...object.info };
    }
  }
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
