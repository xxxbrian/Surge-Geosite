import type { ListMetadata, RegexMode } from "@surge-geosite/core";

export type ArtifactFormat = "surge" | "srs" | "mrs";
/** A pack holds one kind of payload: rule artifacts of one format, or list details. */
export type PackName = ArtifactFormat | "lists";

export type ModeCounts = Record<RegexMode, number>;

/** `key → [offset, length, content hash]` into the pack with the same name. */
export interface PackIndex {
  schema: 1;
  entries: Record<string, [offset: number, length: number, hash: string]>;
}

export interface ArtifactLocation {
  offset: number;
  length: number;
  /** Hex content hash; stable across versions while the bytes do not change. */
  hash: string;
}

export interface ManifestList {
  name: string;
  tags: string[];
  entries: number;
  /** Surge rules of the whole list per mode. */
  rules: ModeCounts;
  includes: number;
  includedBy: number;
}

export interface Manifest {
  schema: 1;
  /** Upstream release tag the version was built from. */
  tag: string;
  builtAt: string;
  stats: {
    lists: number;
    entries: number;
    artifacts: number;
    rules: ModeCounts;
  };
  /** Every list, in byte order of its name. */
  lists: ManifestList[];
}

export interface FormatCounts {
  rules: number;
  /** Entries the format cannot express. */
  dropped: number;
}

export interface ListDetail extends ListMetadata {
  tag: string;
  /** Surge rules of the whole list per mode. */
  rules: ModeCounts;
  /** Surge rules per tag filter and mode. */
  filters: Record<string, ModeCounts>;
  /** Rules in the binary formats, present once the formats are built. */
  formats: Partial<Record<Exclude<ArtifactFormat, "surge">, FormatCounts>>;
}

export interface VersionRef {
  tag: string;
  builtAt: string;
}

export interface LatestState {
  schema: 1;
  current: VersionRef | null;
  previous: VersionRef | null;
  /** Last time the upstream release was checked. */
  checkedAt: string;
}
