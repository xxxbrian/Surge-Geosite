import { error } from '@sveltejs/kit';

import { DEFAULT_MODE, isMode } from '#lib/geosite.ts';
import { listMeta } from '#lib/seo.ts';
import { getListPage, site } from '#lib/server/api.ts';
import { PAGE_HEADERS } from '#lib/server/http.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	const requestedMode = url.searchParams.get('mode');
	const mode = isMode(requestedMode) ? requestedMode : DEFAULT_MODE;
	const requestedTag = url.searchParams.get('tag');
	const tag = requestedTag && /^[a-z0-9!-]+$/.test(requestedTag) ? requestedTag : null;
	const allSources = url.searchParams.get('sources') === 'all';
	const result = await orUnavailable(getListPage(mode, params.name, tag, allSources));
	if (!result) error(404, `list not found: ${params.name}`);
	const filtered = url.searchParams.has('mode') || url.searchParams.has('tag') || url.searchParams.has('sources');
	setHeaders(filtered ? { ...PAGE_HEADERS, 'x-robots-tag': 'noindex, follow' } : PAGE_HEADERS);
	return {
		meta: listMeta(locals.lang, site().origin, result, { indexed: !filtered }),
		detail: result.detail,
		allSources,
		mode: result.mode,
		tag: result.filter,
		preview: result.preview,
		includes: result.includes,
		includedBy: result.includedBy
	};
};
