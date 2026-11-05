// Fixtures for tests of this package and its dependents; not used at runtime.
import { webCodecs, type Codecs } from "./compression.js";

const encoder = new TextEncoder();

export interface TarItem {
  path: string;
  content?: string;
  /** Tar type flag; defaults to a regular file. */
  type?: string;
  /** Write the path through a pax extended header instead of the ustar name field. */
  pax?: boolean;
}

/** Builds a ustar archive in memory. */
export function makeTar(items: readonly TarItem[]): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const item of items) {
    const data = encoder.encode(item.content ?? "");
    if (item.pax) {
      const record = paxRecord("path", item.path);
      blocks.push(header("PaxHeader", record.length, "x"), pad(record));
      blocks.push(header("placeholder", data.length, item.type ?? "0"), pad(data));
    } else {
      blocks.push(header(item.path, data.length, item.type ?? "0"), pad(data));
    }
  }
  blocks.push(new Uint8Array(1024));
  return concat(blocks);
}

export async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function makeArchive(lists: Record<string, string>, root = "domain-list-community-20260101000000"): Promise<Uint8Array> {
  return gzip(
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

function header(name: string, size: number, type: string): Uint8Array {
  const block = new Uint8Array(512);
  write(block, 0, name.slice(0, 100));
  write(block, 100, "0000644\0");
  write(block, 108, "0000000\0");
  write(block, 116, "0000000\0");
  write(block, 124, `${size.toString(8).padStart(11, "0")}\0`);
  write(block, 136, "00000000000\0");
  write(block, 148, "        ");
  write(block, 156, type);
  write(block, 257, "ustar\0");
  write(block, 263, "00");
  let sum = 0;
  for (const byte of block) sum += byte;
  write(block, 148, `${sum.toString(8).padStart(6, "0")}\0 `);
  return block;
}

function paxRecord(key: string, value: string): Uint8Array {
  const body = ` ${key}=${value}\n`;
  let length = body.length + 1;
  while (`${length}${body}`.length !== length) length = `${length}${body}`.length;
  return encoder.encode(`${length}${body}`);
}

function pad(data: Uint8Array): Uint8Array {
  const padded = new Uint8Array(Math.ceil(data.length / 512) * 512);
  padded.set(data);
  return padded;
}

function write(block: Uint8Array, offset: number, text: string): void {
  block.set(encoder.encode(text), offset);
}

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
