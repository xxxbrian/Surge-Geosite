import type { ByteRange, ObjectInfo, ObjectStore, PutOptions } from "./object-store.js";

// Structural subset of the Workers R2 binding, so this package does not depend on Workers types.
interface R2ObjectLike {
  key: string;
  size: number;
  etag: string;
  uploaded: Date;
}

interface R2ObjectBodyLike extends R2ObjectLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface R2ConditionalLike {
  etagMatches?: string;
  etagDoesNotMatch?: string;
}

export interface R2BucketLike {
  head(key: string): Promise<R2ObjectLike | null>;
  get(key: string, options?: { range?: { offset: number; length: number } }): Promise<R2ObjectBodyLike | null>;
  put(
    key: string,
    value: string | Blob,
    options?: { httpMetadata?: { contentType?: string }; onlyIf?: R2ConditionalLike }
  ): Promise<R2ObjectLike | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    objects: R2ObjectLike[];
    truncated: boolean;
    cursor?: string;
  }>;
}

/** R2 accepts up to 1000 keys per delete call. */
const DELETE_BATCH = 1000;

export class R2ObjectStore implements ObjectStore {
  constructor(private readonly bucket: R2BucketLike) {}

  async get(key: string, range?: ByteRange): Promise<{ info: ObjectInfo; body: Uint8Array } | null> {
    const object = await this.bucket.get(key, range ? { range: { offset: range.offset, length: range.length } } : undefined);
    if (!object) return null;
    return { info: toInfo(object), body: new Uint8Array(await object.arrayBuffer()) };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const object = await this.bucket.head(key);
    return object ? toInfo(object) : null;
  }

  async put(key: string, body: string | readonly Uint8Array[], options: PutOptions = {}): Promise<ObjectInfo | null> {
    const condition = options.onlyIf;
    const written = await this.bucket.put(key, typeof body === "string" ? body : new Blob(body as Uint8Array<ArrayBuffer>[]), {
      ...(options.contentType ? { httpMetadata: { contentType: options.contentType } } : {}),
      ...(condition
        ? { onlyIf: "absent" in condition ? { etagDoesNotMatch: "*" } : { etagMatches: condition.etag } }
        : {})
    });
    return written ? toInfo(written) : null;
  }

  async delete(keys: readonly string[]): Promise<void> {
    for (let index = 0; index < keys.length; index += DELETE_BATCH) {
      await this.bucket.delete(keys.slice(index, index + DELETE_BATCH));
    }
  }

  async *list(prefix: string): AsyncIterable<ObjectInfo> {
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
      for (const object of page.objects) yield toInfo(object);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
}

function toInfo(object: R2ObjectLike): ObjectInfo {
  return { key: object.key, size: object.size, etag: object.etag, uploaded: object.uploaded };
}
