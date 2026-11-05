import { describe, expect, test } from "vitest";

import { buildSnapshot, SNAPSHOT_MODES } from "../src/snapshot.js";

describe("buildSnapshot", () => {
  const snapshot = buildSnapshot({
    demo: "example.com\ncn.example.org @cn\nads.example.net @ads @cn\nregexp:^cdn[0-9]+\\.example\\.io$\n",
    empty: "# nothing here yet\n"
  });
  const all = [...snapshot.artifacts()];
  const artifacts = all.flatMap((item) => (item.format === "surge" ? [item] : []));

  test("emits every mode for the whole list and for each tag", () => {
    const demo = artifacts.filter((item) => item.list === "demo");
    expect(demo.map((item) => `${item.mode}/${item.filter ?? "-"}`)).toEqual(
      [null, "ads", "cn"].flatMap((filter) => SNAPSHOT_MODES.map((mode) => `${mode}/${filter ?? "-"}`))
    );
  });

  test("filters entries by tag and counts emitted rules", () => {
    const cn = artifacts.find((item) => item.list === "demo" && item.filter === "cn" && item.mode === "balanced");
    expect(cn).toMatchObject({
      rules: 2,
      text: "DOMAIN-SUFFIX,ads.example.net\nDOMAIN-SUFFIX,cn.example.org\n"
    });
  });

  test("keeps empty lists as empty artifacts", () => {
    expect(artifacts.filter((item) => item.list === "empty").map((item) => [item.rules, item.text])).toEqual(
      SNAPSHOT_MODES.map(() => [0, ""])
    );
    expect(snapshot.lists.get("empty")?.entries).toBe(0);
  });

  test("emits binary rule sets for the whole list and for each tag", () => {
    const binary = all.filter((item) => item.list === "demo" && item.format !== "surge");
    expect(binary.map((item) => `${item.format}/${item.filter ?? "-"}`)).toEqual(
      [null, "ads", "cn"].flatMap((filter) => ["srs", "mrs"].map((format) => `${format}/${filter ?? "-"}`))
    );
    const srs = binary.find((item) => item.format === "srs" && item.filter === null);
    expect(srs).toMatchObject({ rules: 4 });
    expect(srs?.format === "srs" && [...srs.header]).toEqual([0x53, 0x52, 0x53, 1]);
    // mihomo domain sets cannot express the regex entry.
    expect(binary.find((item) => item.format === "mrs" && item.filter === null)).toMatchObject({ rules: 3, dropped: 1 });
  });

  test("describes every list", () => {
    expect([...snapshot.lists.keys()]).toEqual(["demo", "empty"]);
  });
});
