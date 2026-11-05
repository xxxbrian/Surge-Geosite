# @surge-geosite/core

Core library for converting geosite-style lists into Surge ruleset lines.

## Design

The package is intentionally split into four pure stages:

1. `parser`: parse list text into typed entries (`domain/full/keyword/regexp/include`) with source locations.
2. `resolver`: apply affiliation and include graph resolution, attribute filters, dedupe and redundancy polish, with the same semantics as the upstream `domain-list-community` builder.
3. `regex`: convert regex rules to Surge-compatible rules under explicit modes (`strict`, `balanced`, `full`).
4. `surge`: emit final `DOMAIN-SUFFIX / DOMAIN / DOMAIN-KEYWORD / DOMAIN-WILDCARD` lines with conversion report.

`formats` encodes resolved lists as sing-box rule sets (`.srs`, version 1) and mihomo domain rule sets
(`.mrs`), byte for byte like the upstream Go writers; callers compress the returned payloads.

On top of these stages, `metadata` describes each list (upstream description, inclusion graph, tags,
entry origins) and `snapshot` combines everything into one build: list metadata plus a generator that
yields every artifact (each list and tag filter, as Surge rule sets in every mode, `.srs` and `.mrs`) one at a time.

No filesystem or network access is required in core APIs.

## API

- `parseListText(listName, content)`
- `parseListsFromText(record)`
- `resolveAllLists(parsed)`
- `resolveOneList(parsed, listName)`
- `transpileRegexToSurge(pattern, mode)`
- `emitSurgeRuleset(resolvedList, options)`
- `buildResolvedListsFromText(record)`
- `describeLists(resolved, parsed, sources)`
- `buildSnapshot(sources)`
- `encodeSingBoxRuleSet(entries)`, `encodeMihomoDomainSet(entries)`

## Regex Modes

- `strict`: only lossless conversion is allowed.
- `balanced`: prioritizes avoiding false matches and allows omissions in heuristic conversion.
- `full`: balanced behavior plus permissive fallback for hard regex cases.

Every emit call returns `report` with counts and itemized widened/unsupported entries.

## Tests

`pnpm test` uses offline fixtures. The optional corpus audit requires local inputs:

```sh
REGEX_CORPUS_DLC_DATA_DIR=/path/to/dlc/data \
REGEX_CORPUS_TRANCO_CSV=/path/to/top-1m.csv \
pnpm --filter @surge-geosite/core test:corpus
```

The upstream equivalence audit resolves a release's `data/` directory and compares every list,
entry by entry and in order, with the `dlc.dat_plain.yml` asset published by the same release:

```sh
UPSTREAM_CORPUS_DATA_DIR=/path/to/release/data \
UPSTREAM_CORPUS_PLAIN_YAML=/path/to/dlc.dat_plain.yml \
pnpm --filter @surge-geosite/core exec vitest run --config vitest.corpus.config.ts test/upstream-equivalence.corpus.ts
```

`scripts/verify-formats` checks the `.srs` and `.mrs` encoders against the upstream Go writers,
readers and matchers (sing-box, mihomo), list by list: payloads must be byte-identical, decoded
sets must match the sing-geosite and meta-rules-converter mappings, and sampled hostnames must match
the same way as v2fly semantics. It needs Go:

```sh
pnpm --filter @surge-geosite/core build
node scripts/verify-formats/verify.mjs --data-dir /path/to/release/data
```
