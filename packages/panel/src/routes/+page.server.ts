import { groupByInitial } from '#lib/geosite.ts';
import { homeMeta } from '#lib/seo.ts';
import { getManifest, site } from '#lib/server/api.ts';
import { PAGE_HEADERS } from '#lib/server/http.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { manifest } = await orUnavailable(getManifest());
	setHeaders(PAGE_HEADERS);
	const query = (url.searchParams.get('q') ?? '').trim().toLowerCase();
	// Every list is rendered; a query only hides the others, so the page script can widen it again.
	const lists = manifest.lists.map((list) => ({ name: list.name, rules: list.rules.balanced, match: list.name.includes(query) }));
	const groups = groupByInitial(lists).map((group) => ({ ...group, match: group.items.some((list) => list.match) }));
	return {
		meta: homeMeta(locals.lang, site().origin, manifest),
		tag: manifest.tag,
		stats: manifest.stats,
		query,
		groups,
		matches: lists.filter((list) => list.match).length
	};
};
