import { describe, expect, test } from "vitest";

import { describeLists, extractDescription } from "../src/metadata.js";
import { parseListsFromText } from "../src/parser.js";
import { resolveAllLists } from "../src/resolver.js";

describe("describeLists", () => {
  const sources = {
    google: "# List of all domains being operated by Google Inc.\ninclude:youtube\ninclude:android @cn\ngoogle.com\ngoogle.cn @cn\n",
    youtube: "# All .youtube domains\nyoutube\nytimg.com &android\n",
    android: "android.com @cn\nandroid.net @-ads\n",
    "category-companies": "include:google @-cn\n"
  };
  const parsed = parseListsFromText(sources);
  const lists = describeLists(resolveAllLists(parsed), parsed, sources);

  test("records direct inclusions with their attribute filters, and the reverse edges", () => {
    expect(lists.get("google")?.includes).toEqual([
      { name: "android", must: ["cn"], ban: [] },
      { name: "youtube", must: [], ban: [] }
    ]);
    expect(lists.get("google")?.includedBy).toEqual(["category-companies"]);
    expect(lists.get("android")?.includedBy).toEqual(["google"]);
    expect(lists.get("category-companies")?.includes).toEqual([{ name: "google", must: [], ban: ["cn"] }]);
  });

  test("counts entries by type, tag and declaring file", () => {
    const google = lists.get("google");
    expect(google).toMatchObject({
      name: "google",
      description: "List of all domains being operated by Google Inc.",
      entries: 5,
      types: { domain: 5, full: 0, keyword: 0, regexp: 0 },
      tags: [{ name: "cn", entries: 2 }]
    });
    expect(google?.sources).toEqual([
      { name: "google", entries: 2 },
      { name: "youtube", entries: 2 },
      { name: "android", entries: 1 }
    ]);
    // `&android` affiliates a youtube entry with android.
    expect(lists.get("android")?.sources).toEqual([
      { name: "android", entries: 2 },
      { name: "youtube", entries: 1 }
    ]);
  });

  test("leaves short section headings out of descriptions", () => {
    expect(lists.get("youtube")?.description).toBeNull();
    expect(lists.get("android")?.description).toBeNull();
  });
});

describe("extractDescription", () => {
  test.each([
    ["# This list is for backward compatibility.\n\ninclude:cn\n", "This list is for backward compatibility."],
    ["\n# First line of a longer\n# description block here.\nexample.com\n", "First line of a longer description block here."],
    ["# Main domain\n\nexample.com\n", "Main domain"],
    ["# Main domain\nexample.com\n", null],
    ["# Not include:apple-intelligence\ninclude:apple-dev\n", null],
    ["example.com # trailing comment\n", null],
    ["", null]
  ])("%j", (text, expected) => {
    expect(extractDescription(text)).toBe(expected);
  });
});
