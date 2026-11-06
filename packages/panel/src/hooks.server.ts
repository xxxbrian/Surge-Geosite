import type { Handle } from '@sveltejs/kit/hooks';

import { htmlLang, parseLang } from '#lib/i18n.ts';
import { site } from '#lib/server/api.ts';
import { parseTheme } from '#lib/theme.ts';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.lang = parseLang(event.cookies.get('lang'));
	event.locals.theme = parseTheme(event.cookies.get('theme'));
	const theme = event.locals.theme;
	// Preserve existing entry URLs while consolidating both languages on the shared home.
	const response = /^\/(?:zh|en)\/?$/.test(event.url.pathname)
		? new Response(null, { status: 308, headers: { location: `/${event.url.search}`, 'cache-control': 'public, max-age=86400' } })
		: await resolve(event, {
			transformPageChunk: ({ html }) =>
				html.replace('%lang%', htmlLang(event.locals.lang)).replace('%theme%', theme ? ` data-theme="${theme}"` : '')
		});
	if (site().noindex) response.headers.set('x-robots-tag', 'noindex');
	// Errors must not linger at the edge: a 503 clears once data is ready, a 404 once a list appears.
	if (response.status >= 400 && !response.headers.has('cache-control')) {
		response.headers.set('cache-control', response.status >= 500 ? 'no-store' : 'public, max-age=60');
	}
	return response;
};
