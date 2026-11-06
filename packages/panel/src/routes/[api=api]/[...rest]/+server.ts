import { callApi } from '#lib/server/api.ts';

import type { RequestHandler } from './$types';

// In production the API worker's route takes these paths before the panel sees them.
// During development the panel forwards them, so the page script can load previews.
const forward: RequestHandler = async ({ request, url }) => {
	const headers = new Headers();
	const ifNoneMatch = request.headers.get('if-none-match');
	if (ifNoneMatch) headers.set('if-none-match', ifNoneMatch);
	const response = await callApi(`${url.pathname}${url.search}`, { method: request.method, headers });
	return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers: response.headers });
};

export const GET = forward;
export const HEAD = forward;
