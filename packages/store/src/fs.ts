import { createHash } from "node:crypto";
import { mkdir, open, readdir, readFile, rm, rmdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ByteRange, ObjectInfo, ObjectStore, PutOptions } from "./object-store.js";

/** Stores objects as files under a directory, for local builds and inspection. */
export class FsObjectStore implements ObjectStore {
  readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  async get(key: string, range?: ByteRange): Promise<{ info: ObjectInfo; body: Uint8Array } | null> {
    const info = await this.head(key);
    if (!info) return null;
    if (!range) return { info, body: new Uint8Array(await readFile(this.#path(key))) };

    const handle = await open(this.#path(key), "r");
    try {
      const body = new Uint8Array(Math.max(0, Math.min(range.length, info.size - range.offset)));
      await handle.read(body, 0, body.length, range.offset);
      return { info, body };
    } finally {
      await handle.close();
    }
  }

  async head(key: string): Promise<ObjectInfo | null> {
    try {
      const file = this.#path(key);
      const stats = await stat(file);
      if (!stats.isFile()) return null;
      return { key, size: stats.size, etag: hash(await readFile(file)), uploaded: stats.mtime };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async put(key: string, body: string | readonly Uint8Array[], options: PutOptions = {}): Promise<ObjectInfo | null> {
    const condition = options.onlyIf;
    if (condition) {
      const existing = await this.head(key);
      if ("absent" in condition ? existing : existing?.etag !== condition.etag) return null;
    }
    const file = this.#path(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, typeof body === "string" ? body : body);
    return this.head(key);
  }

  async delete(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      const file = this.#path(key);
      await rm(file, { force: true });
      // Object stores have no directories; drop the ones a deletion leaves empty.
      for (let dir = path.dirname(file); dir !== this.root && dir.startsWith(this.root); dir = path.dirname(dir)) {
        try {
          await rmdir(dir);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "ENOTEMPTY" || code === "EEXIST" || code === "ENOENT") break;
          throw error;
        }
      }
    }
  }

  async *list(prefix: string): AsyncIterable<ObjectInfo> {
    const keys: string[] = [];
    await collect(this.root, "", keys);
    for (const key of keys.sort()) {
      if (!key.startsWith(prefix)) continue;
      const info = await this.head(key);
      if (info) yield info;
    }
  }

  #path(key: string): string {
    const file = path.resolve(this.root, ...key.split("/"));
    if (!file.startsWith(`${this.root}${path.sep}`)) throw new Error(`key escapes the store: ${key}`);
    return file;
  }
}

async function collect(root: string, relative: string, keys: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(path.join(root, relative), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await collect(root, child, keys);
    else if (entry.isFile()) keys.push(child);
  }
}

function hash(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex").slice(0, 32);
}
