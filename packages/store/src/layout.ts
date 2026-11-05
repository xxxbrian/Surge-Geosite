import type { RegexMode } from "@surge-geosite/core";

import type { ArtifactFormat, PackName } from "./model.js";

export const LATEST_KEY = "state/latest.json";
export const VERSIONS_PREFIX = "versions/";
export const MANIFEST_FILE = "manifest.json";
export const SOURCE_FILE = "source.tar.gz";

const VALID_TAG = /^[A-Za-z0-9._-]{1,128}$/;
const VALID_NAME = /^[a-z0-9!-]+$/;

export function isValidTag(tag: string): boolean {
  return VALID_TAG.test(tag) && tag !== "." && tag !== "..";
}

export function isValidName(name: string): boolean {
  return VALID_NAME.test(name);
}

export function versionPrefix(tag: string): string {
  if (!isValidTag(tag)) throw new Error(`invalid version tag: ${JSON.stringify(tag)}`);
  return `${VERSIONS_PREFIX}${tag}/`;
}

export function versionKey(tag: string, file: string): string {
  return `${versionPrefix(tag)}${file}`;
}

export function packFile(name: PackName): string {
  return `${name}.pack`;
}

export function indexFile(name: PackName): string {
  return `${name}.idx.json`;
}

/** The version tag of an object under `versions/`, or null for any other key. */
export function tagOfKey(key: string): string | null {
  if (!key.startsWith(VERSIONS_PREFIX)) return null;
  const tag = key.slice(VERSIONS_PREFIX.length).split("/", 1)[0] ?? "";
  return isValidTag(tag) ? tag : null;
}

/**
 * Pack keys: `balanced/google`, `strict/google@cn` for Surge; `google`, `google@cn` for
 * the binary formats; `google` for list details.
 */
export function artifactKey(format: ArtifactFormat, list: string, filter: string | null, mode?: RegexMode): string {
  const name = filter ? `${list}@${filter}` : list;
  if (format !== "surge") return name;
  if (!mode) throw new Error("surge artifacts need a mode");
  return `${mode}/${name}`;
}

export function contentTypeOf(pack: PackName): string {
  switch (pack) {
    case "surge":
      return "text/plain; charset=utf-8";
    case "lists":
      return "application/json; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}
