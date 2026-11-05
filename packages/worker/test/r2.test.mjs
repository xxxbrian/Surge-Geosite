// Run with: pnpm --filter @surge-geosite/worker test:runtime
// Reuse Wrangler's installed Miniflare; all storage and execution stay local.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve("wrangler/package.json"));
const { Miniflare } = wranglerRequire("miniflare");

test("R2 enforces publication preconditions and returns matching binary bytes and metadata", async () => {
  const runtime = new Miniflare({
    telemetry: { enabled: false },
    workers: [{
      config: {
        name: "r2-contract",
        compatibilityDate: "2026-11-05",
        manifest: {
          mainModule: "index.js",
          modules: { "index.js": { type: "esm", contents: 'export default { fetch() { return new Response("local R2 contract"); } };' } }
        },
        env: { GEOSITE_BUCKET: { type: "r2", name: "runtime-test-bucket" } }
      }
    }]
  });

  try {
    const bucket = await runtime.getR2Bucket("GEOSITE_BUCKET");
    const initial = await bucket.put("latest", "v1", { onlyIf: { etagDoesNotMatch: "*" } });
    assert.ok(initial);
    assert.equal(await bucket.put("latest", "other-initializer", { onlyIf: { etagDoesNotMatch: "*" } }), null);
    const advanced = await bucket.put("latest", "v2", { onlyIf: { etagMatches: initial.etag } });
    assert.ok(advanced);
    assert.equal(await bucket.put("latest", "late-v1", { onlyIf: { etagMatches: initial.etag } }), null);
    assert.equal(await (await bucket.get("latest")).text(), "v2");

    const first = await bucket.put("binary", "body-v1", { customMetadata: { identity: "v1" } });
    const before = await bucket.get("binary");
    const second = await bucket.put("binary", "body-v2", {
      customMetadata: { identity: "v2" },
      onlyIf: { etagMatches: first.etag }
    });
    assert.ok(second);
    assert.equal(await before.text(), "body-v1");
    assert.equal(before.customMetadata.identity, "v1");

    // A delayed revalidation of v1 must not restore its bytes after v2 wins.
    assert.equal(await bucket.put("binary", "body-v1", {
      customMetadata: { identity: "v1-revalidated" },
      onlyIf: { etagMatches: first.etag }
    }), null);
    const after = await bucket.get("binary");
    assert.equal(await after.text(), "body-v2");
    assert.equal(after.customMetadata.identity, "v2");
    assert.equal((await bucket.head("binary")).etag, second.etag);

    // Version readers fetch artifacts with ranged gets into packs.
    await bucket.put("versions/v1/surge.pack", "aaaabbbbbbcc");
    const ranged = await bucket.get("versions/v1/surge.pack", { range: { offset: 4, length: 6 } });
    assert.equal(await ranged.text(), "bbbbbb");
    assert.equal(ranged.size, 12);

    // Garbage collection pages through listings and deletes in batches.
    for (let index = 0; index < 5; index += 1) await bucket.put(`versions/v0/file-${index}`, "x");
    const firstPage = await bucket.list({ prefix: "versions/v0/", limit: 2 });
    assert.equal(firstPage.objects.length, 2);
    assert.equal(firstPage.truncated, true);
    const rest = await bucket.list({ prefix: "versions/v0/", limit: 10, cursor: firstPage.cursor });
    assert.equal(rest.objects.length, 3);
    assert.ok(firstPage.objects[0].uploaded instanceof Date);
    await bucket.delete([...firstPage.objects, ...rest.objects].map((object) => object.key));
    assert.equal((await bucket.list({ prefix: "versions/v0/" })).objects.length, 0);
  } finally {
    await runtime.dispose();
  }
});
