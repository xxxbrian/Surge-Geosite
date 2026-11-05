import { webCodecs, type Codecs } from "@surge-geosite/store";
import zstdWasm from "@tootallnate/zstd-wasm/zstd.wasm";

import { ZstdCompressor } from "./zstd.js";

/** Codecs for one build: the Compression Streams API plus a single zstd instance. */
export async function createCodecs(): Promise<Codecs> {
  const zstd = await ZstdCompressor.create(zstdWasm);
  return { ...webCodecs, zstd: async (data) => zstd.compress(data) };
}
