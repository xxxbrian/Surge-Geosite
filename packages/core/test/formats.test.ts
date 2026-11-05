import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";

import { encodeMihomoDomainSet } from "../src/formats/mrs.js";
import { encodeSingBoxRuleSet } from "../src/formats/srs.js";
import { parseListsFromText } from "../src/parser.js";
import { resolveOneList } from "../src/resolver.js";
import type { DomainRule, DomainRuleType } from "../src/types.js";

// Expected payloads were produced by the upstream Go writers via
// `scripts/verify-formats` (encode mode): sing-box v1.14.4 srs.Write(..., RuleSetVersion1)
// and mihomo Meta@3f27ef39 provider.ConvertToMrs(text, domain, text), then decompressed.

function resolve(text: string): DomainRule[] {
  return resolveOneList(parseListsFromText({ demo: text }), "DEMO").entries;
}

function rule(type: DomainRuleType, value: string): DomainRule {
  return { type, value, attrs: [], affiliations: [], plain: value, source: { list: "DEMO", line: 1 } };
}

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

const SRS_V1_HEADER = "53525301";

// MRS header with count 0, then the minimal non-matching DomainSet (see emptyDomainSet).
const EMPTY_MRS =
  "4d525301" + "00" + "0000000000000000" + "0000000000000000" +
  "01" + "0000000000000001" + "0000000000000000" + "0000000000000001" + "0000000000000006" + "0000000000000001" + "00";

const manyList = [
  ...Array.from({ length: 150 }, (_, index) => `full:host${index}.many${index % 7}.example.com`),
  ...Array.from({ length: 50 }, (_, index) => `domain:zone${index}.example.org`),
  ...Array.from({ length: 140 }, (_, index) => `keyword:kw${index}`)
].join("\n");

const goReference: Array<{ name: string; text: string; srs: string; mrs: string; dropped: number }> = [
  {
    name: "only keywords and regexps",
    text: "keyword:foo\nregexp:^ab\\.cd$\nregexp:^cdn[0-9]+\\.example\\.com$\nkeyword:bar\n",
    srs: "010003020362617203666f6f0402085e61625c2e636424195e63646e5b302d395d2b5c2e6578616d706c655c2e636f6d24ff00",
    mrs: EMPTY_MRS,
    dropped: 4
  },
  {
    name: "duplicates after resolution",
    text: "example.com\nexample.com\nfull:example.com\nfull:example.com\nkeyword:ex\nkeyword:ex\nregexp:^a\\.example\\.org$\nregexp:^a\\.example\\.org$\n",
    srs: "01000200010000000000002800010000000006aaaaaa0d6d6f632e656c706d6178652e0d03010265780401115e615c2e6578616d706c655c2e6f726724ff00",
    mrs: "4d5253010000000000000000010000000000000000010000000000000001000000000000280000000000000000010000000006aaaaaa000000000000000d6d6f632e656c706d6178652e2b",
    dropped: 2
  },
  {
    name: "deep subdomains",
    text: "domain:a.b.c.d.e.f.g.h.example.com\nfull:x.y.z.w.v.u.example.com\nfull:deep.example.net\n",
    srs: "0100020001014400100000000002aaaa5555555555540001aab5555556aa386d746f65636e2e2e65656c6c70706d6d6161787865652e2e6875702e2e656776652e2e6466772e2e657a2e2e64792e2e63782e622e612e0dff00",
    mrs: "4d525301000000000000000003000000000000000001000000000000000101440010000000000000000000000002aaaa5555555555540001aab5555556aa00000000000000386d746f65636e2e2e65656c6c70706d6d6161787865652e2e6875702e2e656776652e2e6466772e2e657a2e2e64792e2e63782e622e612e2b",
    dropped: 0
  },
  {
    name: "full and domain for the same name",
    text: "domain:same.com\nfull:same.com\nfull:www.same.com\nfull:other.org\ndomain:www.other.org\n",
    srs: "01000200010000000002930000010006ab555555555419676d726f6f632e2e7265656d686174736f2e2e0d7777772e0dff00",
    mrs: "4d5253010000000000000000030000000000000000010000000000000001000000000293000000000000000000010006ab55555555540000000000000019676d726f6f632e2e7265656d686174736f2e2e2b7777772e2b",
    dropped: 0
  },
  {
    name: "dotless names",
    text: "cn\ndomain:goo\nfull:localhost\nexample.cn\n",
    srs: "01000200010000000000042400010000001aad6aaaa8126e6f74636f732e676f0d2e680d6c61636f6cff00",
    mrs: "4d5253010000000000000000030000000000000000010000000000000001000000000004251000000000000000010000001aad6aaaa800000000000000126e6f74636f732e676f2b2e682b6c61636f6c",
    dropped: 0
  }
];

describe("encodeSingBoxRuleSet", () => {
  test.each(goReference)("matches sing-box srs.Write v1: $name", ({ text, srs }) => {
    const parts = encodeSingBoxRuleSet(resolve(text));
    expect(hex(parts.header)).toBe(SRS_V1_HEADER);
    expect(hex(parts.payload)).toBe(srs);
  });

  test("matches srs.Write v1 for a list with multi-word bitmaps and long varints", () => {
    const parts = encodeSingBoxRuleSet(resolve(manyList));
    expect(parts.payload.length).toBe(2499);
    expect(sha256(parts.payload)).toBe("7e5d603a80642152e44fa226b3a9f48a8b017d4f16ef0efd1629a37069a7b9aa");
  });

  test("encodes an empty list as zero rules, since an item-less rule matches everything", () => {
    const parts = encodeSingBoxRuleSet([]);
    expect(hex(parts.header)).toBe(SRS_V1_HEADER);
    expect(hex(parts.payload)).toBe("00");
    expect(hex(encodeSingBoxRuleSet(resolve("# nothing here\n")).payload)).toBe("00");
  });

  test("deduplicates items like sing-geosite common.Uniq", () => {
    const single = encodeSingBoxRuleSet([rule("domain", "example.com"), rule("keyword", "ex")]);
    const repeated = encodeSingBoxRuleSet([
      rule("domain", "example.com"),
      rule("keyword", "ex"),
      rule("domain", "example.com"),
      rule("full", "example.com"),
      rule("keyword", "ex")
    ]);
    expect(hex(repeated.payload)).toBe(hex(single.payload));
  });

  test("is deterministic and independent of domain order", () => {
    const entries = resolve("domain:b.example\nfull:a.example\ndomain:c.example\nfull:www.b.example\n");
    const first = encodeSingBoxRuleSet(entries);
    const second = encodeSingBoxRuleSet([...entries].reverse());
    expect(hex(second.payload)).toBe(hex(first.payload));
    expect(hex(encodeSingBoxRuleSet(entries).payload)).toBe(hex(first.payload));
  });
});

describe("encodeMihomoDomainSet", () => {
  test.each(goReference)("matches mihomo ConvertToMrs: $name", ({ text, mrs, dropped }) => {
    const parts = encodeMihomoDomainSet(resolve(text));
    expect(hex(parts.payload)).toBe(mrs);
    expect(parts.dropped).toBe(dropped);
  });

  test("matches ConvertToMrs for a list with multi-word bitmaps", () => {
    const parts = encodeMihomoDomainSet(resolve(manyList));
    expect(parts.payload.length).toBe(1802);
    expect(sha256(parts.payload)).toBe("5fa5f18eb4c4079194458789c23440a484730a876ec91ee152ca66e2bf457058");
    expect(parts.dropped).toBe(140);
  });

  test("encodes an empty list as a loadable set that matches nothing", () => {
    expect(encodeMihomoDomainSet([])).toEqual({ payload: Uint8Array.from(Buffer.from(EMPTY_MRS, "hex")), dropped: 0 });
  });

  test("counts every inserted rule, duplicates included, like domainStrategy.Count", () => {
    const single = encodeMihomoDomainSet([rule("domain", "example.com")]);
    const repeated = encodeMihomoDomainSet([rule("domain", "example.com"), rule("domain", "example.com")]);
    const countOffset = 5;
    expect(new DataView(single.payload.buffer).getBigInt64(countOffset)).toBe(1n);
    expect(new DataView(repeated.payload.buffer).getBigInt64(countOffset)).toBe(2n);
    expect(hex(repeated.payload.subarray(countOffset + 8))).toBe(hex(single.payload.subarray(countOffset + 8)));
  });

  test("full: and domain: for the same name share keys but are both counted", () => {
    const domainOnly = encodeMihomoDomainSet([rule("domain", "same.com")]);
    const both = encodeMihomoDomainSet([rule("domain", "same.com"), rule("full", "same.com")]);
    expect(new DataView(both.payload.buffer).getBigInt64(5)).toBe(2n);
    expect(hex(both.payload.subarray(13))).toBe(hex(domainOnly.payload.subarray(13)));
  });

  test("drops values that mihomo's domain validator rejects", () => {
    const parts = encodeMihomoDomainSet([
      rule("full", "trailing.example."),
      rule("full", "a..b.example"),
      rule("full", "bad/slash.example"),
      rule("full", "mid+plus.example"),
      rule("domain", "ok.example")
    ]);
    expect(parts.dropped).toBe(4);
    expect(hex(parts.payload)).toBe(hex(encodeMihomoDomainSet([rule("domain", "ok.example")]).payload));
  });

  test("is deterministic and independent of entry order", () => {
    const entries = resolve("domain:b.example\nfull:a.example\ndomain:c.example\nfull:www.b.example\n");
    expect(hex(encodeMihomoDomainSet([...entries].reverse()).payload)).toBe(hex(encodeMihomoDomainSet(entries).payload));
  });
});
