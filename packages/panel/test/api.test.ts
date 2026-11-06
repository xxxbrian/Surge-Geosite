import { env } from 'cloudflare:workers';
import { beforeEach, expect, test } from 'vitest';

import { ApiUnavailableError, getManifest, resetApiCache, site } from '../src/lib/server/api.ts';

const manifest = { schema: 1, tag: 'v1', builtAt: '2026-01-01T00:00:00.000Z', stats: {}, lists: [] };
let requests: Array<string | null>;

beforeEach(() => {
	resetApiCache();
	requests = [];
});

test('revalidates the remembered manifest with its ETag', async () => {
	env.GEOSITE_API.fetch = async (_input, init) => {
		const etag = new Headers(init?.headers).get('if-none-match');
		requests.push(etag);
		return etag === '"manifest-v1"'
			? new Response(null, { status: 304 })
			: Response.json(manifest, { headers: { etag: '"manifest-v1"', 'x-checked-at': '2026-01-01T00:01:00.000Z' } });
	};
	const first = await getManifest();
	const second = await getManifest();
	expect(requests).toEqual([null, '"manifest-v1"']);
	expect(second.manifest).toBe(first.manifest);
	expect(second.checkedAt).toBe('2026-01-01T00:01:00.000Z');
});

test('reports an unavailable API', async () => {
	env.GEOSITE_API.fetch = async () => new Response('not ready', { status: 503 });
	await expect(getManifest()).rejects.toBeInstanceOf(ApiUnavailableError);
});

test('normalizes the configured origin', () => {
	expect(site()).toEqual({ origin: 'https://surge.test', noindex: false });
});
