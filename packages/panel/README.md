# @surge-geosite/panel

The website at `surge.bojin.co`, built with SvelteKit 3 on Cloudflare Workers.

## Pages

- `/`: every list, grouped by initial, as plain links, with a one-line usage reference.
  `?q=` hides lists whose names do not contain the query.
- `/about`: the guide, with client configuration, modes, regex conversion, updates, metadata and the
  data license.
- `/<list>`: one page per list: description, mode and tag switches, copyable Surge, sing-box and
  mihomo URLs, a preview of the first 200 rules, rule origins and inclusions.
  `?mode=` and `?tag=` select what the page shows; the canonical URL is always `/<list>`.
- `/sitemap.xml`, `/robots.txt`, `/llms.txt`.

Pages render on the server only (`csr = false`); no framework code ships to the browser.
`static/enhance.js` adds live search, copying and in-place mode and tag switches, and every one of
those also works without it through plain links and forms.

The interface language comes from the `lang` cookie (`zh` by default, `en`), set by the switch in
the header through `POST /settings/lang`. The theme comes from the `theme` cookie (`light` or
`dark`; the system preference otherwise), set by the header toggle through `POST /settings/theme`
or in place by the page script. URLs carry neither.

## Data

Pages read the API worker through the `GEOSITE_API` service binding: `/geosite-meta` for the
manifest (revalidated with its ETag), `/geosite-meta/<list>` for details and `/geosite/<mode>/<list>`
for previews. In production the API worker's route owns `/geosite*`; during development the panel
forwards those paths to the binding.

Responses carry `Cache-Control: public, max-age=60, s-maxage=300` and `Vary: Cookie`, and Workers
Caching keeps them at the edge.

## Configuration

`wrangler.toml` defines production (route `surge.bojin.co/*`) and `staging` (custom domain
`v3.surge.bojin.co`, bound to `surge-geosite-staging`, with `NOINDEX=1` adding `x-robots-tag: noindex`
and a disallowing `robots.txt`). `SITE_ORIGIN` sets canonical and rule URLs.

## Scripts

- `pnpm dev`: development server with emulated bindings
- `pnpm test`: unit tests, type check and build
- `pnpm test:browser`: the built panel and the bundled API worker in local workerd, checked over
  HTTP and in Chromium (`SCREENSHOT_DIR=…` keeps screenshots)
- `pnpm cf:deploy`, `pnpm cf:deploy:staging`
