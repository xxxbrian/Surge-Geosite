import { readLatest, VersionReader, type LatestState, type ObjectStore, type VersionRef } from "@surge-geosite/store";

export interface CurrentVersions {
  state: LatestState | null;
  current: VersionReader | null;
  previous: VersionReader | null;
}

const STATE_TTL_MS = 30_000;

/**
 * Remembers the published versions for a short while per isolate. Readers are kept
 * per tag and build timestamp, so a rebuild replaces cached manifests and indexes.
 */
export class Versions {
  readonly #store: ObjectStore;
  readonly #now: () => number;
  readonly #readers = new Map<string, { builtAt: string; reader: VersionReader }>();
  #pending: Promise<CurrentVersions> | null = null;
  #expires = 0;

  constructor(store: ObjectStore, now: () => number = Date.now) {
    this.#store = store;
    this.#now = now;
  }

  get(): Promise<CurrentVersions> {
    if (!this.#pending || this.#now() >= this.#expires) {
      this.#expires = this.#now() + STATE_TTL_MS;
      this.#pending = this.#load().catch((error: unknown) => {
        this.#pending = null;
        throw error;
      });
    }
    return this.#pending;
  }

  /** Forgets the remembered state, e.g. after this isolate published a version. */
  reset(): void {
    this.#pending = null;
  }

  async #load(): Promise<CurrentVersions> {
    const { state } = await readLatest(this.#store);
    const tags = new Set([state?.current?.tag, state?.previous?.tag].filter((tag): tag is string => Boolean(tag)));
    for (const tag of this.#readers.keys()) {
      if (!tags.has(tag)) this.#readers.delete(tag);
    }
    return { state, current: this.#reader(state?.current), previous: this.#reader(state?.previous) };
  }

  #reader(version: VersionRef | null | undefined): VersionReader | null {
    if (!version) return null;
    let cached = this.#readers.get(version.tag);
    if (!cached || cached.builtAt !== version.builtAt) {
      cached = { builtAt: version.builtAt, reader: new VersionReader(this.#store, version.tag) };
      this.#readers.set(version.tag, cached);
    }
    return cached.reader;
  }
}
