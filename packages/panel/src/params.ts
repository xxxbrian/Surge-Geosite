import { defineParams } from '@sveltejs/kit/params';

/** Paths the API worker owns in production; the panel only proxies them during development. */
export const API_PREFIXES = new Set(['geosite', 'geosite-srs', 'geosite-mrs', 'geosite-meta']);
const LIST_NAME = /^[a-z0-9!-]+$/;
// Leave legacy language entries to the server hook, including their trailing-slash variants.
const RESERVED_NAMES = new Set([...API_PREFIXES, 'zh', 'en']);

export const params = defineParams({
	list: (param) => (LIST_NAME.test(param) && !RESERVED_NAMES.has(param) ? param : undefined),
	api: (param) => (API_PREFIXES.has(param) ? param : undefined)
});
