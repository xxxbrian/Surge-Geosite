import type { ArtifactLocation, PackIndex } from "./model.js";

/** Hex of the first 16 bytes of SHA-256. */
export async function contentHash(data: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>));
  let hex = "";
  for (const byte of digest.subarray(0, 16)) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/** Appends payloads into one pack body and records where each one lives. */
export class PackWriter {
  readonly parts: Uint8Array[] = [];
  readonly #entries: PackIndex["entries"] = {};
  #size = 0;

  get size(): number {
    return this.#size;
  }

  async add(key: string, data: Uint8Array): Promise<ArtifactLocation> {
    if (Object.hasOwn(this.#entries, key)) throw new Error(`duplicate pack key: ${key}`);
    const location = { offset: this.#size, length: data.length, hash: await contentHash(data) };
    this.#entries[key] = [location.offset, location.length, location.hash];
    if (data.length > 0) this.parts.push(data);
    this.#size += data.length;
    return location;
  }

  index(): PackIndex {
    return { schema: 1, entries: this.#entries };
  }
}

export function locate(index: PackIndex, key: string): ArtifactLocation | null {
  if (!Object.hasOwn(index.entries, key)) return null;
  const entry = index.entries[key];
  return entry ? { offset: entry[0], length: entry[1], hash: entry[2] } : null;
}
