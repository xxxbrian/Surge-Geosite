import { buildSnapshot, SNAPSHOT_MODES, type SnapshotArtifact } from "@surge-geosite/core";

import type { Codecs } from "./compression.js";
import { artifactKey, contentTypeOf, indexFile, isValidTag, MANIFEST_FILE, packFile, SOURCE_FILE } from "./layout.js";
import { MANIFEST_SCHEMA, type ArtifactFormat, type ListDetail, type Manifest, type ManifestList, type ModeCounts, type PackName } from "./model.js";
import { PackWriter } from "./pack.js";
import { readSourceArchive } from "./source.js";

export interface VersionFile {
  /** File name inside the version directory. */
  name: string;
  body: string | Uint8Array[];
  contentType: string;
}

export interface BuiltVersion {
  manifest: Manifest;
  /** Files of the version; the manifest comes last, so writing in order publishes it last. */
  files: VersionFile[];
}

export interface BuildVersionInput {
  /** Upstream release tag. */
  tag: string;
  /** The release source archive (`.tar.gz`). */
  archive: Uint8Array;
  codecs: Codecs;
  now?: () => Date;
}

const encoder = new TextEncoder();

/** Builds every artifact, list detail and the manifest of one upstream release. */
export async function buildVersion(input: BuildVersionInput): Promise<BuiltVersion> {
  if (!isValidTag(input.tag)) throw new Error(`invalid version tag: ${JSON.stringify(input.tag)}`);
  const builtAt = (input.now?.() ?? new Date()).toISOString();
  const snapshot = buildSnapshot(readSourceArchive(await input.codecs.gunzip(input.archive)));

  const packs = new Map<ArtifactFormat, PackWriter>();
  const rules = new Map<string, ModeCounts>();
  const filters = new Map<string, Record<string, ModeCounts>>();
  const formats = new Map<string, ListDetail["formats"]>();
  let artifacts = 0;

  for (const artifact of snapshot.artifacts()) {
    let pack = packs.get(artifact.format);
    if (!pack) {
      pack = new PackWriter();
      packs.set(artifact.format, pack);
    }
    await pack.add(keyOf(artifact), await encode(artifact, input.codecs), artifact.format === "surge" ? artifact.rules : undefined);
    artifacts += 1;
    record(artifact, rules, filters, formats);
  }

  const details = new PackWriter();
  const lists: ManifestList[] = [];
  for (const metadata of snapshot.lists.values()) {
    const listRules = rules.get(metadata.name) ?? zeroCounts();
    const detail: ListDetail = {
      ...metadata,
      tag: input.tag,
      rules: listRules,
      filters: filters.get(metadata.name) ?? {},
      formats: formats.get(metadata.name) ?? {}
    };
    await details.add(metadata.name, encoder.encode(JSON.stringify(detail)));
    lists.push({
      name: metadata.name,
      tags: metadata.tags.map((tag) => tag.name),
      entries: metadata.entries,
      rules: listRules,
      includes: metadata.includes.length,
      includedBy: metadata.includedBy.length
    });
  }

  const manifest: Manifest = {
    schema: MANIFEST_SCHEMA,
    tag: input.tag,
    builtAt,
    stats: {
      lists: lists.length,
      entries: lists.reduce((total, list) => total + list.entries, 0),
      artifacts,
      rules: sumCounts(lists.map((list) => list.rules))
    },
    lists
  };

  const files: VersionFile[] = [{ name: SOURCE_FILE, body: [input.archive], contentType: "application/gzip" }];
  for (const [name, pack] of [...packs, ["lists", details] as const] as Array<[PackName, PackWriter]>) {
    files.push({ name: packFile(name), body: pack.parts, contentType: contentTypeOf(name) });
    files.push({ name: indexFile(name), body: JSON.stringify(pack.index()), contentType: contentTypeOf("lists") });
  }
  files.push({ name: MANIFEST_FILE, body: JSON.stringify(manifest), contentType: contentTypeOf("lists") });
  return { manifest, files };
}

function keyOf(artifact: SnapshotArtifact): string {
  return artifactKey(artifact.format, artifact.list, artifact.filter, artifact.format === "surge" ? artifact.mode : undefined);
}

async function encode(artifact: SnapshotArtifact, codecs: Codecs): Promise<Uint8Array> {
  switch (artifact.format) {
    case "surge":
      return encoder.encode(artifact.text);
    case "srs": {
      const body = await codecs.deflate(artifact.payload);
      const file = new Uint8Array(artifact.header.length + body.length);
      file.set(artifact.header);
      file.set(body, artifact.header.length);
      return file;
    }
    case "mrs":
      return codecs.zstd(artifact.payload);
  }
}

function record(
  artifact: SnapshotArtifact,
  rules: Map<string, ModeCounts>,
  filters: Map<string, Record<string, ModeCounts>>,
  formats: Map<string, ListDetail["formats"]>
): void {
  if (artifact.format !== "surge") {
    // Binary formats are recorded for the whole list only; tag counts come from Surge.
    if (artifact.filter !== null) return;
    const counts = formats.get(artifact.list) ?? {};
    counts[artifact.format] = { rules: artifact.rules, dropped: artifact.format === "mrs" ? artifact.dropped : 0 };
    formats.set(artifact.list, counts);
    return;
  }
  if (artifact.filter === null) {
    const counts = rules.get(artifact.list) ?? zeroCounts();
    counts[artifact.mode] = artifact.rules;
    rules.set(artifact.list, counts);
    return;
  }
  const byFilter = filters.get(artifact.list) ?? {};
  const counts = byFilter[artifact.filter] ?? zeroCounts();
  counts[artifact.mode] = artifact.rules;
  byFilter[artifact.filter] = counts;
  filters.set(artifact.list, byFilter);
}

function zeroCounts(): ModeCounts {
  return Object.fromEntries(SNAPSHOT_MODES.map((mode) => [mode, 0])) as ModeCounts;
}

function sumCounts(items: readonly ModeCounts[]): ModeCounts {
  const total = zeroCounts();
  for (const item of items) {
    for (const mode of SNAPSHOT_MODES) total[mode] += item[mode];
  }
  return total;
}
