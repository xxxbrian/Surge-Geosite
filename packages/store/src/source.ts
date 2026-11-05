import { isValidName } from "./layout.js";
import { readTar } from "./tar.js";

const decoder = new TextDecoder("utf-8", { fatal: true });

/**
 * Extracts list files from an upstream source archive (`<root>/data/<list>`), keyed by
 * list file name. Other files in the archive are ignored.
 */
export function readSourceArchive(tar: Uint8Array): Record<string, string> {
  const sources: Record<string, string> = {};
  for (const entry of readTar(tar)) {
    const parts = entry.path.split("/");
    if (parts.length !== 3 || parts[1] !== "data") continue;
    const name = parts[2] ?? "";
    if (!isValidName(name)) continue;
    if (Object.hasOwn(sources, name)) throw new Error(`duplicate list in source archive: ${name}`);
    sources[name] = decoder.decode(entry.data);
  }
  if (Object.keys(sources).length === 0) throw new Error("source archive contains no lists under <root>/data/");
  return sources;
}
