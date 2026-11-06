import { describe, expect, test } from "vitest";

import { buildVersion } from "../src/build.js";
import { MANIFEST_FILE, SOURCE_FILE, versionKey } from "../src/layout.js";
import { MemoryObjectStore } from "../src/memory.js";
import { PREVIEW_LINES } from "../src/model.js";
import { contentHash, PackWriter } from "../src/pack.js";
import { hasVersion, writeVersion } from "../src/publish.js";
import { VersionMissingError, VersionReader } from "../src/reader.js";
import { makeArchive, testCodecs } from "../src/testing.js";

const TAG = "20260101000000";
const decoder = new TextDecoder();
const lists = {
  google: "# List of all domains being operated by Google Inc.\ninclude:youtube\ngoogle.com\ngoogle.cn @cn\nfull:www.google.cn @cn\n",
  youtube: "youtube.com\nregexp:^yt[0-9]+\\.example\\.com$\n",
  empty: "# reserved\n"
};

async function build() {
  return buildVersion({ tag: TAG, archive: await makeArchive(lists), codecs: testCodecs, now: () => new Date("2026-01-02T03:04:05Z") });
}

describe("PackWriter", () => {
  test("records offsets, lengths and content hashes", async () => {
    const pack = new PackWriter();
    await pack.add("a", new TextEncoder().encode("first"));
    await pack.add("empty", new Uint8Array());
    await pack.add("b", new TextEncoder().encode("second"));
    expect(pack.size).toBe(11);
    expect(pack.index().entries).toEqual({
      a: [0, 5, await contentHash(new TextEncoder().encode("first"))],
      empty: [5, 0, await contentHash(new Uint8Array())],
      b: [5, 6, await contentHash(new TextEncoder().encode("second"))]
    });
    await expect(pack.add("a", new Uint8Array())).rejects.toThrow(/duplicate/);
  });

  test("records a byte-bounded preview without changing the full artifact", async () => {
    const encoder = new TextEncoder();
    const lines = Array.from({ length: 250 }, (_, index) => `DOMAIN-KEYWORD,例${index}\n`);
    const data = encoder.encode(lines.join(""));
    const prefix = encoder.encode(lines.slice(0, PREVIEW_LINES).join(""));
    const pack = new PackWriter();
    await pack.add("before", encoder.encode("offset"));
    const location = await pack.add("rules", data, lines.length);
    expect(location).toEqual({
      offset: 6, length: data.length, hash: await contentHash(data),
      preview: [prefix.length, await contentHash(prefix), 250]
    });
    expect(pack.parts[1]).toBe(data);
    expect(pack.index().entries.rules?.[3]).toEqual(location.preview);
    expect(decoder.decode(data.subarray(0, location.preview![0]))).toBe(lines.slice(0, 200).join(""));
  });

  test("reuses the full hash for short and empty previews", async () => {
    const pack = new PackWriter();
    for (const [key, text, rules] of [["empty", "", 0], ["short", "DOMAIN-SUFFIX,example.com\n", 1]] as const) {
      const data = new TextEncoder().encode(text);
      const location = await pack.add(key, data, rules);
      expect(location.preview).toEqual([data.length, location.hash, rules]);
    }
  });

  test("hashes are 128-bit hex", async () => {
    expect(await contentHash(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223");
  });
});

describe("buildVersion", () => {
  test("summarizes every list in the manifest", async () => {
    const { manifest } = await build();
    expect(manifest).toMatchObject({
      schema: 2,
      tag: TAG,
      builtAt: "2026-01-02T03:04:05.000Z",
      stats: { lists: 3, entries: 6 }
    });
    expect(manifest.lists.map((list) => list.name)).toEqual(["empty", "google", "youtube"]);
    expect(manifest.lists.find((list) => list.name === "google")).toEqual({
      name: "google",
      tags: ["cn"],
      entries: 4,
      rules: { strict: 3, balanced: 4, full: 4 },
      includes: 1,
      includedBy: 0
    });
  });

  test("writes the source archive first and the manifest last", async () => {
    const { files } = await build();
    expect(files[0]?.name).toBe(SOURCE_FILE);
    expect(files.at(-1)?.name).toBe(MANIFEST_FILE);
    expect(files.map((file) => file.name)).toEqual([
      SOURCE_FILE,
      "surge.pack",
      "surge.idx.json",
      "srs.pack",
      "srs.idx.json",
      "mrs.pack",
      "mrs.idx.json",
      "lists.pack",
      "lists.idx.json",
      MANIFEST_FILE
    ]);
  });

  test("requires a manifest with the current artifact schema before reusing a build", async () => {
    const store = new MemoryObjectStore();
    const version = await build();
    await writeVersion(store, TAG, version);
    await store.put(versionKey(TAG, MANIFEST_FILE), JSON.stringify({ ...version.manifest, schema: 1 }));
    expect(await hasVersion(store, TAG)).toBe(false);
    await writeVersion(store, TAG, version);
    expect(await hasVersion(store, TAG)).toBe(true);
  });

  test("rejects invalid tags", async () => {
    await expect(buildVersion({ tag: "../x", archive: new Uint8Array(), codecs: testCodecs })).rejects.toThrow(/invalid version tag/);
  });
});

describe("VersionReader", () => {
  test("reads artifacts and list details back from a written version", async () => {
    const store = new MemoryObjectStore();
    const version = await build();
    expect(await hasVersion(store, TAG)).toBe(false);
    await writeVersion(store, TAG, version);
    expect(await hasVersion(store, TAG)).toBe(true);

    const reader = new VersionReader(store, TAG);
    expect((await reader.manifest()).stats.lists).toBe(3);

    const location = await reader.locate("surge", "balanced/google@cn");
    expect(location).not.toBeNull();
    const body = await reader.read("surge", location!);
    expect(decoder.decode(body!)).toBe("DOMAIN-SUFFIX,google.cn\n");
    expect(location?.hash).toBe(await contentHash(body!));

    const strict = await reader.locate("surge", "strict/youtube");
    expect(decoder.decode((await reader.read("surge", strict!))!)).toBe("DOMAIN-SUFFIX,youtube.com\n");
    expect(await reader.locate("surge", "balanced/missing")).toBeNull();
    expect(await reader.locate("surge", "balanced/google@ads")).toBeNull();

    const empty = await reader.locate("surge", "balanced/empty");
    expect(empty).toMatchObject({ length: 0 });
    expect(await reader.read("surge", empty!)).toEqual(new Uint8Array());

    expect(await reader.detail("google")).toMatchObject({
      name: "google",
      tag: TAG,
      description: "List of all domains being operated by Google Inc.",
      includes: [{ name: "youtube", must: [], ban: [] }],
      rules: { strict: 3, balanced: 4, full: 4 },
      filters: { cn: { strict: 1, balanced: 1, full: 1 } },
      sources: [
        { name: "google", entries: 2 },
        { name: "youtube", entries: 2 }
      ]
    });
    expect(await reader.detail("youtube")).toMatchObject({
      includedBy: ["google"],
      formats: { srs: { rules: 2, dropped: 0 }, mrs: { rules: 1, dropped: 1 } }
    });

    const srs = await reader.locate("srs", "google@cn");
    const srsBody = (await reader.read("srs", srs!))!;
    expect([...srsBody.subarray(0, 4)]).toEqual([0x53, 0x52, 0x53, 1]);
    // The rest is a zlib stream holding one rule with the two cn domains.
    expect((await inflate(srsBody.subarray(4))).length).toBeGreaterThan(0);
    const mrs = await reader.locate("mrs", "youtube");
    expect(decoder.decode((await reader.read("mrs", mrs!))!.subarray(0, 4))).toBe("ZSTD");
    expect(await reader.detail("missing")).toBeNull();
  });

  test("reports a version that is not there", async () => {
    const reader = new VersionReader(new MemoryObjectStore(), TAG);
    await expect(reader.manifest()).rejects.toBeInstanceOf(VersionMissingError);
    await expect(reader.locate("surge", "balanced/google")).rejects.toBeInstanceOf(VersionMissingError);
  });

  test("retries a failed index load instead of caching the failure", async () => {
    const store = new MemoryObjectStore();
    const reader = new VersionReader(store, TAG);
    await expect(reader.manifest()).rejects.toThrow();
    await writeVersion(store, TAG, await build());
    expect((await reader.manifest()).tag).toBe(TAG);
  });

  test("reads nothing once the pack is gone", async () => {
    const store = new MemoryObjectStore();
    await writeVersion(store, TAG, await build());
    const reader = new VersionReader(store, TAG);
    const location = await reader.locate("surge", "balanced/google");
    await store.delete([versionKey(TAG, "surge.pack")]);
    expect(await reader.read("surge", location!)).toBeNull();
  });
});

async function inflate(zlib: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([zlib as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
