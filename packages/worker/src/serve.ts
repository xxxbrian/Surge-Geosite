import {
  artifactKey,
  contentHash,
  contentTypeOf,
  PREVIEW_LINES,
  VersionMissingError,
  type ArtifactLocation,
  type ListPageData,
  type Manifest,
  type PackName,
  type VersionReader
} from "@surge-geosite/store";

import { conditional, text, unavailable } from "./http.js";
import { DEFAULT_MODE, type Route } from "./routes.js";
import type { CurrentVersions, Versions } from "./versions.js";

export interface ServeDeps {
  versions: Versions;
}

interface ManifestViews {
  manifestJson: string;
  indexJson: string;
  names: Set<string>;
  counts: Map<string, number>;
  manifestEtag: string;
  indexEtag: string;
}

const views = new WeakMap<VersionReader, Promise<ManifestViews>>();
/** Content hash of an empty body, as the store computes it. */
const EMPTY_HASH = "e3b0c44298fc1c149afbf4c8996fb924";

export async function serve(route: Route, request: Request, deps: ServeDeps): Promise<Response> {
  if (route.kind === "error") return text(route.status, route.message);

  const versions = await deps.versions.get();
  const current = versions.current;
  // Only the cron builds: a request-triggered build would run in every isolate that sees the 503.
  if (!current) return unavailable("geosite data is being prepared");
  const headers = { "x-geosite-version": current.tag };

  switch (route.kind) {
    case "index": {
      const view = await manifestViews(current);
      return conditional(request, view.indexEtag, { ...headers, "content-type": contentTypeOf("lists") }, async () => view.indexJson);
    }
    case "manifest": {
      const view = await manifestViews(current);
      return conditional(
        request,
        view.manifestEtag,
        { ...headers, "content-type": contentTypeOf("lists"), "x-checked-at": versions.state?.checkedAt ?? "" },
        async () => view.manifestJson
      );
    }
    case "detail":
      return servePacked(request, versions, "lists", route.name, headers, `list not found: ${route.name}`);
    case "page":
      return servePage(request, versions, route);
    case "artifact": {
      const key = artifactKey(route.format, route.name, route.filter, route.format === "surge" ? (route.mode ?? DEFAULT_MODE) : undefined);
      const location = await locateOrNull(current, route.format, key);
      if (!location) {
        const view = await manifestViews(current);
        if (!view.names.has(route.name)) return text(404, `list not found: ${route.name}`);
        // A tag the list does not carry selects nothing: an empty Surge rule set is still valid.
        if (route.format === "surge" && route.filter) {
          return conditional(
            request,
            `"${EMPTY_HASH}"`,
            { ...headers, "content-type": contentTypeOf("surge"), "x-list": route.name, "x-filter": route.filter },
            async () => ""
          );
        }
        return text(404, `${route.format} not found: ${route.name}${route.filter ? `@${route.filter}` : ""}`);
      }
      const extra: Record<string, string> = { ...headers, "x-list": route.name };
      if (route.filter) extra["x-filter"] = route.filter;
      if (route.format === "surge") extra["x-mode"] = route.mode ?? DEFAULT_MODE;
      else extra["content-disposition"] = `inline; filename="${route.name}${route.filter ? `@${route.filter}` : ""}.${route.format}"`;
      return servePacked(request, versions, route.format, key, extra, "", location);
    }
  }
}

async function servePage(request: Request, versions: CurrentVersions, route: Extract<Route, { kind: "page" }>): Promise<Response> {
  for (const reader of [versions.current, versions.previous]) {
    if (!reader) continue;
    try {
      const data = await readPage(reader, route, new URL(request.url).searchParams.get("sources") === "all");
      if (!data) return text(404, `list not found: ${route.name}`);
      const json = JSON.stringify(data);
      return conditional(request, `"${await contentHash(new TextEncoder().encode(json))}"`, {
        "x-geosite-version": reader.tag,
        "content-type": contentTypeOf("lists")
      }, async () => json);
    } catch (error) {
      if (!(error instanceof VersionMissingError)) throw error;
    }
  }
  throw new VersionMissingError(versions.current!.tag, "page");
}

async function readPage(reader: VersionReader, route: Extract<Route, { kind: "page" }>, allSources: boolean): Promise<ListPageData | null> {
  const [detail, view] = await Promise.all([reader.detail(route.name), manifestViews(reader)]);
  if (!detail) {
    if (view.names.has(route.name)) throw new VersionMissingError(reader.tag, "lists");
    return null;
  }
  const filter = detail.tags.some((tag) => tag.name === route.filter) ? route.filter : null;
  const location = await reader.locate("surge", artifactKey("surge", route.name, filter, route.mode));
  if (!location?.preview) throw new VersionMissingError(reader.tag, "surge preview index");
  const [length, hash, total] = location.preview;
  const prefix = await reader.read("surge", { offset: location.offset, length, hash });
  if (!prefix) throw new VersionMissingError(reader.tag, "surge");
  const text = new TextDecoder().decode(prefix);
  const related = (names: string[]) => names.map((name) => ({ name, rules: view.counts.get(name) ?? null }));
  return {
    detail: {
      name: detail.name,
      description: detail.description,
      tag: detail.tag,
      tags: detail.tags,
      rules: detail.rules,
      filters: detail.filters,
      sources: allSources ? detail.sources : detail.sources.slice(0, 12),
      sourcesTotal: detail.sources.length,
      mrsDropped: detail.formats.mrs?.dropped ?? 0
    },
    mode: route.mode,
    filter,
    preview: { lines: text ? text.trimEnd().split("\n").slice(0, PREVIEW_LINES) : [], total },
    includes: related(detail.includes.map((item) => item.name)),
    includedBy: related(detail.includedBy)
  };
}

async function servePacked(
  request: Request,
  versions: CurrentVersions,
  pack: PackName,
  key: string,
  headers: Record<string, string>,
  notFound: string,
  known?: ArtifactLocation
): Promise<Response> {
  const current = versions.current!;
  const location = known ?? (await locateOrNull(current, pack, key));
  if (!location) return text(404, notFound);

  return conditional(request, `"${location.hash}"`, { ...headers, "content-type": contentTypeOf(pack) }, async () => {
    const body = await current.read(pack, location);
    if (body) return body as Uint8Array<ArrayBuffer>;
    // The current pack vanished; the previous version still answers until the next build repairs it.
    const fallback = versions.previous ? await readFrom(versions.previous, pack, key) : null;
    if (fallback) return fallback as Uint8Array<ArrayBuffer>;
    throw new VersionMissingError(current.tag, pack);
  });
}

async function readFrom(reader: VersionReader, pack: PackName, key: string): Promise<Uint8Array | null> {
  const location = await locateOrNull(reader, pack, key);
  return location ? reader.read(pack, location) : null;
}

async function locateOrNull(reader: VersionReader, pack: PackName, key: string): Promise<ArtifactLocation | null> {
  try {
    return await reader.locate(pack, key);
  } catch (error) {
    if (error instanceof VersionMissingError) return null;
    throw error;
  }
}

function manifestViews(reader: VersionReader): Promise<ManifestViews> {
  let view = views.get(reader);
  if (!view) {
    view = reader.manifest().then(async (manifest: Manifest) => {
      const manifestJson = JSON.stringify(manifest);
      const indexJson = JSON.stringify(Object.fromEntries(manifest.lists.map((list) => [list.name, list.tags])));
      const encoder = new TextEncoder();
      const [manifestHash, indexHash] = await Promise.all([
        contentHash(encoder.encode(manifestJson)), contentHash(encoder.encode(indexJson))
      ]);
      return {
        manifestJson, indexJson,
        manifestEtag: `"${manifestHash}"`, indexEtag: `"${indexHash}"`,
        names: new Set(manifest.lists.map((list) => list.name)),
        counts: new Map(manifest.lists.map((list) => [list.name, list.rules.balanced]))
      };
    });
    view.catch(() => views.delete(reader));
    views.set(reader, view);
  }
  return view;
}
