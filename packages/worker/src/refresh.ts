import {
  buildVersion,
  collectGarbage,
  hasVersion,
  readLatest,
  switchLatest,
  touchLatest,
  VersionReader,
  writeVersion,
  type Codecs,
  type ObjectStore
} from "@surge-geosite/store";

import type { WorkerConfig } from "./config.js";
import { downloadArchive, latestReleaseTag, type FetchLike } from "./upstream.js";

/** Objects younger than this may belong to a build still writing, so collection leaves them alone. */
const GARBAGE_MIN_AGE_MS = 30 * 60_000;

export type RefreshOutcome =
  | { action: "unchanged"; tag: string }
  | { action: "published"; tag: string; previous: string | null; built: boolean; deleted: number }
  | { action: "superseded"; tag: string };

export interface RefreshDeps {
  store: ObjectStore;
  config: WorkerConfig;
  fetch: FetchLike;
  codecs: () => Promise<Codecs>;
  now: () => Date;
}

/**
 * Follows the upstream release: when its tag differs from the current version, builds
 * the release (unless a concurrent run already wrote it), switches to it, and deletes
 * versions that are neither current nor previous.
 */
export async function refresh(deps: RefreshDeps): Promise<RefreshOutcome> {
  const read = await readLatest(deps.store);
  const tag = await latestReleaseTag(deps.config, deps.fetch);

  if (read.state?.current?.tag === tag && (await hasVersion(deps.store, tag))) {
    await touchLatest(deps.store, read, deps.now());
    return { action: "unchanged", tag };
  }

  let built = false;
  if (!(await hasVersion(deps.store, tag))) {
    const archive = await downloadArchive(deps.config, tag, deps.fetch);
    const version = await buildVersion({ tag, archive, codecs: await deps.codecs(), now: deps.now });
    await writeVersion(deps.store, tag, version);
    built = true;
  }

  const { builtAt } = await new VersionReader(deps.store, tag).manifest();
  const state = await switchLatest(deps.store, read, { tag, builtAt }, deps.now());
  if (!state) return { action: "superseded", tag };

  const keep = [state.current?.tag, state.previous?.tag].filter((item): item is string => Boolean(item));
  const deleted = await collectGarbage(deps.store, { keep, minAgeMs: GARBAGE_MIN_AGE_MS, now: deps.now() });
  return { action: "published", tag, previous: state.previous?.tag ?? null, built, deleted: deleted.length };
}
