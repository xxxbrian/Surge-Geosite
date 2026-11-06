import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, test } from "vitest";

import { FsObjectStore } from "../src/fs.js";

const decoder = new TextDecoder();
const encoder = new TextEncoder();
let root: string | null = null;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = null;
});

async function store(): Promise<FsObjectStore> {
  root = await mkdtemp(path.join(os.tmpdir(), "surge-geosite-store-"));
  return new FsObjectStore(root);
}

describe("FsObjectStore", () => {
  test("writes, reads ranges, lists and deletes nested keys", async () => {
    const fs = await store();
    await fs.put("versions/v1/surge.pack", [encoder.encode("hello "), encoder.encode("world")]);
    await fs.put("state/latest.json", "{}\n");

    const range = await fs.get("versions/v1/surge.pack", { offset: 6, length: 5 });
    expect(decoder.decode(range?.body)).toBe("world");
    expect(range?.info.size).toBe(11);

    const keys = [];
    for await (const object of fs.list("versions/")) keys.push(object.key);
    expect(keys).toEqual(["versions/v1/surge.pack"]);

    await fs.delete(["versions/v1/surge.pack", "missing"]);
    expect(await fs.head("versions/v1/surge.pack")).toBeNull();
    expect(await readdir(root!)).toEqual(["state"]);
  });

  test("honors write conditions", async () => {
    const fs = await store();
    const first = await fs.put("state/latest.json", "1", { onlyIf: { absent: true } });
    expect(first).not.toBeNull();
    expect(await fs.put("state/latest.json", "2", { onlyIf: { absent: true } })).toBeNull();
    expect(await fs.put("state/latest.json", "3", { onlyIf: { etag: first!.etag } })).not.toBeNull();
    expect(await fs.put("state/latest.json", "4", { onlyIf: { etag: first!.etag } })).toBeNull();
  });

  test("refuses keys outside the root", async () => {
    const fs = await store();
    await expect(fs.put("../outside", "x")).rejects.toThrow(/escapes/);
  });
});
