import type { Handle } from '@sveltejs/kit/hooks';

import { htmlLang, parseLang } from '#lib/i18n.ts';
import { site } from '#lib/server/api.ts';
import { parseTheme } from '#lib/theme.ts';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.lang = parseLang(event.cookies.get('lang'));
	event.locals.theme = parseTheme(event.cookies.get('theme'));
	const theme = event.locals.theme;
	const response = await resolve(event, {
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
