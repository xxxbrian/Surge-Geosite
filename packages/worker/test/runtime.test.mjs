// Run with: pnpm --filter @surge-geosite/worker test:runtime
// Bundles the real entrypoint with Wrangler, then runs builds and requests in local workerd
// with R2, the bundled zstd WebAssembly module and the Compression Streams API.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { inflateSync, zstdDecompressSync } from "node:zlib";

const require = createRequire(import.meta.url);
const wranglerPackage = require.resolve("wrangler/package.json");
const { Miniflare, Response: MiniflareResponse } = createRequire(wranglerPackage)("miniflare");
const run = promisify(execFile);
const workerDir = fileURLToPath(new URL("..", import.meta.url));
const { makeArchive } = await import(new URL("../../store/dist/testing.js", import.meta.url).href);

const releases = {
  "20260101000000": {
    google: "# List of all domains being operated by Google Inc.\ngoogle.com\ngoogle.cn @cn\nkeyword:googlevideo\n",
    github: "github.com\n"
  },
  "20260102000000": {
    google: "# List of all domains being operated by Google Inc.\ngoogle.com\ngoogle.cn @cn\nkeyword:googlevideo\n",
    github: "github.com\ngithubusercontent.com\n"
  }
};

test("bundled Worker builds releases and serves every format in workerd", { timeout: 120_000 }, async () => {
  const output = await mkdtemp(path.join(tmpdir(), "geosite-worker-runtime-"));
  let runtime;
  let latestTag = "20260101000000";
  const upstreamRequests = [];

  try {
    await run(process.execPath, [path.join(path.dirname(wranglerPackage), "bin/wrangler.js"), "deploy", "--dry-run", "--outdir", output], {
      cwd: workerDir,
      timeout: 60_000,
      env: { ...process.env, CI: "true", WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false", WRANGLER_SEND_ERROR_REPORTS: "false" }
    });
    const modules = {};
    for (const file of await readdir(output)) {
      if (file.endsWith(".js")) modules[file] = { type: "esm", contents: await readFile(path.join(output, file), "utf8") };
      if (file.endsWith(".wasm")) modules[file] = { type: "wasm", contents: await readFile(path.join(output, file)) };
    }
    assert.ok(Object.keys(modules).some((file) => file.endsWith(".wasm")), "the zstd module is bundled");

    runtime = new Miniflare({
      telemetry: { enabled: false },
      workers: [{
        config: {
          name: "worker-runtime",
          compatibilityDate: "2026-11-05",
          manifest: { mainModule: "index.js", modulesRoot: output, modules },
          env: {
            GEOSITE_BUCKET: { type: "r2", name: "runtime-test-bucket" },
            UPSTREAM_RELEASE_URL: { type: "text", value: "https://upstream.test/releases/latest" },
            UPSTREAM_ARCHIVE_URL: { type: "text", value: "https://upstream.test/archive/{tag}.tar.gz" },
            UPSTREAM_USER_AGENT: { type: "text", value: "runtime-test" }
          }
        },
        dev: {
          // Every outbound request is answered here; nothing reaches the real network.
          outboundService: {
            type: "fetcher",
            async handler(request) {
              const url = new URL(request.url);
              upstreamRequests.push(`${request.method} ${url.pathname}`);
              assert.equal(url.origin, "https://upstream.test");
              assert.equal(request.headers.get("user-agent"), "runtime-test");
              if (url.pathname === "/releases/latest") {
                return new MiniflareResponse(null, { status: 302, headers: { location: `https://upstream.test/releases/tag/${latestTag}` } });
              }
              const tag = /^\/archive\/(.+)\.tar\.gz$/.exec(url.pathname)?.[1];
              assert.ok(tag && releases[tag], `unexpected upstream request: ${request.url}`);
              return new MiniflareResponse(await makeArchive(releases[tag]), { status: 200 });
            }
          }
        }
      }]
    });

    const worker = await runtime.getWorker();
    assert.equal((await worker.scheduled({ cron: "* * * * *" })).outcome, "ok");
    assert.deepEqual(upstreamRequests, ["HEAD /releases/latest", "GET /archive/20260101000000.tar.gz"]);

    const rules = await runtime.dispatchFetch("https://worker.test/geosite/google");
    assert.equal(rules.status, 200);
    assert.equal(await rules.text(), "DOMAIN-SUFFIX,google.cn\nDOMAIN-SUFFIX,google.com\nDOMAIN-KEYWORD,googlevideo\n");
    const etag = rules.headers.get("etag");
    assert.equal((await runtime.dispatchFetch("https://worker.test/geosite/strict/google@cn")).headers.get("x-mode"), "strict");

    const srs = new Uint8Array(await (await runtime.dispatchFetch("https://worker.test/geosite-srs/google")).arrayBuffer());
    assert.deepEqual([...srs.subarray(0, 4)], [0x53, 0x52, 0x53, 1]);
    assert.equal(inflateSync(srs.subarray(4))[0], 1, "one rule in the zlib payload");

    const mrs = new Uint8Array(await (await runtime.dispatchFetch("https://worker.test/geosite-mrs/google")).arrayBuffer());
    assert.equal(zstdDecompressSync(mrs).subarray(0, 4).toString("latin1"), "MRS\u0001");

    const detail = await (await runtime.dispatchFetch("https://worker.test/geosite-meta/google")).json();
    assert.deepEqual(detail.formats, { srs: { rules: 3, dropped: 0 }, mrs: { rules: 2, dropped: 1 } });

    latestTag = "20260102000000";
    assert.equal((await worker.scheduled({ cron: "* * * * *" })).outcome, "ok");
    const bucket = await runtime.getR2Bucket("GEOSITE_BUCKET");
    const state = JSON.parse(await (await bucket.get("state/latest.json")).text());
    assert.equal(state.current.tag, "20260102000000");
    assert.equal(state.previous.tag, "20260101000000");

    // The isolate caches the version pointer briefly; content ETags let clients skip unchanged lists anyway.
    const unchanged = await runtime.dispatchFetch("https://worker.test/geosite/google", { headers: { "if-none-match": etag } });
    assert.equal(unchanged.status, 304);
  } finally {
    await runtime?.dispose();
    await rm(output, { recursive: true, force: true });
  }
});
