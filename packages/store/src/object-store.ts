export interface ObjectInfo {
  key: string;
  size: number;
  etag: string;
  uploaded: Date;
}

export interface ByteRange {
  offset: number;
  length: number;
}

export type PutCondition = { etag: string } | { absent: true };

export interface PutOptions {
  contentType?: string;
  /** Write only if the object still has this etag, or does not exist yet. */
  onlyIf?: PutCondition;
}

/**
 * The storage the snapshot layout needs: strongly consistent reads, ranged reads,
 * conditional writes, listing and deletion. R2 provides all of it.
 */
export interface ObjectStore {
  get(key: string, range?: ByteRange): Promise<{ info: ObjectInfo; body: Uint8Array } | null>;
  head(key: string): Promise<ObjectInfo | null>;
  /** Resolves to null when `onlyIf` does not hold. */
  put(key: string, body: string | readonly Uint8Array[], options?: PutOptions): Promise<ObjectInfo | null>;
  delete(keys: readonly string[]): Promise<void>;
  list(prefix: string): AsyncIterable<ObjectInfo>;
}

export async function getText(store: ObjectStore, key: string): Promise<{ text: string; etag: string } | null> {
  const object = await store.get(key);
  return object ? { text: new TextDecoder().decode(object.body), etag: object.info.etag } : null;
}

export async function getJson<T>(store: ObjectStore, key: string): Promise<{ value: T; etag: string } | null> {
  const object = await getText(store, key);
  return object ? { value: JSON.parse(object.text) as T, etag: object.etag } : null;
}

export function jsonBody(value: unknown): string {
  return `${JSON.stringify(value)}\n`;
}
