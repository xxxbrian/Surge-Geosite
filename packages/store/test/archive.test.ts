import { describe, expect, test } from "vitest";

import { webCodecs } from "../src/compression.js";
import { readSourceArchive } from "../src/source.js";
import { readTar, writeTar } from "../src/tar.js";
import { makeArchive, makeTar } from "../src/testing.js";

const decoder = new TextDecoder();

describe("readTar", () => {
  test("reads regular files and skips directories and global headers", () => {
    const tar = makeTar([
      { path: "pax_global_header", type: "g", content: "20 comment=abcdef12\n" },
      { path: "root/", type: "5" },
      { path: "root/a.txt", content: "alpha" },
      { path: "root/empty", content: "" },
      { path: "root/b.txt", content: "x".repeat(1300) }
    ]);
    const entries = [...readTar(tar)].map((entry) => [entry.path, entry.data.length]);
    expect(entries).toEqual([
      ["root/a.txt", 5],
      ["root/empty", 0],
      ["root/b.txt", 1300]
    ]);
  });

  test("takes paths from pax extended headers", () => {
    const longPath = `root/${"nested/".repeat(20)}file`;
    const [entry] = [...readTar(makeTar([{ path: longPath, content: "deep", pax: true }]))];
    expect(entry?.path).toBe(longPath);
    expect(decoder.decode(entry?.data)).toBe("deep");
  });

  test("rejects corrupt headers and truncated data", () => {
    const tar = makeTar([{ path: "root/a.txt", content: "alpha" }]);
    const corrupt = tar.slice();
    corrupt[0] = 0x41;
    expect(() => [...readTar(corrupt)]).toThrow(/corrupt tar header/);
    expect(() => [...readTar(tar.slice(0, 514))]).toThrow(/truncated tar entry/);
  });
});

describe("writeTar", () => {
  test("round-trips short and long paths through readTar", () => {
    const long = `root/${"a".repeat(120)}/file`;
    const tar = writeTar([
      { path: "root/", type: "5" },
      { path: "root/short", data: new TextEncoder().encode("short") },
      { path: long, data: new TextEncoder().encode("long") }
    ]);
    expect([...readTar(tar)].map((entry) => [entry.path, decoder.decode(entry.data)])).toEqual([
      ["root/short", "short"],
      [long, "long"]
    ]);
  });
});

describe("readSourceArchive", () => {
  test("extracts the list files under <root>/data", async () => {
    const archive = await makeArchive({ google: "google.com\n", "category-ads-!cn": "ads.example\n" });
    const sources = readSourceArchive(await webCodecs.gunzip(archive));
    expect(sources).toEqual({ google: "google.com\n", "category-ads-!cn": "ads.example\n" });
  });

  test("ignores files outside data and invalid list names", () => {
    const sources = readSourceArchive(
      makeTar([
        { path: "root/data/ok", content: "ok.com\n" },
        { path: "root/data/Bad.Name", content: "bad\n" },
        { path: "root/data/nested/inner", content: "inner\n" },
        { path: "root/other/list", content: "other\n" }
      ])
    );
    expect(Object.keys(sources)).toEqual(["ok"]);
  });

  test("fails on an archive without lists", () => {
    expect(() => readSourceArchive(makeTar([{ path: "root/README.md", content: "hi" }]))).toThrow(/no lists/);
  });
});
