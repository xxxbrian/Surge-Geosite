# @surge-geosite/worker

Cloudflare Worker that follows upstream `domain-list-community` releases and serves the converted
rule sets. Storage goes through `@surge-geosite/store`.

## Endpoints

| Path | Response |
| --- | --- |
| `GET /geosite` | `{ [list]: tags[] }` |
| `GET /geosite/<name[@tag]>` | Surge rule set, `balanced` mode |
| `GET /geosite/<mode>/<name[@tag]>` | Surge rule set in `strict`, `balanced` or `full` mode |
| `GET /geosite-srs/<name[@tag]>` | sing-box rule set (`.srs`, version 1) |
| `GET /geosite-mrs/<name[@tag]>` | mihomo domain rule set (`.mrs`); keywords and regexes are left out |
| `GET /geosite-meta` | Manifest of the current version: every list with its tags and rule counts |
| `GET /geosite-meta/<name>` | List detail: description, inclusions, tags, entry origins, per-format counts |
| `GET /geosite-meta/page/<mode>/<name[@tag]>` | List page: selected metadata, source total and first 12 sources (`?sources=all` for every source), related lists and first 200 rules |

Every response carries `x-robots-tag: noindex` and `x-geosite-version` (the upstream release tag).
Responses use their content hash as `ETag`, so an unchanged list keeps its ETag
across releases and conditional requests get `304`. A known list with a tag it does not carry
yields an empty Surge rule set; binary formats answer `404` for it.

## Runtime

- `scheduled` (every minute): reads the latest release tag from the redirect of
  `UPSTREAM_RELEASE_URL`. When it differs from the current version, or the current version's
  files are missing, it downloads the release's source archive (`UPSTREAM_ARCHIVE_URL`, `{tag}`
  substituted), builds every artifact, writes the version, switches `state/latest.json` with a
  conditional write, deletes versions that are neither current nor previous, and purges the
  Worker's response cache. Otherwise it only records the check time.
- `fetch`: resolves the current version (remembered per isolate for 30 seconds), finds the
  artifact in the version's pack index and reads it with one ranged R2 get. If the current pack is
  unreadable, the previous version answers. Until the first scheduled build completes, requests
  get `503` with `Retry-After`; requests never start builds.

Responses are cached by Workers Caching for five minutes; publishing a version purges the cache.
The `.mrs` encoder compresses with a zstd WebAssembly module bundled from `@tootallnate/zstd-wasm`.

## Configuration

`wrangler.toml` defines production (`surge.bojin.co/geosite*`, bucket `surge-geosite-v3`) and an
optional `staging` environment (`v3.surge.bojin.co/geosite*`, bucket `surge-geosite-v3-staging`).
The staging Workers are not kept running; deploying the API and panel with `--env staging`
recreates them. The staging bucket is retained independently of the Workers.

## Scripts

- `pnpm test`: unit tests with an in-memory store and a mocked upstream
- `pnpm test:runtime`: the bundled Worker and the R2 contract in local workerd
- `pnpm cf:dev`, `pnpm cf:dev:cron`: local development, with scheduled events on `/__scheduled`
- `pnpm cf:deploy`, `pnpm cf:deploy:staging`
