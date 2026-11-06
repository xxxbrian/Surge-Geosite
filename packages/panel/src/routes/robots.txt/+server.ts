import { site } from '#lib/server/api.ts';

import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	const { origin, noindex } = site();
	const body = noindex ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`;
	return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
};
