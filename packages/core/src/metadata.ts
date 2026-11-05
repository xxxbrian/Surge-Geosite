import { compareBytes } from "./order.js";
import type { DomainRule, DomainRuleType, ResolvedList, SourceEntry } from "./types.js";

export interface ListInclusion {
  name: string;
  /** Attributes an included entry must carry (`include:x @cn`). */
  must: string[];
  /** Attributes an included entry must not carry (`include:x @-ads`). */
  ban: string[];
}

export interface ListMetadata {
  name: string;
  /** The comment that opens the upstream list file, when it describes the list. */
  description: string | null;
  entries: number;
  types: Record<DomainRuleType, number>;
  /** Attribute tags carried by resolved entries, with the number of entries per tag. */
  tags: Array<{ name: string; entries: number }>;
  /** Lists this list includes directly. */
  includes: ListInclusion[];
  /** Lists that include this list directly. */
  includedBy: string[];
  /** Resolved entries grouped by the upstream file that declares them, largest first. */
  sources: Array<{ name: string; entries: number }>;
}

const MIN_DESCRIPTION_WORDS = 6;
const RULE_LIKE_COMMENT = /^(?:not\s+)?(?:include|domain|full|keyword|regexp):/i;

/**
 * Builds metadata for every resolved list. `sources` maps upstream file names to their
 * text and is only used to read descriptions; `parsed` provides the inclusion graph.
 */
export function describeLists(
  resolved: Record<string, ResolvedList>,
  parsed: Record<string, SourceEntry[]>,
  sources: Record<string, string> = {}
): Map<string, ListMetadata> {
  const includes = new Map<string, ListInclusion[]>();
  const includedBy = new Map<string, Set<string>>();

  for (const [rawName, entries] of Object.entries(parsed)) {
    const name = rawName.toLowerCase();
    const direct: ListInclusion[] = [];
    for (const entry of entries) {
      if (entry.type !== "include") continue;
      const target = entry.sourceList.toLowerCase();
      direct.push({ name: target, must: [...entry.mustAttrs], ban: [...entry.banAttrs] });
      let parents = includedBy.get(target);
      if (!parents) {
        parents = new Set();
        includedBy.set(target, parents);
      }
      parents.add(name);
    }
    includes.set(name, direct.sort((left, right) => compareBytes(left.name, right.name)));
  }

  const descriptions = new Map<string, string>();
  for (const [fileName, text] of Object.entries(sources)) {
    const description = extractDescription(text);
    if (description) descriptions.set(fileName.toLowerCase(), description);
  }

  const output = new Map<string, ListMetadata>();
  for (const list of Object.values(resolved)) {
    const name = list.name.toLowerCase();
    output.set(name, {
      name,
      description: descriptions.get(name) ?? null,
      entries: list.entries.length,
      types: countTypes(list.entries),
      tags: countTags(list.entries),
      includes: includes.get(name) ?? [],
      includedBy: [...(includedBy.get(name) ?? [])].sort(compareBytes),
      sources: countSources(list.entries)
    });
  }
  return output;
}

/**
 * Reads the comment block that opens a list file. Upstream files often start with a
 * sentence describing the list, but some start with a short section heading instead,
 * so a block only counts when it stands apart from the rules or reads as a sentence.
 */
export function extractDescription(text: string): string | null {
  const lines = text.split(/\r?\n/);
  const block: string[] = [];
  let index = 0;

  while (index < lines.length && (lines[index] ?? "").trim() === "") index += 1;
  for (; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").trim();
    if (!line.startsWith("#")) break;
    const content = line.replace(/^#+/, "").trim();
    if (content && !RULE_LIKE_COMMENT.test(content)) block.push(content);
  }

  const description = block.join(" ").replace(/\s+/g, " ").trim();
  if (!description) return null;

  const standsApart = index < lines.length && (lines[index] ?? "").trim() === "";
  const words = description.split(" ").length;
  return standsApart || words >= MIN_DESCRIPTION_WORDS ? description : null;
}

function countTypes(entries: readonly DomainRule[]): Record<DomainRuleType, number> {
  const counts: Record<DomainRuleType, number> = { domain: 0, full: 0, keyword: 0, regexp: 0 };
  for (const entry of entries) counts[entry.type] += 1;
  return counts;
}

function countTags(entries: readonly DomainRule[]): Array<{ name: string; entries: number }> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const attr of entry.attrs) counts.set(attr, (counts.get(attr) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, entries: count }))
    .sort((left, right) => compareBytes(left.name, right.name));
}

function countSources(entries: readonly DomainRule[]): Array<{ name: string; entries: number }> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const name = entry.source.list.toLowerCase();
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, entries: count }))
    .sort((left, right) => right.entries - left.entries || compareBytes(left.name, right.name));
}
