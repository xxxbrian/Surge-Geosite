import { aboutMeta } from '#lib/seo.ts';
import { getManifest, site } from '#lib/server/api.ts';
import { PAGE_HEADERS } from '#lib/server/http.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	const { manifest } = await orUnavailable(getManifest());
	setHeaders(PAGE_HEADERS);
	return { meta: aboutMeta(locals.lang, site().origin, manifest), stats: manifest.stats, tag: manifest.tag };
};
