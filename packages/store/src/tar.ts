export interface TarEntry {
  path: string;
  data: Uint8Array;
}

export interface TarWriteEntry {
  path: string;
  data?: Uint8Array;
  /** Tar type flag; defaults to a regular file (`0`). */
  type?: string;
  /** Write the path through a pax extended header; implied for paths over 100 bytes. */
  pax?: boolean;
}

const BLOCK = 512;
const decoder = new TextDecoder();
const encoder = new TextEncoder();

/**
 * Reads regular files from an uncompressed tar archive (ustar, with pax and GNU long
 * name extensions). Directories, links and other entry types are skipped.
 */
export function* readTar(archive: Uint8Array): Generator<TarEntry> {
  let offset = 0;
  let longName: string | null = null;
  let paxPath: string | null = null;

  while (offset + BLOCK <= archive.length) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    if (!checksumMatches(header)) throw new Error(`corrupt tar header at offset ${offset}`);

    const size = readOctal(header, 124, 12);
    const type = String.fromCharCode(header[156] ?? 0);
    const dataStart = offset + BLOCK;
    const dataEnd = dataStart + size;
    if (dataEnd > archive.length) throw new Error(`truncated tar entry at offset ${offset}`);
    const data = archive.subarray(dataStart, dataEnd);
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK;

    switch (type) {
      case "L":
        longName = readString(data, 0, data.length);
        continue;
      case "x":
        paxPath = readPaxPath(data) ?? paxPath;
        continue;
      case "g":
        continue;
      case "0":
      case "\0": {
        const path = paxPath ?? longName ?? headerPath(header);
        longName = null;
        paxPath = null;
        yield { path, data };
        continue;
      }
      default:
        longName = null;
        paxPath = null;
    }
  }
}

function headerPath(header: Uint8Array): string {
  const name = readString(header, 0, 100);
  const magic = readString(header, 257, 6);
  const prefix = magic.startsWith("ustar") ? readString(header, 345, 155) : "";
  return prefix ? `${prefix}/${name}` : name;
}

function readPaxPath(data: Uint8Array): string | null {
  // Records look like "<length> <key>=<value>\n".
  const text = decoder.decode(data);
  let path: string | null = null;
  let cursor = 0;
  while (cursor < text.length) {
    const space = text.indexOf(" ", cursor);
    if (space === -1) break;
    const length = Number.parseInt(text.slice(cursor, space), 10);
    if (!Number.isFinite(length) || length <= 0) break;
    const record = text.slice(space + 1, cursor + length - 1);
    const equals = record.indexOf("=");
    if (equals !== -1 && record.slice(0, equals) === "path") path = record.slice(equals + 1);
    cursor += length;
  }
  return path;
}

function readString(bytes: Uint8Array, start: number, length: number): string {
  const slice = bytes.subarray(start, start + length);
  const end = slice.indexOf(0);
  return decoder.decode(end === -1 ? slice : slice.subarray(0, end));
}

function readOctal(bytes: Uint8Array, start: number, length: number): number {
  const text = readString(bytes, start, length).trim();
  return text ? Number.parseInt(text, 8) : 0;
}

function checksumMatches(header: Uint8Array): boolean {
  let sum = 0;
  for (let index = 0; index < BLOCK; index += 1) {
    sum += index >= 148 && index < 156 ? 0x20 : (header[index] ?? 0);
  }
  return sum === readOctal(header, 148, 8);
}

/** Writes a ustar archive in memory. */
export function writeTar(entries: readonly TarWriteEntry[]): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    const data = entry.data ?? new Uint8Array();
    if (entry.pax || encoder.encode(entry.path).length > 100) {
      const record = paxRecord("path", entry.path);
      blocks.push(header("PaxHeader", record.length, "x"), pad(record));
      blocks.push(header("pax-path", data.length, entry.type ?? "0"), pad(data));
    } else {
      blocks.push(header(entry.path, data.length, entry.type ?? "0"), pad(data));
    }
  }
  blocks.push(new Uint8Array(BLOCK * 2));
  const output = new Uint8Array(blocks.reduce((total, block) => total + block.length, 0));
  let offset = 0;
  for (const block of blocks) {
    output.set(block, offset);
    offset += block.length;
  }
  return output;
}

function header(name: string, size: number, type: string): Uint8Array {
  const block = new Uint8Array(BLOCK);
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
  const padded = new Uint8Array(Math.ceil(data.length / BLOCK) * BLOCK);
  padded.set(data);
  return padded;
}

function write(block: Uint8Array, offset: number, text: string): void {
  block.set(encoder.encode(text), offset);
}
