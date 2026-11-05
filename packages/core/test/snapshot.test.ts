import { describe, expect, test } from "vitest";

import { buildSnapshot, SNAPSHOT_MODES } from "../src/snapshot.js";

describe("buildSnapshot", () => {
  const snapshot = buildSnapshot({
    demo: "example.com\ncn.example.org @cn\nads.example.net @ads @cn\nregexp:^cdn[0-9]+\\.example\\.io$\n",
    empty: "# nothing here yet\n"
  });
  const artifacts = [...snapshot.artifacts()];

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

  test("describes every list", () => {
    expect([...snapshot.lists.keys()]).toEqual(["demo", "empty"]);
  });
});
