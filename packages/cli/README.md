# @surge-geosite/cli

Builds and inspects versions locally, in the same layout the worker keeps in R2
(`state/latest.json`, `versions/<tag>/…`; see `@surge-geosite/store`).

## Commands

```sh
# From a domain-list-community data directory (tag defaults to "local")
surge-geosite build --data-dir ./domain-list-community/data [--tag <tag>] [--out-dir out]

# From an upstream release source archive (tag taken from its root directory)
surge-geosite build --archive domain-list-community-<tag>.tar.gz [--out-dir out]

surge-geosite show manifest
surge-geosite show list google
surge-geosite show surge google@cn --mode strict
surge-geosite show srs google > google.srs
surge-geosite show mrs google > google.mrs
```

`build` makes the new version current and keeps the previous one, like the worker. `show` reads the
current version unless `--tag` is given.
