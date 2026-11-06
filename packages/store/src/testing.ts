// Fixtures for tests of this package and its dependents; not used at runtime.
import { webCodecs, type Codecs } from "./compression.js";
import { writeTar } from "./tar.js";

const encoder = new TextEncoder();

export interface TarItem {
  path: string;
  content?: string;
  type?: string;
  pax?: boolean;
}

export function makeTar(items: readonly TarItem[]): Uint8Array {
  return writeTar(items.map(({ content, ...item }) => ({ ...item, data: encoder.encode(content ?? "") })));
}

export async function makeArchive(lists: Record<string, string>, root = "domain-list-community-20260101000000"): Promise<Uint8Array> {
  return webCodecs.gzip(
    makeTar([
      { path: "pax_global_header", type: "g", content: "52 comment=0123456789abcdef0123456789abcdef01234567\n" },
      { path: `${root}/`, type: "5" },
      { path: `${root}/README.md`, content: "# readme\n" },
      { path: `${root}/data/`, type: "5" },
      ...Object.entries(lists).map(([name, content]) => ({ path: `${root}/data/${name}`, content }))
    ])
  );
}

/** Test codecs: real gzip/deflate, and a recognizable stand-in for zstd. */
export const testCodecs: Codecs = {
  ...webCodecs,
  zstd: async (data) => concat([encoder.encode("ZSTD"), data])
};

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
