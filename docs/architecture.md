# Surge Geosite Architecture

This document describes how the service is built and run, for maintainers and contributors.

## Packages

| Package | Role |
| --- | --- |
| `packages/core` | Pure functions: parse upstream list files, resolve inclusions with the same semantics as the upstream builder, convert to Surge rules, encode sing-box `.srs` and mihomo `.mrs`, describe lists, and stream every artifact of a snapshot. No I/O. |
| `packages/store` | The versioned storage layout: build a release archive into packs and indexes, publish versions, read them back, collect old ones. Adapters for R2, memory and the file system. |
| `packages/worker` | API Worker: follows upstream releases on a cron and serves rule sets and metadata. |
| `packages/panel` | Website (SvelteKit): a directory of every list and a page per list, rendered from the API Worker's metadata. |
| `packages/cli` | Builds and inspects versions locally in the same layout. |

## Runtime Topology

```mermaid
flowchart LR
  Clients["Surge · sing-box · mihomo"] --> API
  Browsers["Browsers · crawlers"] --> Panel
  subgraph Cloudflare
    Panel["Panel Worker<br/>surge.bojin.co/*"] -- "service binding" --> API["API Worker<br/>surge.bojin.co/geosite*"]
    API --> R2[("R2<br/>current + previous version")]
  end
  API -- "cron, every minute" --> GitHub["v2fly/domain-list-community<br/>releases"]
```

The API Worker's route `surge.bojin.co/geosite*` takes precedence over the Panel's `surge.bojin.co/*`,
so `/geosite`, `/geosite-srs`, `/geosite-mrs` and `/geosite-meta` reach the API Worker directly.
Both Workers enable Workers Caching.

## Refresh

```mermaid
sequenceDiagram
  participant C as Cron (every minute)
  participant G as GitHub
  participant R as R2
  C->>R: read state/latest.json
  C->>G: HEAD releases/latest (redirect names the tag)
  alt tag is current and its files exist
    C->>R: record checkedAt
  else new tag, or current files missing
    C->>G: GET source archive of the tag
    C->>C: resolve lists, emit Surge (3 modes) / .srs / .mrs for every list and tag, describe lists
    C->>R: write versions/{tag}/*, manifest last
    C->>R: conditional write of state/latest.json (current = new, previous = old)
    C->>R: delete every other version
    C->>C: purge the Worker cache
  end
```

- The upstream release tag is the version identifier. Releases are built from their source
  archive, so the build sees inclusions, comments and the file each rule comes from.
- The switch of `state/latest.json` is conditional on the state read before the build, so concurrent
  runs cannot overwrite each other. A failed run leaves the published state untouched and the next
  minute retries.
- Garbage collection keeps the current and previous versions and skips objects younger than
  30 minutes, which may belong to a build in progress. Storage stays at two versions.

## Storage Layout

```text
state/latest.json                  { schema, current, previous, checkedAt }
versions/<tag>/source.tar.gz       upstream source archive
versions/<tag>/surge.pack + .idx   Surge rule sets: <mode>/<list>, <mode>/<list>@<tag>
versions/<tag>/srs.pack   + .idx   sing-box rule sets: <list>, <list>@<tag>
versions/<tag>/mrs.pack   + .idx   mihomo rule sets: <list>, <list>@<tag>
versions/<tag>/lists.pack + .idx   list details: <list>
versions/<tag>/manifest.json       release summary and every list's tags and rule counts
```

A pack is its payloads concatenated; its index maps each key to `[offset, length, content hash]`.
Surge entries append `[preview length, preview hash, total rules]`: the byte range after the first
200 newline-terminated rules, in the same pack. Manifest schema 2 identifies these builds.
Scheduled refresh rebuilds missing versions or older artifact schemas.

## Serving

- The API Worker remembers `state/latest.json` per isolate for 30 seconds and keeps each version's
  manifest and indexes once loaded. A changed `builtAt` invalidates the reader when the same
  upstream tag is rebuilt. An artifact is one ranged R2 read into its pack.
- ETags are content hashes, so a list that did not change between releases keeps its ETag and
  clients revalidating with `If-None-Match` get `304`.
- If the current version's pack cannot be read, the previous version answers.
- Only the cron builds. Until the first build of a new deployment completes (at most a minute),
  requests get `503` with `Retry-After`.

## API

| Path | Response |
| --- | --- |
| `GET /geosite` | `{ [list]: tags[] }` |
| `GET /geosite/<list[@tag]>` | Surge rule set, `balanced` mode |
| `GET /geosite/<mode>/<list[@tag]>` | Surge rule set, `strict`, `balanced` or `full` |
| `GET /geosite-srs/<list[@tag]>` | sing-box rule set, version 1 |
| `GET /geosite-mrs/<list[@tag]>` | mihomo domain rule set; keywords and regexes are left out |
| `GET /geosite-meta` | Manifest of the current version |
| `GET /geosite-meta/<list>` | List detail: description, inclusions, tags, entry origins, per-format counts |
| `GET /geosite-meta/page/<mode>/<list[@tag]>` | Selected metadata, source total and first 12 sources (`?sources=all` expands them), related lists and first 200 rules from one version |

Every API response carries `x-robots-tag: noindex` and `x-geosite-version`.

## Conversion

- `strict`: only regexes that convert losslessly.
- `balanced` (default): conservative regex conversion that prefers omissions over false matches.
- `full`: converts as many regexes as possible; may over-match.

`.srs` maps `domain:` to a suffix rule (plus an exact rule for names with a dot), `full:` to an exact
rule, and keeps keywords and regexes, like SagerNet/sing-geosite. `.mrs` maps `domain:x` to `+.x`
and `full:x` to `x`, like MetaCubeX/meta-rules-converter. Both are verified byte for byte against
the upstream Go writers by `scripts/verify-formats`.

## Website

- `/` lists every rule set as a link; `/view/<list>` is the page of one list, with its Surge, sing-box and
  mihomo URLs (legacy `/<list>` permanently redirects to `/view/<list>`). Pages render on the server and hydrate in the browser. Svelte components handle
  search and copying; mode and tag links use SvelteKit client navigation and server loaders.
  Search uses shallow navigation to filter the loaded directory without another request.
  Directory groups use `content-visibility: auto` while retaining every link in the initial HTML.
  Anchor targets and their preceding groups are laid out together to preserve jump offsets.
  Links preload route code on hover; mode and tag controls preload data on tap.
  Filtered query views (`?q=`, `?mode=`, `?tag=`, `?sources=`) send `x-robots-tag: noindex, follow`.
- `/about` is the guide: client configuration, modes and regex conversion, updates, metadata and the
  data license.
- The language is a cookie (`zh` by default, `en`), and so is the theme (`light` or `dark`, the
  system preference otherwise). Named form actions at `/settings` write the HttpOnly cookies;
  `$app/forms` enhances the forms without changing their no-JavaScript behavior. The enhanced
  theme form updates the palette immediately and saves without reloading the page's rule data.
  URLs carry neither preference. Pages vary on `Cookie` and are cached at the edge for five minutes.
- `/sitemap.xml` lists the home page, the guide and every list page; `/robots.txt` points at it.

## Environments

Production serves `surge.bojin.co`. The optional staging configuration is retained for previews;
its Workers are not kept running. Deploying both Workers with `--env staging` recreates the
preview environment. Its R2 bucket remains available independently.

| | Production | Optional staging |
| --- | --- | --- |
| Panel | `surge-geosite-panel`, route `surge.bojin.co/*` | `surge-geosite-panel-staging`, custom domain `v3.surge.bojin.co`, `noindex` |
| API | `surge-geosite`, route `surge.bojin.co/geosite*` | `surge-geosite-staging`, route `v3.surge.bojin.co/geosite*` |
| Bucket | `surge-geosite-v3` | `surge-geosite-v3-staging` |

Upstream URLs are Worker variables (`UPSTREAM_RELEASE_URL`, `UPSTREAM_ARCHIVE_URL`), so tests run
the whole system against a mocked upstream.

## Testing

- Unit tests per package (`pnpm test`).
- `packages/worker`: `test:runtime` runs the bundled Worker and the R2 contract in local workerd.
- `packages/panel`: `test:browser` runs the built panel and the bundled API Worker together in local
  workerd and checks pages over HTTP and in Chromium.
- Opt-in audits: core's upstream equivalence audit compares every resolved list with the upstream
  release's plain YAML; `scripts/verify-formats` checks `.srs` and `.mrs` against the upstream Go code.
