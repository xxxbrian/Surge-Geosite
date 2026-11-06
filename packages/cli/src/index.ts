#!/usr/bin/env node

import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { deflateSync, gunzipSync, gzipSync, zstdCompressSync } from "node:zlib";

import {
  artifactKey,
  buildVersion,
  collectGarbage,
  isValidTag,
  readLatest,
  readTar,
  switchLatest,
  VersionReader,
  writeTar,
  writeVersion,
  type Codecs,
  type PackName
} from "@surge-geosite/store";
import { FsObjectStore } from "@surge-geosite/store/fs";

import { loadListsFromDirectory } from "./fs-loader.js";

const HELP = `surge-geosite commands:
  build (--data-dir <dir> | --archive <file.tar.gz>) [--tag <tag>] [--out-dir <dir>]
      Build a version into <out-dir> (default: out) with the same layout the worker
      keeps in R2, make it current, and delete versions that are neither current
      nor previous.

  show [--out-dir <dir>] [--tag <tag>] <what>
      manifest                         the version manifest
      list <name>                      list details
      surge <name[@tag]> [--mode <m>]  Surge rule set (mode: strict, balanced, full)
      srs <name[@tag]>                 sing-box rule set (binary)
      mrs <name[@tag]>                 mihomo rule set (binary)`;

const ARCHIVE_ROOT = /^domain-list-community-([A-Za-z0-9._-]+)\//;

export const nodeCodecs: Codecs = {
  gunzip: async (data) => new Uint8Array(gunzipSync(data)),
  deflate: async (data) => new Uint8Array(deflateSync(data, { level: 9 })),
  zstd: async (data) => new Uint8Array(zstdCompressSync(data))
};

export async function runCli(argv: string[], out: NodeJS.WritableStream = process.stdout): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case "build":
      return runBuild(rest);
    case "show":
      return runShow(rest, out);
    case "help":
    case "--help":
    case undefined:
      console.log(HELP);
      return command === undefined ? 1 : 0;
    default:
      console.error(`unknown command: ${command}\n\n${HELP}`);
      return 1;
  }
}

async function runBuild(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: { "data-dir": { type: "string" }, archive: { type: "string" }, tag: { type: "string" }, "out-dir": { type: "string" } }
  });
  if (Boolean(values["data-dir"]) === Boolean(values.archive)) {
    console.error("pass exactly one of --data-dir and --archive");
    return 1;
  }

  let archive: Uint8Array;
  let tag = values.tag;
  if (values.archive) {
    archive = new Uint8Array(await readFile(path.resolve(values.archive)));
    tag ??= tagOfArchive(archive);
  } else {
    tag ??= "local";
    archive = await packDirectory(path.resolve(values["data-dir"]!), tag);
  }
  if (!tag || !isValidTag(tag)) {
    console.error(`invalid or missing --tag: ${JSON.stringify(tag ?? "")}`);
    return 1;
  }

  const store = new FsObjectStore(path.resolve(values["out-dir"] ?? "out"));
  const read = await readLatest(store);
  const version = await buildVersion({ tag, archive, codecs: nodeCodecs });
  await writeVersion(store, tag, version);
  const state = await switchLatest(store, read, { tag, builtAt: version.manifest.builtAt }, new Date());
  if (!state) {
    console.error("the output directory changed during the build; run it again");
    return 1;
  }
  const keep = [state.current?.tag, state.previous?.tag].filter((item): item is string => Boolean(item));
  const deleted = await collectGarbage(store, { keep, minAgeMs: 0, now: new Date() });

  const { stats } = version.manifest;
  console.log(
    `built ${tag}: ${stats.lists} lists, ${stats.artifacts} artifacts, ${stats.rules.balanced} balanced rules → ${store.root}` +
      (deleted.length > 0 ? ` (removed ${deleted.length} old files)` : "")
  );
  return 0;
}

async function runShow(argv: string[], out: NodeJS.WritableStream): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { "out-dir": { type: "string" }, tag: { type: "string" }, mode: { type: "string", default: "balanced" } }
  });
  const store = new FsObjectStore(path.resolve(values["out-dir"] ?? "out"));
  const tag = values.tag ?? (await readLatest(store)).state?.current?.tag;
  if (!tag) {
    console.error(`no version in ${store.root}; run build first`);
    return 1;
  }
  const reader = new VersionReader(store, tag);
  const [what, target] = positionals;

  if (what === "manifest") {
    out.write(`${JSON.stringify(await reader.manifest(), null, 2)}\n`);
    return 0;
  }
  if (what === "list" && target) {
    const detail = await reader.detail(target.toLowerCase());
    if (!detail) return notFound(target);
    out.write(`${JSON.stringify(detail, null, 2)}\n`);
    return 0;
  }
  if ((what === "surge" || what === "srs" || what === "mrs") && target) {
    const mode = values.mode;
    if (what === "surge" && mode !== "strict" && mode !== "balanced" && mode !== "full") {
      console.error(`invalid --mode: ${mode}`);
      return 1;
    }
    const [name = "", filter = null] = target.toLowerCase().split("@");
    const pack: PackName = what;
    const location = await reader.locate(pack, artifactKey(what, name, filter || null, what === "surge" ? (mode as "balanced") : undefined));
    if (!location) return notFound(target);
    const body = await reader.read(pack, location);
    if (!body) return notFound(target);
    out.write(body);
    return 0;
  }
  console.error(HELP);
  return 1;
}

function notFound(target: string): number {
  console.error(`not found: ${target}`);
  return 1;
}

/** Packs a `data/` directory the way upstream source archives are laid out. */
async function packDirectory(dataDir: string, tag: string): Promise<Uint8Array> {
  const lists = await loadListsFromDirectory(dataDir);
  const root = `domain-list-community-${tag}`;
  const encoder = new TextEncoder();
  const tar = writeTar([
    { path: `${root}/data/`, type: "5" },
    ...Object.entries(lists).map(([name, text]) => ({ path: `${root}/data/${name}`, data: encoder.encode(text) }))
  ]);
  return new Uint8Array(gzipSync(tar));
}

/** Upstream archives have a single `domain-list-community-<tag>/` root. */
function tagOfArchive(archive: Uint8Array): string | undefined {
  for (const entry of readTar(new Uint8Array(gunzipSync(archive)))) {
    return ARCHIVE_ROOT.exec(entry.path)?.[1];
  }
  return undefined;
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
