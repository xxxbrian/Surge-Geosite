import { fileURLToPath } from 'node:url';
import type { RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { ListPageData, Manifest } from '@surge-geosite/store';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { unstable_readConfig } from 'wrangler';

import { handle } from '../src/hooks.server.ts';
import { resetApiCache, site } from '../src/lib/server/api.ts';
import { load as homeLoad } from '../src/routes/+page.server.ts';
import { load as aboutLoad } from '../src/routes/about/+page.server.ts';
import { load as legacyListLoad } from '../src/routes/[name=list]/+page.server.ts';
import { load as viewIndexLoad } from '../src/routes/view/+page.server.ts';
import { load as listLoad } from '../src/routes/view/[name=list]/+page.server.ts';
import { GET as proxyGet, HEAD as proxyHead } from '../src/routes/[api=api]/[...rest]/+server.ts';
import { GET as robotsGet } from '../src/routes/robots.txt/+server.ts';
import { GET as sitemapGet } from '../src/routes/sitemap.xml/+server.ts';

const originalSite = { SITE_ORIGIN: env.SITE_ORIGIN, NOINDEX: env.NOINDEX };
const configPath = fileURLToPath(new URL('../wrangler.toml', import.meta.url));
const counts = { strict: 1, balanced: 1, full: 1 };
const manifest: Manifest = {
	schema: 2,
	tag: '20261104112839',
	builtAt: '2026-11-04T11:28:39.000Z',
	stats: { lists: 2, entries: 2, artifacts: 6, rules: counts },
	lists: ['apple', 'google'].map((name) => ({ name, tags: [], entries: 1, rules: counts, includes: 0, includedBy: 0 }))
};
const listPage: ListPageData = {
	detail: {
		name: 'google', description: null, tag: manifest.tag, tags: [], rules: counts,
		filters: {}, sources: [{ name: 'google', entries: 1 }], sourcesTotal: 1, mrsDropped: 0
	},
	mode: 'balanced',
	filter: null,
	preview: { lines: ['DOMAIN-SUFFIX,google.com'], total: 1 },
	includes: [],
	includedBy: []
};

// Only the fields used by these hooks, loaders, and handlers are needed here.
function requestEvent(path: string, method = 'GET', requestHeaders?: HeadersInit, name = 'google') {
	const url = new URL(path, 'https://untrusted-request.test');
	const headers = new Headers();
	const event = {
		url,
		request: new Request(url, { method, headers: requestHeaders }),
		cookies: { get: () => undefined },
		locals: { lang: 'en', theme: null },
		params: { name },
		setHeaders(values: Record<string, string>) {
			for (const [key, value] of Object.entries(values)) headers.set(key, value);
		}
	} as unknown as RequestEvent;
	return { event, headers };
}

type PageEvent = Parameters<typeof homeLoad>[0] & Parameters<typeof aboutLoad>[0] & Parameters<typeof listLoad>[0];

beforeEach(() => {
	resetApiCache();
	vi.spyOn(env.GEOSITE_API, 'fetch').mockImplementation(async (input) => {
		const path = new URL(String(input)).pathname;
		const headers = { 'x-robots-tag': 'noindex', etag: '"indexing-fixture"' };
		if (path === '/geosite-meta') return Response.json(manifest, { headers });
		if (path === '/geosite-meta/page/balanced/google') return Response.json(listPage, { headers });
		if (path === '/geosite-meta/page/balanced/google%40cn') return Response.json({ ...listPage, filter: 'cn' }, { headers });
		return new Response('DOMAIN-SUFFIX,google.com\n', { headers });
	});
});

afterEach(() => {
	Object.assign(env, originalSite);
	resetApiCache();
	vi.restoreAllMocks();
});

describe.each([
	{ deployment: 'production', environment: undefined, origin: 'https://surge.bojin.co', noindex: false },
	{ deployment: 'staging', environment: 'staging', origin: 'https://v3.surge.bojin.co', noindex: true }
])('$deployment indexing', ({ environment, origin, noindex }) => {
	beforeEach(() => {
		const config = unstable_readConfig({ config: configPath, env: environment }, { hideWarnings: true });
		Object.assign(env, { SITE_ORIGIN: config.vars.SITE_ORIGIN, NOINDEX: config.vars.NOINDEX });
	});

	test('uses the deployment origin and explicit indexing setting', () => {
		expect(site()).toEqual({ origin, noindex });
	});

	test.each([
		{ path: '/', canonical: '/', load: homeLoad },
		{ path: '/about', canonical: '/about', load: aboutLoad },
		{ path: '/view/google', canonical: '/view/google', load: listLoad }
	])('applies indexing to a canonical page at $path without leaking API headers', async ({ path, canonical, load }) => {
		const { event, headers } = requestEvent(path);
		const response = await handle({
			event,
			resolve: async () => {
				const page = await load(event as PageEvent);
				expect(page?.meta.canonical).toBe(`${origin}${canonical}`);
				expect(page?.meta.url).toBe(`${origin}${canonical}`);
				expect(JSON.stringify(page?.meta.jsonLd)).not.toContain('untrusted-request.test');
				return new Response('page', { headers });
			}
		});
		expect(response.status).toBe(200);
		expect(response.headers.get('x-robots-tag')).toBe(noindex ? 'noindex' : null);
		expect(response.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=300, stale-while-revalidate=60');
		expect(env.GEOSITE_API.fetch).toHaveBeenCalled();
	});

	test.each([
		{ path: '/?q=google', url: '/', load: homeLoad },
		{ path: '/view/google?mode=balanced&tag=cn', url: '/view/google', load: listLoad },
		{ path: '/view/google?sources=all', url: '/view/google', load: listLoad }
	])('marks parameterized view $path as noindex, follow and omits canonical', async ({ path, url, load }) => {
		const { event, headers } = requestEvent(path);
		const response = await handle({
			event,
			resolve: async () => {
				const page = await load(event as PageEvent);
				expect(page?.meta.canonical).toBeNull();
				expect(page?.meta.url).toBe(`${origin}${url}`);
				return new Response('page', { headers });
			}
		});
		expect(response.status).toBe(200);
		expect(response.headers.get('x-robots-tag')).toBe(noindex ? 'noindex' : 'noindex, follow');
	});

	test('permanently redirects legacy list URLs to /view/{name} and 404s unknown names', async () => {
		const { event } = requestEvent('/google?mode=strict&tag=cn', 'GET', undefined, 'google');
		await expect(legacyListLoad(event as Parameters<typeof legacyListLoad>[0])).rejects.toMatchObject({
			status: 308,
			location: '/view/google?mode=strict&tag=cn'
		});

		const missing = requestEvent('/unknown-list', 'GET', undefined, 'unknown-list');
		await expect(legacyListLoad(missing.event as Parameters<typeof legacyListLoad>[0])).rejects.toMatchObject({
			status: 404
		});

		const viewRoot = requestEvent('/view');
		expect(() => viewIndexLoad(viewRoot.event as Parameters<typeof viewIndexLoad>[0])).toThrowError(
			expect.objectContaining({ status: 308, location: '/' })
		);
	});

	test.each(['/zh', '/en', '/zh/', '/en/'])('permanently redirects legacy language URL %s to the shared home', async (path) => {
		const { event } = requestEvent(`${path}?q=google`);
		const resolve = vi.fn();
		const response = await handle({ event, resolve });
		expect(response.status).toBe(308);
		expect(response.headers.get('location')).toBe('/?q=google');
		expect(response.headers.get('x-robots-tag')).toBe(noindex ? 'noindex' : null);
		expect(resolve).not.toHaveBeenCalled();
	});

	test('serves the deployment robots policy and production sitemap URL', async () => {
		const { event } = requestEvent('/robots.txt');
		const response = await handle({ event, resolve: async () => robotsGet(event as Parameters<typeof robotsGet>[0]) });
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
		expect(response.headers.get('x-robots-tag')).toBe(noindex ? 'noindex' : null);
		expect(await response.text()).toBe(noindex
			? 'User-agent: *\nDisallow: /\n'
			: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
	});

	test('builds sitemap entries under /view with ETag support and adds only staging noindex', async () => {
		const { event } = requestEvent('/sitemap.xml');
		const response = await handle({ event, resolve: async () => sitemapGet(event as Parameters<typeof sitemapGet>[0]) });
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
		expect(response.headers.get('cache-control')).toContain('s-maxage=3600');
		expect(response.headers.get('etag')).toBe(`"sitemap-${manifest.tag}"`);
		expect(response.headers.get('x-robots-tag')).toBe(noindex ? 'noindex' : null);
		const body = await response.text();
		expect([...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])).toEqual([
			`${origin}/`, `${origin}/about`, `${origin}/view/apple`, `${origin}/view/google`
		]);
		expect(body).not.toContain('untrusted-request.test');

		const cached = requestEvent('/sitemap.xml', 'GET', { 'if-none-match': `"sitemap-${manifest.tag}"` });
		const notModified = await handle({ event: cached.event, resolve: async () => sitemapGet(cached.event as Parameters<typeof sitemapGet>[0]) });
		expect(notModified.status).toBe(304);
	});

	test.each([
		{ method: 'GET', handler: proxyGet },
		{ method: 'HEAD', handler: proxyHead }
	])('preserves the API noindex directive when forwarding $method downloads', async ({ method, handler }) => {
		const { event } = requestEvent('/geosite/google?preview=1', method);
		const response = await handle({ event, resolve: async () => handler(event as Parameters<typeof handler>[0]) });
		expect(response.status).toBe(200);
		expect(response.headers.get('x-robots-tag')).toBe('noindex');
		expect(await response.text()).toBe(method === 'HEAD' ? '' : 'DOMAIN-SUFFIX,google.com\n');
		expect(env.GEOSITE_API.fetch).toHaveBeenCalledWith('https://geosite.internal/geosite/google?preview=1', {
			method, headers: expect.any(Headers)
		});
	});
});
