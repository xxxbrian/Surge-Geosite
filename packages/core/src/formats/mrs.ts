import type { DomainRule } from "../types.js";
import { ByteWriter, reverseCodePoints, sortUniqueKeys, utf8 } from "./bytes.js";
import { Bitmap, buildSuccinctTrie, type SuccinctTrie } from "./succinct.js";

export interface MihomoDomainSetParts {
  /** MRS body; the final file is zstdCompress(payload). */
  payload: Uint8Array;
  /** Entries the mihomo `domain` behavior cannot express (keyword, regexp, invalid domains). */
  dropped: number;
}

// mihomo rules/provider/mrs_reader.go and constant/provider/interface.go
const MRS_MAGIC = [0x4d, 0x52, 0x53, 0x01] as const;
const BEHAVIOR_DOMAIN = 0;
// component/trie/domain_set_bin.go
const DOMAIN_SET_BIN_VERSION = 1;

// component/trie/domain.go
const WILDCARD = "*";
const DOT_WILDCARD = "";
const COMPLEX_WILDCARD = "+";

// Go's unicode.IsSpace: Latin-1 spaces plus the Unicode White_Space property.
const GO_SPACE_CODE_POINTS = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000
]);

function isGoSpace(codePoint: number | undefined): boolean {
  return codePoint !== undefined && (GO_SPACE_CODE_POINTS.has(codePoint) || (codePoint >= 0x2000 && codePoint <= 0x200a));
}

/**
 * Encode a resolved list as a mihomo `domain` behavior rule-set, the way
 * MetaCubeX/meta-rules-converter builds meta-rules-dat geosite/*.mrs.
 */
export function encodeMihomoDomainSet(entries: readonly DomainRule[]): MihomoDomainSetParts {
  const keys: Uint8Array[] = [];
  let count = 0;
  let dropped = 0;

  for (const entry of entries) {
    let rule: string;
    if (entry.type === "domain") {
      rule = `+.${entry.value}`;
    } else if (entry.type === "full") {
      rule = entry.value;
    } else {
      dropped += 1;
      continue;
    }

    // domainStrategy.Insert: rejected rules are skipped and not counted.
    const parts = rule.includes("/") ? null : validAndSplitDomain(rule);
    if (parts === null) {
      dropped += 1;
      continue;
    }
    count += 1;
    if (parts[0] === COMPLEX_WILDCARD) {
      keys.push(domainSetKey(parts.slice(1)));
    }
    keys.push(domainSetKey(parts));
  }

  const writer = new ByteWriter();
  for (const byte of MRS_MAGIC) {
    writer.u8(byte);
  }
  writer.u8(BEHAVIOR_DOMAIN);
  writer.i64(count);
  writer.i64(0); // extra length; no extra bytes
  writeDomainSetBin(writer, keys.length > 0 ? buildSuccinctTrie(sortUniqueKeys(keys)) : emptyDomainSet());

  return { payload: writer.finish(), dropped };
}

/** DomainSetBuilder.insert: a leading dot wildcard becomes "+", then rune-reverse. */
function domainSetKey(parts: string[]): Uint8Array {
  const labels = parts[0] === DOT_WILDCARD ? [COMPLEX_WILDCARD, ...parts.slice(1)] : parts;
  return utf8(reverseCodePoints(labels.join(".")));
}

/** Port of trie.ValidAndSplitDomain; returns null where Go returns an error. */
function validAndSplitDomain(domain: string): string[] | null {
  if (domain === "" || domain.endsWith(".")) {
    return null;
  }
  const codePoints = Array.from(domain);
  if (isGoSpace(codePoints[0]?.codePointAt(0)) || isGoSpace(codePoints[codePoints.length - 1]?.codePointAt(0))) {
    return null;
  }

  const parts = domain.toLowerCase().split(".");
  if (parts.length === 1) {
    if (parts[0] === "") {
      return null;
    }
  } else if (parts.slice(1).some((part) => part === "")) {
    return null;
  }

  for (const [index, part] of parts.entries()) {
    if (part.includes(COMPLEX_WILDCARD) && (part !== COMPLEX_WILDCARD || index !== 0 || parts.length === 1)) {
      return null;
    }
    if (part.includes(WILDCARD) && part !== WILDCARD) {
      return null;
    }
  }
  return parts;
}

/**
 * mihomo cannot serialize an empty DomainSet (buildDomainSet returns nil and
 * ReadDomainSetBin rejects zero-length arrays). Emit the smallest well-formed
 * trie instead: a root with one childless, non-terminal node. It loads, has
 * no keys, and Has() is false for every host.
 */
function emptyDomainSet(): SuccinctTrie {
  const leaves = new Bitmap();
  leaves.set(0, 0);
  const labelBitmap = new Bitmap();
  labelBitmap.set(0, 0);
  labelBitmap.set(1, 1);
  labelBitmap.set(2, 1);
  return { leaves, labelBitmap, labels: Uint8Array.of(0) };
}

/** DomainSet.WriteBin: version byte, then int64-counted big-endian arrays. */
function writeDomainSetBin(writer: ByteWriter, trie: SuccinctTrie): void {
  writer.u8(DOMAIN_SET_BIN_VERSION);
  writer.i64(trie.leaves.wordCount);
  for (const [high, low] of trie.leaves.words()) {
    writer.u64(high, low);
  }
  writer.i64(trie.labelBitmap.wordCount);
  for (const [high, low] of trie.labelBitmap.words()) {
    writer.u64(high, low);
  }
  writer.i64(trie.labels.length);
  writer.bytes(trie.labels);
}
