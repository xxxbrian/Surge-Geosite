import { describeLists, type ListMetadata } from "./metadata.js";
import { parseListsFromText } from "./parser.js";
import { resolveAllLists } from "./resolver.js";
import { emitSurgeRuleset } from "./surge.js";
import type { DomainRule, RegexMode, ResolvedList } from "./types.js";

export const SNAPSHOT_MODES: readonly RegexMode[] = ["strict", "balanced", "full"];

interface ArtifactBase {
  /** Lowercase list name. */
  list: string;
  /** Attribute filter (`google@cn` → `cn`), or null for the whole list. */
  filter: string | null;
  /** Number of rules in the artifact. */
  rules: number;
}

export interface SurgeArtifact extends ArtifactBase {
  format: "surge";
  mode: RegexMode;
  /** Surge RULE-SET text, newline terminated unless empty. */
  text: string;
}

export type SnapshotArtifact = SurgeArtifact;

export interface Snapshot {
  /** Metadata for every list, keyed by lowercase name, in byte order. */
  lists: Map<string, ListMetadata>;
  /** Yields every artifact of the snapshot one at a time, so callers can stream them into storage. */
  artifacts(): Generator<SnapshotArtifact>;
}

/** Builds a snapshot from upstream list files (file name → text). */
export function buildSnapshot(sources: Record<string, string>): Snapshot {
  const parsed = parseListsFromText(sources);
  const resolved = resolveAllLists(parsed);
  const lists = describeLists(resolved, parsed, sources);

  return {
    lists,
    *artifacts() {
      for (const list of Object.values(resolved)) {
        yield* listArtifacts(list);
      }
    }
  };
}

function* listArtifacts(list: ResolvedList): Generator<SnapshotArtifact> {
  const name = list.name.toLowerCase();
  for (const filter of [null, ...collectFilters(list.entries)]) {
    const entries = filter === null ? list.entries : list.entries.filter((entry) => entry.attrs.includes(filter));
    for (const mode of SNAPSHOT_MODES) {
      const emitted = emitSurgeRuleset({ name: list.name, entries }, { regexMode: mode, onUnsupportedRegex: "skip" });
      yield {
        format: "surge",
        list: name,
        filter,
        mode,
        rules: emitted.lines.length,
        text: emitted.lines.length > 0 ? `${emitted.text}\n` : ""
      };
    }
  }
}

function collectFilters(entries: readonly DomainRule[]): string[] {
  const filters = new Set<string>();
  for (const entry of entries) {
    for (const attr of entry.attrs) filters.add(attr);
  }
  return [...filters].sort();
}
