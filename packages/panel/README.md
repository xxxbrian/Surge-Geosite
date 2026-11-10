# @surge-geosite/panel

The website at `surge.bojin.co`, built with SvelteKit 3 on Cloudflare Workers.

## Pages

- `/`: every list, grouped by initial, as plain links, with a one-line usage reference.
  `?q=` hides lists whose names do not contain the query (served with `x-robots-tag: noindex, follow`).
- `/about`: the guide, with client configuration, modes, regex conversion, updates, metadata and the
  data license.
- `/view/<list>`: one page per list: description, mode and tag switches, copyable Surge, sing-box and
  mihomo URLs, a preview of the first 200 rules, rule origins and inclusions.
  `?mode=` and `?tag=` select what the page shows. Origins show their total and the first 12
  by default; `?sources=all` expands the complete list on demand and can be collapsed again.
  These links carry `rel="nofollow"`, retain mode and tag selections, and work without JavaScript.
  Filtered views send `x-robots-tag: noindex, follow` and omit the canonical link; unfiltered pages
  have canonical URL `/view/<list>`. Direct origins are shown even when there is only one.
- `/sitemap.xml` (ETag-revalidated, pointing to `/view/<list>`), `/robots.txt`, `/llms.txt`.
- Legacy `/<list>`, `/view`, `/zh` and `/en` URLs permanently redirect to their canonical destinations,
  retaining query parameters (`/<list>` returns `404` for unknown names).

Pages use SvelteKit's default server rendering and client hydration. The initial HTML contains the
full directory, rule previews and metadata. Svelte components handle live search and copying;
mode and tag links use client navigation to rerun the server loader and update the page together.
Search uses shallow navigation because the full directory is already loaded. Links and forms also
work without JavaScript.

The interface language comes from the `lang` cookie (`zh` by default, `en`); the theme comes from
the `theme` cookie (`light` or `dark`; the system preference otherwise). The header submits to the
named `lang` and `theme` form actions at `/settings`, enhanced with `$app/forms`. The actions write
HttpOnly cookies and redirect to the current page. The enhanced theme form updates the palette
immediately, saves without reloading page data, and restores the previous palette on failure.
URLs carry neither preference. Links preload route code on hover; mode and tag controls preload
data on tap.

## Data

Pages read the API worker through the `GEOSITE_API` service binding: `/geosite-meta` for the
manifest (revalidated with its ETag), and `/geosite-meta/page/<mode>/<list[@tag]>` for a list page.
The page response contains only the displayed metadata, the source total and first 12 sources
(or all sources when explicitly requested), related lists and
a preview read from the first 200 rules' byte range. All of it belongs to one published version.
In production the API worker's route owns `/geosite*`; during development the panel forwards those
paths to the binding.

Responses carry `Cache-Control: public, max-age=60, s-maxage=300` and `Vary: Cookie`, and Workers
Caching keeps them at the edge.

## Configuration

`wrangler.toml` defines production (route `surge.bojin.co/*`) and an optional `staging`
environment (custom domain `v3.surge.bojin.co`, bound to `surge-geosite-staging`, with `NOINDEX=1`
adding `x-robots-tag: noindex` and a disallowing `robots.txt`). The staging Workers are not kept
running; deploying the API and panel with `--env staging` recreates them.
`SITE_ORIGIN` sets canonical and rule URLs.

## Scripts

- `pnpm dev`: development server with emulated bindings
- `pnpm test`: unit tests, type check and build
- `pnpm test:browser`: the built panel and the bundled API worker in local workerd, checked over
  HTTP and in Chromium (`SCREENSHOT_DIR=…` keeps screenshots)
- `pnpm cf:deploy`, `pnpm cf:deploy:staging`
