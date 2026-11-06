import { error } from '@sveltejs/kit';

import { DEFAULT_MODE, firstLines, isMode, PREVIEW_LINES, ruleSetLine } from '#lib/geosite.ts';
import { listMeta } from '#lib/seo.ts';
import { getDetail, getManifest, getRules, site } from '#lib/server/api.ts';
import { PAGE_HEADERS } from '#lib/server/http.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	const [detail, { manifest, checkedAt }] = await orUnavailable(Promise.all([getDetail(params.name), getManifest()]));
	if (!detail) error(404, `list not found: ${params.name}`);
	setHeaders(PAGE_HEADERS);

	// ?mode= and ?tag= keep the page usable without JavaScript; the canonical URL stays bare.
	const requestedMode = url.searchParams.get('mode');
	const mode = isMode(requestedMode) ? requestedMode : DEFAULT_MODE;
	const requestedTag = url.searchParams.get('tag');
	const tag = detail.tags.some((item) => item.name === requestedTag) ? requestedTag : null;
	const preview = firstLines(await orUnavailable(getRules(mode, detail.name, tag)), PREVIEW_LINES);

	const counts = new Map(manifest.lists.map((list) => [list.name, list.rules.balanced]));
	const related = (names: string[]) => names.map((name) => ({ name, rules: counts.get(name) ?? null }));
	const { origin } = site();

	return {
		meta: listMeta(locals.lang, origin, detail),
		detail,
		mode,
		tag,
		line: ruleSetLine(origin, mode, detail.name, tag),
		preview,
		includes: related(detail.includes.map((item) => item.name)),
		includedBy: related(detail.includedBy),
		checkedAt
	};
};
