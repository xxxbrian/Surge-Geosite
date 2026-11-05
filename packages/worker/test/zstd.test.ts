import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { zstdDecompressSync } from "node:zlib";

import { describe, expect, test } from "vitest";

import { ZstdCompressor } from "../src/zstd.js";

const require = createRequire(import.meta.url);
const module = new WebAssembly.Module(readFileSync(require.resolve("@tootallnate/zstd-wasm/zstd.wasm")));

describe("ZstdCompressor", () => {
  test("produces frames that zstd decodes, reusing one instance", async () => {
    const zstd = await ZstdCompressor.create(module);
    const inputs = [
      new Uint8Array(),
      new TextEncoder().encode("MRS\u0001 hello"),
      new TextEncoder().encode("example.com\n".repeat(50_000)),
      // Incompressible input larger than one output chunk.
      Uint8Array.from({ length: 300_000 }, (_, index) => (index * 2654435761) >>> 24)
    ];
    for (let round = 0; round < 3; round += 1) {
      for (const input of inputs) {
        const frame = zstd.compress(input);
        expect([...frame.subarray(0, 4)]).toEqual([0x28, 0xb5, 0x2f, 0xfd]);
        expect(new Uint8Array(zstdDecompressSync(frame))).toEqual(input);
      }
    }
  });

  test("compresses repetitive data", async () => {
    const zstd = await ZstdCompressor.create(module);
    const input = new TextEncoder().encode("+.example.com\n".repeat(10_000));
    expect(zstd.compress(input).length).toBeLessThan(input.length / 50);
  });
});
