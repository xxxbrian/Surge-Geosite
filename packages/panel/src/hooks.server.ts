import type { Handle } from '@sveltejs/kit/hooks';

import { htmlLang, parseLang } from '#lib/i18n.ts';
import { site } from '#lib/server/api.ts';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.lang = parseLang(event.cookies.get('lang'));
	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%lang%', htmlLang(event.locals.lang))
	});
	if (site().noindex) response.headers.set('x-robots-tag', 'noindex');
	return response;
};
