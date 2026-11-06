# @surge-geosite/store

Versioned snapshot storage shared by the worker and the CLI.

## Layout

```text
state/latest.json                  { current, previous, checkedAt }; switched with conditional writes
versions/<tag>/source.tar.gz       upstream source archive of the release
versions/<tag>/<pack>.pack         payloads of one kind, concatenated
versions/<tag>/<pack>.idx.json     key → [offset, length, content hash] into the pack
versions/<tag>/manifest.json       release summary and every list's counts; written last
```

Packs:

- `surge`: Surge rule sets, keyed `<mode>/<list>` and `<mode>/<list>@<tag>`
- `srs`, `mrs`: sing-box and mihomo binary rule sets, keyed `<list>` and `<list>@<tag>`
- `lists`: list details (description, inclusions, tags, entry origins, per-format counts), keyed `<list>`

Surge index entries also carry `[preview length, preview hash, total rules]` after the full
artifact's hash. The preview ends at the byte boundary after the first 200 newline-terminated
rules. It shares the full artifact's pack bytes; serving a preview requires only that prefix.
Manifest schema 2 identifies builds with this index data.

Readers load a build's manifest and indexes once and read payloads with ranged gets. Content
hashes stay stable across versions while the bytes do not change, so they double as HTTP ETags.
A missing build or an older artifact schema is rebuilt by the scheduled refresh. The published
reference carries `builtAt`, so readers discard cached indexes when the same tag is rebuilt.

## Lifecycle

1. `buildVersion` turns a release archive into the files of a version.
2. `writeVersion` writes them, manifest last.
3. `switchLatest` makes the version current and keeps the previous one for fallback. The write is
   conditional on the state read before the build, so concurrent builders cannot overwrite each other.
4. `collectGarbage` deletes objects of every other version once they are old enough not to belong
   to a build in progress.

Storage goes through `ObjectStore`, implemented for R2 (`R2ObjectStore`), memory
(`MemoryObjectStore`) and the local file system (`FsObjectStore`, from `@surge-geosite/store/fs`).
Compression goes through `Codecs`: gzip and deflate come from the Compression Streams API, and the
host provides zstd.
