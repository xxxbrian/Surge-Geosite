import { describe, expect, test } from "vitest";

import { GeositeResolveError } from "../src/errors.js";
import { parseListsFromText } from "../src/parser.js";
import { resolveAllLists } from "../src/resolver.js";

function plains(input: Record<string, string>, list: string): string[] {
  return resolveAllLists(parseListsFromText(input))[list]?.entries.map((item) => item.plain) ?? [];
}

describe("resolveAllLists", () => {
  test("resolves include filters, affiliations and redundancy polish", () => {
    const input = {
      a: [
        "domain:example.com",
        "full:www.example.com",
        "keyword:needle",
        "regexp:(^|\\.)rx-only\\.com$",
        "include:b @cn @-ads",
        "domain:seed.com &c"
      ].join("\n"),
      b: ["domain:service.com @cn", "domain:ads.service.com @cn @ads", "full:api.service.com @cn"].join("\n")
    };

    expect(plains(input, "A")).toEqual([
      "domain:example.com",
      "domain:seed.com",
      "domain:service.com:@cn",
      "keyword:needle",
      "regexp:(^|\\.)rx-only\\.com$"
    ]);
    expect(plains(input, "C")).toEqual(["domain:seed.com"]);
  });

  // Mirrors upstream TestPolishList.
  test("trims subdomains covered by a parent with the same attributes", () => {
    const input = {
      demo: [
        "domain:example.com @cn",
        "domain:sub.example.com",
        "full:www.example.com @cn",
        "full:example.com",
        "full:example.org",
        "domain:ads.example.com @ads",
        "keyword:example"
      ].join("\n")
    };

    expect(plains(input, "DEMO")).toEqual([
      "domain:ads.example.com:@ads",
      "domain:example.com:@cn",
      "full:example.org",
      "keyword:example"
    ]);
  });

  // Mirrors upstream TestResolveSelectiveInclusion.
  test("selective inclusion filters unpolished source entries", () => {
    const input = {
      source: "domain:example.com @cn\nfull:mail.example.com\ndomain:sub.example.com\ndomain:example.org @ads\n",
      banned: "include:source @-cn\n",
      must: "include:source @ads\n",
      full: "include:source\n"
    };

    expect(plains(input, "SOURCE")).toEqual(["domain:example.com:@cn", "domain:example.org:@ads"]);
    expect(plains(input, "FULL")).toEqual(["domain:example.com:@cn", "domain:example.org:@ads"]);
    expect(plains(input, "MUST")).toEqual(["domain:example.org:@ads"]);
    expect(plains(input, "BANNED")).toEqual(["domain:example.org:@ads", "domain:sub.example.com", "full:mail.example.com"]);
  });

  test("keeps children whose attributes differ from the parent", () => {
    const input = { demo: "domain:example.com @cn\nfull:a.example.com @ads\ndomain:b.example.com @ads @cn\n" };

    expect(plains(input, "DEMO")).toEqual([
      "domain:b.example.com:@ads,@cn",
      "domain:example.com:@cn",
      "full:a.example.com:@ads"
    ]);
  });

  test("sorts entries by byte order like upstream", () => {
    expect(plains({ demo: "full:a-b.com\nfull:a.com\nfull:A0.com\n" }, "DEMO")).toEqual([
      "full:a-b.com",
      "full:a.com",
      "full:a0.com"
    ]);
  });

  test("detects circular includes", () => {
    const parsed = parseListsFromText({
      a: "include:b",
      b: "include:a"
    });

    expect(() => resolveAllLists(parsed)).toThrow(GeositeResolveError);
  });
});
