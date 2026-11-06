import { LATEST_KEY, MemoryObjectStore, PREVIEW_LINES, versionKey, type ListPageData } from "@surge-geosite/store";
import { makeArchive, testCodecs } from "@surge-geosite/store/testing";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { createApp } from "../src/app.js";

const RELEASE_URL = "https://upstream.test/releases/latest";
const ARCHIVE_URL = "https://upstream.test/archive/{tag}.tar.gz";

const releases: Record<string, Record<string, string>> = {
  "20260101000000": {
    google: "# List of all domains being operated by Google Inc.\ngoogle.com\ngoogle.cn @cn\nregexp:^gg[0-9]+\\.example$\n",
    github: "github.com\n"
  },
  "20260102000000": {
    google: "# List of all domains being operated by Google Inc.\ngoogle.com\ngoogle.cn @cn\nregexp:^gg[0-9]+\\.example$\n",
    github: "github.com\ngithubusercontent.com\n"
  }
};

let now: Date;
let latestTag: string;
let upstreamCalls: string[];
let purges: number;
let store: MemoryObjectStore;
let waits: Promise<unknown>[];
const env = { GEOSITE_BUCKET: {}, UPSTREAM_RELEASE_URL: RELEASE_URL, UPSTREAM_ARCHIVE_URL: ARCHIVE_URL } as unknown as Env;
const ctx = { waitUntil: (promise: Promise<unknown>) => waits.push(promise), passThroughOnException() {} } as unknown as ExecutionContext;

async function upstream(input: string, init?: RequestInit): Promise<Response> {
  upstreamCalls.push(`${init?.method ?? "GET"} ${input}`);
  if (input === RELEASE_URL) {
    if (latestTag === "broken") return new Response(null, { status: 500 });
    return new Response(null, { status: 302, headers: { location: `https://upstream.test/releases/tag/${latestTag}` } });
  }
  const tag = /archive\/(.+)\.tar\.gz$/.exec(input)?.[1] ?? "";
  const lists = releases[tag];
  return lists ? new Response(await makeArchive(lists)) : new Response("missing", { status: 404 });
}

function makeApp() {
  return createApp({
    fetch: upstream,
    now: () => now,
    codecs: async () => testCodecs,
    purgeCache: async () => {
      purges += 1;
    },
    store: () => store
  });
}

async function get(app: ReturnType<typeof makeApp>, path: string, init: RequestInit = {}): Promise<Response> {
  return app.fetch(new Request(`https://surge.test${path}`, init), env, ctx);
}

async function scheduled(app: ReturnType<typeof makeApp>): Promise<void> {
  await app.scheduled({} as ScheduledController, env, ctx);
}

beforeEach(() => {
  now = new Date("2026-01-01T00:00:00Z");
  latestTag = "20260101000000";
  upstreamCalls = [];
  purges = 0;
  store = new MemoryObjectStore(() => now);
  waits = [];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

describe("before the first build", () => {
  test("answers 503 without building on the request path", async () => {
    const app = makeApp();
    const first = await get(app, "/geosite/google");
    expect(first.status).toBe(503);
    expect(first.headers.get("retry-after")).toBe("60");
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(upstreamCalls).toEqual([]);
    expect(waits).toEqual([]);

    await scheduled(app);
    const response = await get(makeApp(), "/geosite/google");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("DOMAIN-SUFFIX,google.cn\nDOMAIN-SUFFIX,google.com\n");
  });
});

describe("refresh", () => {
  test("only records the check while the upstream tag is unchanged", async () => {
    const app = makeApp();
    await scheduled(app);
    expect(upstreamCalls).toEqual([`HEAD ${RELEASE_URL}`, "GET https://upstream.test/archive/20260101000000.tar.gz"]);

    upstreamCalls = [];
    now = new Date("2026-01-01T00:01:00Z");
    await scheduled(app);
    expect(upstreamCalls).toEqual([`HEAD ${RELEASE_URL}`]);
    const state = JSON.parse(new TextDecoder().decode((await store.get(LATEST_KEY))!.body));
    expect(state).toMatchObject({ current: { tag: "20260101000000" }, previous: null, checkedAt: "2026-01-01T00:01:00.000Z" });
    expect(purges).toBe(1);
  });

  test("publishes a new release, keeps the previous one and deletes older versions", async () => {
    const app = makeApp();
    await scheduled(app);
    latestTag = "20260102000000";
    now = new Date("2026-01-02T00:00:00Z");
    await scheduled(app);

    const state = JSON.parse(new TextDecoder().decode((await store.get(LATEST_KEY))!.body));
    expect(state).toMatchObject({ current: { tag: "20260102000000" }, previous: { tag: "20260101000000" } });
    expect(purges).toBe(2);

    releases["20260103000000"] = { google: "google.com\n" };
    latestTag = "20260103000000";
    now = new Date("2026-01-03T00:00:00Z");
    await scheduled(app);
    const tags = new Set([...store.objects.keys()].filter((key) => key.startsWith("versions/")).map((key) => key.split("/")[1]));
    expect([...tags].sort()).toEqual(["20260102000000", "20260103000000"]);
  });

  test("rebuilds the current release when its files are gone", async () => {
    const app = makeApp();
    await scheduled(app);
    await store.delete([versionKey("20260101000000", "manifest.json")]);
    upstreamCalls = [];
    await scheduled(app);
    expect(upstreamCalls).toContain("GET https://upstream.test/archive/20260101000000.tar.gz");
    expect((await get(makeApp(), "/geosite/github")).status).toBe(200);
  });

  test("rebuilds old artifact schemas and expires readers of the same upstream tag", async () => {
    const app = makeApp();
    await scheduled(app);
    const manifestKey = versionKey(latestTag, "manifest.json");
    const manifest = JSON.parse(new TextDecoder().decode((await store.get(manifestKey))!.body));
    await store.put(manifestKey, JSON.stringify({ ...manifest, schema: 1 }));
    const indexKey = versionKey(latestTag, "surge.idx.json");
    const index = JSON.parse(new TextDecoder().decode((await store.get(indexKey))!.body));
    for (const entry of Object.values(index.entries) as unknown[][]) entry.length = 3;
    await store.put(indexKey, JSON.stringify(index));

    // Simulate a second isolate that has already cached the old manifest and indexes.
    const other = makeApp();
    const oldManifest = await get(other, "/geosite-meta");
    expect((await get(other, "/geosite-meta/page/balanced/google")).status).toBe(503);
    upstreamCalls = [];
    now = new Date("2026-01-01T00:01:00Z");
    await scheduled(app);
    expect(upstreamCalls).toContain("GET https://upstream.test/archive/20260101000000.tar.gz");
    const nextManifest = await get(other, "/geosite-meta", { headers: { "if-none-match": oldManifest.headers.get("etag")! } });
    expect(nextManifest.status).toBe(200);
    expect(await nextManifest.json()).toMatchObject({ schema: 2 });
    expect((await get(other, "/geosite-meta/page/balanced/google")).status).toBe(200);
  });

  test("fails without touching the published state when upstream is down", async () => {
    const app = makeApp();
    await scheduled(app);
    const before = await store.get(LATEST_KEY);
    latestTag = "broken";
    await expect(scheduled(app)).rejects.toThrow(/release lookup returned 500/);
    expect((await store.get(LATEST_KEY))?.info.etag).toBe(before?.info.etag);
  });
});

describe("serving", () => {
  async function published() {
    const app = makeApp();
    await scheduled(app);
    return makeApp();
  }

  test("serves Surge rule sets by mode and tag", async () => {
    const app = await published();
    const balanced = await get(app, "/geosite/google");
    expect(balanced.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(balanced.headers.get("x-robots-tag")).toBe("noindex");
    expect(balanced.headers.get("x-geosite-version")).toBe("20260101000000");
    expect(balanced.headers.get("x-mode")).toBe("balanced");

    expect(await (await get(app, "/geosite/strict/google")).text()).toBe("DOMAIN-SUFFIX,google.cn\nDOMAIN-SUFFIX,google.com\n");
    expect(await (await get(app, "/geosite/balanced/google@cn")).text()).toBe("DOMAIN-SUFFIX,google.cn\n");
    expect(await (await get(app, "/geosite/GOOGLE%40cn")).text()).toBe("DOMAIN-SUFFIX,google.cn\n");
  });

  test("keeps content ETags across releases and answers conditional requests", async () => {
    const app = makeApp();
    await scheduled(app);
    const etag = (await get(makeApp(), "/geosite/google")).headers.get("etag")!;
    const github = (await get(makeApp(), "/geosite/github")).headers.get("etag")!;
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);

    latestTag = "20260102000000";
    await scheduled(app);
    const next = makeApp();
    const unchanged = await get(next, "/geosite/google", { headers: { "if-none-match": etag } });
    expect(unchanged.status).toBe(304);
    expect(unchanged.headers.get("x-geosite-version")).toBe("20260102000000");
    expect((await get(next, "/geosite/github", { headers: { "if-none-match": `W/${github}` } })).status).toBe(200);
  });

  test("serves sing-box and mihomo rule sets", async () => {
    const app = await published();
    const srs = await get(app, "/geosite-srs/google@cn");
    expect(srs.status).toBe(200);
    expect(srs.headers.get("content-type")).toBe("application/octet-stream");
    expect(srs.headers.get("content-disposition")).toBe('inline; filename="google@cn.srs"');
    expect([...new Uint8Array(await srs.arrayBuffer()).subarray(0, 4)]).toEqual([0x53, 0x52, 0x53, 1]);

    const mrs = await get(app, "/geosite-mrs/github");
    expect(new TextDecoder().decode(new Uint8Array(await mrs.arrayBuffer()).subarray(0, 4))).toBe("ZSTD");
  });

  test("serves the index, the manifest and list details", async () => {
    const app = await published();
    expect(await (await get(app, "/geosite")).json()).toEqual({ github: [], google: ["cn"] });

    const manifest = await get(app, "/geosite-meta");
    expect(manifest.headers.get("x-checked-at")).toBe("2026-01-01T00:00:00.000Z");
    expect(await manifest.json()).toMatchObject({ tag: "20260101000000", stats: { lists: 2 } });

    const detail = await (await get(app, "/geosite-meta/google")).json();
    expect(detail).toMatchObject({
      name: "google",
      description: "List of all domains being operated by Google Inc.",
      formats: { srs: { rules: 3, dropped: 0 }, mrs: { rules: 2, dropped: 1 } }
    });
  });

  test("serves a slim page response using only the first 200 rule bytes", async () => {
    latestTag = "20260104000000";
    releases[latestTag] = {
      ...Object.fromEntries(Array.from({ length: 14 }, (_, index) => [`source${index}`, `source${index}.example\n`])),
      large: [
        ...Array.from({ length: 14 }, (_, index) => `include:source${index}`),
        ...Array.from({ length: 250 }, (_, index) => `entry${index}.example @cn`),
        "regexp:^large[0-9]+\\.example$"
      ].join("\n"),
      empty: "# reserved\n"
    };
    const app = await published();
    const reads = vi.spyOn(store, "get");
    for (const mode of ["strict", "balanced", "full"]) {
      const full = await (await get(app, `/geosite/${mode}/large`)).text();
      const lines = full.trimEnd().split("\n");
      const prefix = `${lines.slice(0, PREVIEW_LINES).join("\n")}\n`;
      reads.mockClear();
      const response = await get(app, `/geosite-meta/page/${mode}/large`);
      expect(response.status).toBe(200);
      const page = await response.json() as ListPageData;
      expect(page.preview).toEqual({ lines: lines.slice(0, PREVIEW_LINES), total: lines.length });
      expect(page.mode).toBe(mode);
      expect(page.detail.sources).toHaveLength(12);
      expect(page.detail.sourcesTotal).toBe(15);
      expect(Object.keys(page.detail).sort()).toEqual(["description", "filters", "mrsDropped", "name", "rules", "sources", "sourcesTotal", "tag", "tags"]);
      expect(page.includes).toHaveLength(14);
      expect(page.includes).toContainEqual({ name: "source0", rules: 1 });
      const ranges = reads.mock.calls.filter(([key]) => key.endsWith("/surge.pack"));
      expect(ranges).toHaveLength(1);
      expect(ranges[0]![1]?.length).toBe(new TextEncoder().encode(prefix).length);
      expect(ranges[0]![1]!.length).toBeLessThan(new TextEncoder().encode(full).length);
      const expanded = await get(app, `/geosite-meta/page/${mode}/large?sources=all`, { headers: { "if-none-match": response.headers.get("etag")! } });
      expect(expanded.status).toBe(200);
      const all = await expanded.json() as ListPageData;
      expect(all.detail.sources).toHaveLength(15);
      expect(all.detail.sourcesTotal).toBe(15);
      expect(all.preview).toEqual(page.preview);
    }
    const filtered = await (await get(app, "/geosite-meta/page/strict/large@cn")).json() as ListPageData;
    expect(filtered.filter).toBe("cn");
    expect(filtered.preview.total).toBe(250);
    expect(filtered.preview.lines).toHaveLength(200);
    reads.mockClear();
    expect((await (await get(app, "/geosite-meta/page/balanced/empty")).json() as ListPageData).preview).toEqual({ lines: [], total: 0 });
    expect(reads.mock.calls.filter(([key]) => key.endsWith("/surge.pack"))).toEqual([]);
  });

  test("normalizes page tags and supports HEAD and conditional responses", async () => {
    const app = await published();
    const response = await get(app, "/geosite-meta/page/balanced/google");
    const page = await response.json() as ListPageData;
    expect(page.detail.mrsDropped).toBe(1);
    expect(page.preview).toEqual({ lines: ["DOMAIN-SUFFIX,google.cn", "DOMAIN-SUFFIX,google.com"], total: 2 });
    expect(response.headers.get("x-geosite-version")).toBe(page.detail.tag);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    const etag = response.headers.get("etag")!;
    expect((await get(app, "/geosite-meta/page/balanced/google", { headers: { "if-none-match": etag } })).status).toBe(304);
    const head = await get(app, "/geosite-meta/page/balanced/google", { method: "HEAD" });
    expect(head.headers.get("etag")).toBe(etag);
    expect(await head.text()).toBe("");
    const filtered = await (await get(app, "/geosite-meta/page/strict/google@cn")).json() as ListPageData;
    expect(filtered).toMatchObject({ mode: "strict", filter: "cn", preview: { lines: ["DOMAIN-SUFFIX,google.cn"], total: 1 } });
    expect(await (await get(app, "/geosite-meta/page/balanced/google@unknown")).json()).toEqual(page);
    expect((await get(app, "/geosite-meta/page/balanced/missing")).status).toBe(404);
  });

  test.each(["surge.pack", "lists.pack", "surge.idx.json"])("keeps the fallback page on one version when %s is missing", async (file) => {
    const app = makeApp();
    await scheduled(app);
    latestTag = "20260102000000";
    await scheduled(app);
    await store.delete([versionKey(latestTag, file)]);
    const response = await get(makeApp(), "/geosite-meta/page/balanced/github");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-geosite-version")).toBe("20260101000000");
    expect(await response.json()).toMatchObject({
      detail: { tag: "20260101000000", rules: { balanced: 1 } },
      preview: { lines: ["DOMAIN-SUFFIX,github.com"], total: 1 }
    });
  });

  test("distinguishes unknown lists, unknown tags and bad paths", async () => {
    const app = await published();
    expect((await get(app, "/geosite/missing")).status).toBe(404);
    const unknownTag = await get(app, "/geosite/google@ads");
    expect(unknownTag.status).toBe(200);
    expect(await unknownTag.text()).toBe("");
    expect((await get(app, "/geosite-srs/google@ads")).status).toBe(404);
    expect((await get(app, "/geosite-meta/missing")).status).toBe(404);
    expect((await get(app, "/geosite/bad%name")).status).toBe(400);
    expect((await get(app, "/geosite/a/b/c")).status).toBe(404);
    expect((await get(app, "/other")).status).toBe(404);
  });

  test("answers HEAD without a body and rejects other methods", async () => {
    const app = await published();
    const head = await get(app, "/geosite/google", { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("etag")).toMatch(/^"/);
    expect(await head.text()).toBe("");
    const post = await get(app, "/geosite/google", { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");
  });

  test("falls back to the previous release when the current pack is gone", async () => {
    const app = makeApp();
    await scheduled(app);
    latestTag = "20260102000000";
    await scheduled(app);
    await store.delete([versionKey("20260102000000", "surge.pack")]);
    expect(await (await get(makeApp(), "/geosite/google")).text()).toBe("DOMAIN-SUFFIX,google.cn\nDOMAIN-SUFFIX,google.com\n");
  });
});
