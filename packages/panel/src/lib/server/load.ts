import { error } from '@sveltejs/kit';

import { ApiUnavailableError } from '#lib/server/api.ts';

/** Turns API outages into a 503 page instead of an internal error. */
export async function orUnavailable<T>(work: Promise<T>): Promise<T> {
	try {
		return await work;
	} catch (cause) {
		if (cause instanceof ApiUnavailableError) error(503, 'geosite data unavailable');
		throw cause;
	}
}
