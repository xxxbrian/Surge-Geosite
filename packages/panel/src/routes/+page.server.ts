import { groupByInitial } from '#lib/geosite.ts';
import { homeMeta } from '#lib/seo.ts';
import { getManifest, site } from '#lib/server/api.ts';
import { PAGE_HEADERS } from '#lib/server/http.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { manifest } = await orUnavailable(getManifest());
	const filtered = url.searchParams.has('q');
	setHeaders(filtered ? { ...PAGE_HEADERS, 'x-robots-tag': 'noindex, follow' } : PAGE_HEADERS);
	const lists = manifest.lists.map((list) => ({ name: list.name, rules: list.rules.balanced }));
	return {
		meta: homeMeta(locals.lang, site().origin, manifest, { indexed: !filtered }),
		tag: manifest.tag,
		stats: manifest.stats,
		groups: groupByInitial(lists)
	};
};
