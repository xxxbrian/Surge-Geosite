import { error, redirect } from '@sveltejs/kit';

import { viewPath } from '#lib/geosite.ts';
import { getManifest } from '#lib/server/api.ts';
import { orUnavailable } from '#lib/server/load.ts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, setHeaders }) => {
	const { manifest } = await orUnavailable(getManifest());
	if (!manifest.lists.some((list) => list.name === params.name)) {
		error(404, `list not found: ${params.name}`);
	}
	setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=86400' });
	redirect(308, `${viewPath(params.name)}${url.search}`);
};
