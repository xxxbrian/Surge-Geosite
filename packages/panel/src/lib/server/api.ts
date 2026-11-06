import { env } from 'cloudflare:workers';
import type { ListDetail, Manifest } from '@surge-geosite/store';

import { listId, type Mode } from '#lib/geosite.ts';

// The host is ignored by service bindings; only the path reaches the API worker.
const API_ORIGIN = 'https://geosite.internal';

export class ApiUnavailableError extends Error {
	constructor(status: number) {
		super(`geosite API answered ${status}`);
		this.name = 'ApiUnavailableError';
	}
}

export interface Site {
	origin: string;
	noindex: boolean;
}

export function site(): Site {
	return { origin: env.SITE_ORIGIN.replace(/\/+$/, ''), noindex: env.NOINDEX === '1' };
}

export function callApi(path: string, init: RequestInit = {}): Promise<Response> {
	return env.GEOSITE_API.fetch(`${API_ORIGIN}${path}`, init);
}

interface ManifestCache {
	etag: string;
	manifest: Manifest;
	checkedAt: string | null;
}

// The manifest changes once per upstream release; revalidating with its ETag costs
// the API worker a 304 instead of re-sending ~200 KB of JSON on every render.
let manifestCache: ManifestCache | null = null;

export async function getManifest(): Promise<{ manifest: Manifest; checkedAt: string | null }> {
	const cached = manifestCache;
	const response = await callApi('/geosite-meta', cached ? { headers: { 'if-none-match': cached.etag } } : {});
	if (response.status === 304 && cached) return cached;
	if (!response.ok) throw new ApiUnavailableError(response.status);
	const manifest = (await response.json()) as Manifest;
	const next = { etag: response.headers.get('etag') ?? '', manifest, checkedAt: response.headers.get('x-checked-at') };
	if (next.etag) manifestCache = next;
	return next;
}

export async function getDetail(name: string): Promise<ListDetail | null> {
	const response = await callApi(`/geosite-meta/${encodeURIComponent(name)}`);
	if (response.status === 404) return null;
	if (!response.ok) throw new ApiUnavailableError(response.status);
	return (await response.json()) as ListDetail;
}

export async function getRules(mode: Mode, name: string, tag: string | null): Promise<string> {
	const response = await callApi(`/geosite/${mode}/${encodeURIComponent(listId(name, tag))}`);
	if (!response.ok) throw new ApiUnavailableError(response.status);
	return response.text();
}

/** Test hook: forget the remembered manifest. */
export function resetApiCache(): void {
	manifestCache = null;
}
