import { viewPath } from '#lib/geosite.ts';
import { getManifest, site } from '#lib/server/api.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request }) => {
	const { origin } = site();
	const { manifest } = await orUnavailable(getManifest());
	const etag = `"sitemap-${manifest.tag}"`;
	const headers = {
		'content-type': 'application/xml; charset=utf-8',
		'cache-control': 'public, max-age=3600, s-maxage=3600',
		etag
	};
	if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) {
		return new Response(null, { status: 304, headers });
	}
	const urls = [`${origin}/`, `${origin}/about`, ...manifest.lists.map((list) => `${origin}${viewPath(list.name)}`)];
	const body =
		'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>\n`).join('') +
		'</urlset>\n';
	return new Response(body, { headers });
};

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
	if (!header) return false;
	const target = stripWeak(etag);
	return header.split(',').some((candidate) => {
		const value = candidate.trim();
		return value === '*' || stripWeak(value) === target;
	});
}

function stripWeak(value: string): string {
	return value.startsWith('W/') ? value.slice(2) : value;
}

function escapeXml(value: string): string {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
