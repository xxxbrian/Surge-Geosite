import type { BuiltVersion } from "./build.js";
import { LATEST_KEY, MANIFEST_FILE, tagOfKey, VERSIONS_PREFIX, versionKey } from "./layout.js";
import { MANIFEST_SCHEMA, type LatestState, type Manifest, type VersionRef } from "./model.js";
import { getJson, jsonBody, type ObjectStore } from "./object-store.js";

export interface LatestRead {
  state: LatestState | null;
  /** Etag of the state object, for conditional updates; null when it does not exist. */
  etag: string | null;
}

export async function readLatest(store: ObjectStore): Promise<LatestRead> {
  const object = await getJson<LatestState>(store, LATEST_KEY);
  return object ? { state: object.value, etag: object.etag } : { state: null, etag: null };
}

/** A version is ready when its final manifest uses the current artifact schema. */
export async function hasVersion(store: ObjectStore, tag: string): Promise<boolean> {
  const manifest = await getJson<Manifest>(store, versionKey(tag, MANIFEST_FILE));
  return manifest?.value.schema === MANIFEST_SCHEMA;
}

/** Writes every file of a version. The manifest goes last, so a partial write never looks complete. */
export async function writeVersion(store: ObjectStore, tag: string, version: BuiltVersion): Promise<void> {
  for (const file of version.files) {
    await store.put(versionKey(tag, file.name), file.body, { contentType: file.contentType });
  }
}

/**
 * Makes `next` the current version and keeps the previous current one for fallback.
 * Returns the new state, or null when another writer changed the state since `read`.
 */
export async function switchLatest(
  store: ObjectStore,
  read: LatestRead,
  next: VersionRef,
  checkedAt: Date
): Promise<LatestState | null> {
  const current = read.state?.current ?? null;
  const state: LatestState = {
    schema: 1,
    current: next,
    previous: current && current.tag !== next.tag ? current : (read.state?.previous ?? null),
    checkedAt: checkedAt.toISOString()
  };
  return (await putState(store, read, state)) ? state : null;
}

/** Records an upstream check that found nothing new. Returns null when superseded. */
export async function touchLatest(store: ObjectStore, read: LatestRead, checkedAt: Date): Promise<LatestState | null> {
  const state: LatestState = {
    schema: 1,
    current: read.state?.current ?? null,
    previous: read.state?.previous ?? null,
    checkedAt: checkedAt.toISOString()
  };
  return (await putState(store, read, state)) ? state : null;
}

async function putState(store: ObjectStore, read: LatestRead, state: LatestState): Promise<boolean> {
  const written = await store.put(LATEST_KEY, jsonBody(state), {
    contentType: "application/json; charset=utf-8",
    onlyIf: read.etag === null ? { absent: true } : { etag: read.etag }
  });
  return written !== null;
}

export interface GarbageCollection {
  /** Tags whose objects stay, whatever their age. */
  keep: readonly string[];
  /** Objects younger than this may belong to a build in progress and stay too. */
  minAgeMs: number;
  now: Date;
}

/** Deletes objects of versions other than the kept ones. Returns the deleted keys. */
export async function collectGarbage(store: ObjectStore, options: GarbageCollection): Promise<string[]> {
  const keep = new Set(options.keep);
  const cutoff = options.now.getTime() - options.minAgeMs;
  const doomed: string[] = [];
  for await (const object of store.list(VERSIONS_PREFIX)) {
    const tag = tagOfKey(object.key);
    if (tag !== null && keep.has(tag)) continue;
    if (object.uploaded.getTime() > cutoff) continue;
    doomed.push(object.key);
  }
  if (doomed.length > 0) await store.delete(doomed);
  return doomed;
}
