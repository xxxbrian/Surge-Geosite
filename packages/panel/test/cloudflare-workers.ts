// Stand-in for the `cloudflare:workers` module in unit tests.
export const env = {
	SITE_ORIGIN: 'https://surge.test/',
	NOINDEX: '',
	GEOSITE_API: { fetch: async (_input: string, _init?: RequestInit): Promise<Response> => new Response(null, { status: 503 }) }
};
