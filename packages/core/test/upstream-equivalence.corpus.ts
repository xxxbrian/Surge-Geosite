import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, test } from "vitest";

import { parseListsFromText } from "../src/parser.js";
import { resolveAllLists } from "../src/resolver.js";

// Inputs must come from the same upstream release: the `data/` directory of the
// source archive and the `dlc.dat_plain.yml` asset published with it.
const DATA_DIR = requiredInputPath("UPSTREAM_CORPUS_DATA_DIR");
const PLAIN_YAML = requiredInputPath("UPSTREAM_CORPUS_PLAIN_YAML");
const VALID_LIST_FILE_NAME = /^[a-z0-9!-]+$/;

describe("upstream equivalence audit", () => {
  test("resolves every list exactly like the upstream release", async () => {
    const sources: Record<string, string> = {};
    for (const entry of await readdir(DATA_DIR, { withFileTypes: true })) {
      if (entry.isFile() && VALID_LIST_FILE_NAME.test(entry.name)) {
        sources[entry.name] = await readFile(path.join(DATA_DIR, entry.name), "utf8");
      }
    }

    const resolved = resolveAllLists(parseListsFromText(sources));
    const official = parsePlainYaml(await readFile(PLAIN_YAML, "utf8"));
    const mismatches: string[] = [];

    for (const [name, expected] of official) {
      const actual = resolved[name.toUpperCase()]?.entries.map((entry) => entry.plain);
      if (!actual) {
        mismatches.push(`${name}: missing`);
      } else if (actual.join("\n") !== expected.join("\n")) {
        mismatches.push(`${name}: expected ${expected.length} entries, received ${actual.length}`);
      }
    }
    for (const name of Object.keys(resolved)) {
      if (!official.has(name.toLowerCase())) mismatches.push(`${name.toLowerCase()}: not in upstream release`);
    }

    console.log(`upstream equivalence: ${official.size} lists, ${mismatches.length} mismatches`);
    expect(mismatches).toEqual([]);
  });
});

function parsePlainYaml(text: string): Map<string, string[]> {
  const lists = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of text.split("\n")) {
    const name = /^ {2}- name: (".*")$/.exec(line);
    if (name?.[1]) {
      current = [];
      lists.set((JSON.parse(name[1]) as string).toLowerCase(), current);
      continue;
    }
    const rule = /^ {6}- (".*")$/.exec(line);
    if (rule?.[1] && current) current.push(JSON.parse(rule[1]) as string);
  }
  return lists;
}

function requiredInputPath(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`test:corpus requires ${name}; see packages/core/README.md`);
  return path.resolve(value);
}
