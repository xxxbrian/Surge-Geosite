<div align="center">
  <h1>Surge Geosite</h1>
  <p><code>v2fly/domain-list-community</code> geosite lists as Surge rule sets, plus sing-box and mihomo formats, following upstream releases within minutes.</p>
  <p>
    English | <a href="./README.zh-CN.md">中文</a>
  </p>
  <p>
    <a href="https://surge.bojin.co"><strong>Browse the lists</strong></a> ·
    <a href="https://surge.bojin.co/about">Guide</a>
  </p>
</div>

<p align="center">
  <img src="./docs/assets/panel-dashboard.png" alt="Surge Geosite list page" />
</p>

## Use

Every list has a page at `https://surge.bojin.co/<list>` with its Surge, sing-box and mihomo URLs
ready to copy. The URLs are:

| Client | URL |
| --- | --- |
| Surge | `https://surge.bojin.co/geosite/<list>` |
| Surge, other mode | `https://surge.bojin.co/geosite/<mode>/<list>` |
| sing-box (`.srs`) | `https://surge.bojin.co/geosite-srs/<list>` |
| mihomo (`.mrs`) | `https://surge.bojin.co/geosite-mrs/<list>` |

Append `@<tag>` to a list to keep only entries carrying that tag, e.g. `apple@cn`. Tags work for all
three formats.

```ini
[Rule]
RULE-SET,https://surge.bojin.co/geosite/apple@cn,DIRECT
RULE-SET,https://surge.bojin.co/geosite/strict/category-ads-all,REJECT
RULE-SET,https://surge.bojin.co/geosite/google,PROXY
```

### Modes

Upstream regex rules have no exact Surge equivalent, so Surge rule sets come in three modes:

- `strict`: keeps only regexes that convert losslessly.
- `balanced` (default): converts conservatively and prefers leaving a rule out over a false match.
- `full`: converts as many regexes as possible; may over-match.

`.srs` keeps keywords and regexes natively. mihomo's domain rule sets cannot express them, so `.mrs`
leaves them out; each list page shows how many.

### Metadata API

- `GET /geosite`: `{ [list]: tags[] }`
- `GET /geosite-meta`: every list with its tags and rule counts, for the current upstream release
- `GET /geosite-meta/<list>`: one list's description, inclusions, tags and entry origins

Responses carry content-hash `ETag`s; unchanged lists answer revalidation with `304` across upstream
releases. See [`llms.txt`](https://surge.bojin.co/llms.txt) for a machine-readable reference.

## Development

```bash
pnpm install
pnpm check          # type checks and unit tests
pnpm build
pnpm build:real     # build ./domain-list-community/data into ./out with the CLI
pnpm worker:dev
pnpm panel:dev
```

Deploy production (API first, then panel):

```bash
pnpm worker:deploy && pnpm panel:deploy
```

The optional `staging` environment uses separate Workers and storage with indexing disabled.
Its Workers are not kept running; `pnpm worker:deploy:staging && pnpm panel:deploy:staging`
recreates them when a preview environment is needed.

Architecture: [docs/architecture.md](./docs/architecture.md)
