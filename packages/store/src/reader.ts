import { indexFile, MANIFEST_FILE, packFile, versionKey } from "./layout.js";
import type { ArtifactLocation, ListDetail, Manifest, PackIndex, PackName } from "./model.js";
import { getJson, type ObjectStore } from "./object-store.js";
import { locate } from "./pack.js";

/**
 * Reads one published version. A version never changes after publication, so the
 * manifest and pack indexes are loaded once and kept for the reader's lifetime.
 */
export class VersionReader {
  readonly tag: string;
  readonly #store: ObjectStore;
  #manifest: Promise<Manifest> | null = null;
  readonly #indexes = new Map<PackName, Promise<PackIndex>>();

  constructor(store: ObjectStore, tag: string) {
    this.#store = store;
    this.tag = tag;
  }

  manifest(): Promise<Manifest> {
    this.#manifest ??= this.#loadJson<Manifest>(MANIFEST_FILE).catch((error: unknown) => {
      this.#manifest = null;
      throw error;
    });
    return this.#manifest;
  }

  async locate(pack: PackName, key: string): Promise<ArtifactLocation | null> {
    return locate(await this.#index(pack), key);
  }

  /** Reads an artifact's bytes. Resolves to null when the version's pack is gone. */
  async read(pack: PackName, location: ArtifactLocation): Promise<Uint8Array | null> {
    if (location.length === 0) return new Uint8Array();
    const object = await this.#store.get(versionKey(this.tag, packFile(pack)), {
      offset: location.offset,
      length: location.length
    });
    if (!object) return null;
    if (object.body.length !== location.length) throw new Error(`short read from ${this.tag}/${pack}`);
    return object.body;
  }

  async detail(name: string): Promise<ListDetail | null> {
    const location = await this.locate("lists", name);
    if (!location) return null;
    const body = await this.read("lists", location);
    return body ? (JSON.parse(new TextDecoder().decode(body)) as ListDetail) : null;
  }

  #index(pack: PackName): Promise<PackIndex> {
    let index = this.#indexes.get(pack);
    if (!index) {
      index = this.#loadJson<PackIndex>(indexFile(pack)).catch((error: unknown) => {
        this.#indexes.delete(pack);
        throw error;
      });
      this.#indexes.set(pack, index);
    }
    return index;
  }

  async #loadJson<T>(file: string): Promise<T> {
    const object = await getJson<T>(this.#store, versionKey(this.tag, file));
    if (!object) throw new VersionMissingError(this.tag, file);
    return object.value;
  }
}

export class VersionMissingError extends Error {
  constructor(tag: string, file: string) {
    super(`version ${tag} is missing ${file}`);
    this.name = "VersionMissingError";
  }
}
