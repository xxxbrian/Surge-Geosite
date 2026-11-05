import type { DomainRule } from "../types.js";
import { ByteWriter, reverseCodePoints, sortUniqueKeys, utf8 } from "./bytes.js";
import { buildSuccinctTrie } from "./succinct.js";

export interface SingBoxRuleSetParts {
  /** "SRS" magic plus the rule-set version byte; written uncompressed. */
  header: Uint8Array;
  /** Rule-set body; the final file is header ++ zlibDeflate(payload). */
  payload: Uint8Array;
}

// sing-box common/srs/binary.go
const SRS_MAGIC = [0x53, 0x52, 0x53] as const;
const RULE_SET_VERSION_1 = 1;
const RULE_TYPE_DEFAULT = 0;
const RULE_ITEM_DOMAIN = 2;
const RULE_ITEM_DOMAIN_KEYWORD = 3;
const RULE_ITEM_DOMAIN_REGEX = 4;
const RULE_ITEM_FINAL = 0xff;

// sagernet/sing common/domain/matcher.go
const PREFIX_LABEL = "\r";
const ROOT_LABEL = "\n";

interface HeadlessDomainRule {
  domain: string[];
  domainSuffix: string[];
  domainKeyword: string[];
  domainRegex: string[];
}

/**
 * Encode a resolved list as a sing-box rule-set, version 1, the way
 * SagerNet/sing-geosite publishes geosite-*.srs.
 */
export function encodeSingBoxRuleSet(entries: readonly DomainRule[]): SingBoxRuleSetParts {
  const rule = compileHeadlessRule(entries);
  const writer = new ByteWriter();
  const hasItems =
    rule.domain.length > 0 ||
    rule.domainSuffix.length > 0 ||
    rule.domainKeyword.length > 0 ||
    rule.domainRegex.length > 0;

  // A default rule with no items matches everything in sing-box, so an empty
  // list becomes a rule-set with zero rules instead.
  writer.uvarint(hasItems ? 1 : 0);
  if (hasItems) {
    writeDefaultRule(writer, rule);
  }

  return {
    header: Uint8Array.of(...SRS_MAGIC, RULE_SET_VERSION_1),
    payload: writer.finish()
  };
}

/** sing-geosite main.go parse() + common.Uniq + geosite.Compile. */
function compileHeadlessRule(entries: readonly DomainRule[]): HeadlessDomainRule {
  const rule: HeadlessDomainRule = { domain: [], domainSuffix: [], domainKeyword: [], domainRegex: [] };
  const seen = new Set<string>();
  const add = (target: string[], kind: string, value: string): void => {
    const key = `${kind}:${value}`;
    if (!seen.has(key)) {
      seen.add(key);
      target.push(value);
    }
  };

  for (const entry of entries) {
    switch (entry.type) {
      case "domain":
        // Domain_RootDomain: exact match only for dotted names, plus "."-prefixed suffix.
        if (entry.value.includes(".")) {
          add(rule.domain, "domain", entry.value);
        }
        add(rule.domainSuffix, "suffix", `.${entry.value}`);
        break;
      case "full":
        add(rule.domain, "domain", entry.value);
        break;
      case "keyword":
        add(rule.domainKeyword, "keyword", entry.value);
        break;
      case "regexp":
        add(rule.domainRegex, "regex", entry.value);
        break;
    }
  }

  return rule;
}

/** writeDefaultRule for the domain-related items only. */
function writeDefaultRule(writer: ByteWriter, rule: HeadlessDomainRule): void {
  writer.u8(RULE_TYPE_DEFAULT);
  if (rule.domain.length > 0 || rule.domainSuffix.length > 0) {
    for (const value of [...rule.domain, ...rule.domainSuffix]) {
      if (value === "") {
        throw new RangeError("sing-box rule-set: empty domain item is not allowed");
      }
    }
    writer.u8(RULE_ITEM_DOMAIN);
    writeDomainMatcher(writer, rule.domain, rule.domainSuffix, true);
  }
  if (rule.domainKeyword.length > 0) {
    writer.u8(RULE_ITEM_DOMAIN_KEYWORD);
    writeStringSlice(writer, rule.domainKeyword);
  }
  if (rule.domainRegex.length > 0) {
    writer.u8(RULE_ITEM_DOMAIN_REGEX);
    writeStringSlice(writer, rule.domainRegex);
  }
  writer.u8(RULE_ITEM_FINAL);
  writer.u8(0); // invert = false
}

/** domain.NewMatcher(domains, suffixes, generateLegacy).Write(writer). */
function writeDomainMatcher(
  writer: ByteWriter,
  domains: readonly string[],
  domainSuffix: readonly string[],
  generateLegacy: boolean
): void {
  const keys: Uint8Array[] = [];
  const seen = new Set<string>();
  const addKey = (value: string): void => {
    keys.push(utf8(reverseCodePoints(value)));
  };

  for (const suffix of domainSuffix) {
    if (seen.has(suffix)) {
      continue;
    }
    seen.add(suffix);
    if (suffix.startsWith(".")) {
      addKey(PREFIX_LABEL + suffix);
    } else if (generateLegacy) {
      addKey(suffix);
      const dotted = `.${suffix}`;
      if (!seen.has(dotted)) {
        seen.add(dotted);
        addKey(PREFIX_LABEL + dotted);
      }
    } else {
      addKey(ROOT_LABEL + suffix);
    }
  }
  for (const domain of domains) {
    if (seen.has(domain)) {
      continue;
    }
    seen.add(domain);
    addKey(domain);
  }

  // succinctSet.Write: reserved byte, then varbin []uint64, []uint64, []byte.
  const trie = buildSuccinctTrie(sortUniqueKeys(keys));
  writer.u8(0);
  writer.uvarint(trie.leaves.wordCount);
  for (const [high, low] of trie.leaves.words()) {
    writer.u64(high, low);
  }
  writer.uvarint(trie.labelBitmap.wordCount);
  for (const [high, low] of trie.labelBitmap.words()) {
    writer.u64(high, low);
  }
  writer.uvarint(trie.labels.length);
  writer.bytes(trie.labels);
}

/** varbin []string: uvarint count, then uvarint length + bytes per item. */
function writeStringSlice(writer: ByteWriter, values: readonly string[]): void {
  writer.uvarint(values.length);
  for (const value of values) {
    const bytes = utf8(value);
    writer.uvarint(bytes.length);
    writer.bytes(bytes);
  }
}
