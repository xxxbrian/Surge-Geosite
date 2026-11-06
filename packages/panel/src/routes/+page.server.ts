import { groupByInitial } from '#lib/geosite.ts';
import { homeMeta } from '#lib/seo.ts';
import { getManifest, site } from '#lib/server/api.ts';
import { PAGE_HEADERS } from '#lib/server/http.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	const { manifest } = await orUnavailable(getManifest());
	setHeaders(PAGE_HEADERS);
	const lists = manifest.lists.map((list) => ({ name: list.name, rules: list.rules.balanced }));
	return {
		meta: homeMeta(locals.lang, site().origin, manifest),
		tag: manifest.tag,
		stats: manifest.stats,
		groups: groupByInitial(lists)
	};
};
