// Runs the bundled API worker and the built panel together in local workerd, joined by
// the GEOSITE_API service binding, with a mocked upstream release. Build the panel first.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const require = createRequire(import.meta.url);
const wranglerPackage = require.resolve('wrangler/package.json');
const wranglerBin = path.join(path.dirname(wranglerPackage), 'bin/wrangler.js');
const { Miniflare, Response: MiniflareResponse } = createRequire(wranglerPackage)('miniflare');
const run = promisify(execFile);
const panelDir = fileURLToPath(new URL('..', import.meta.url));
const workerDir = fileURLToPath(new URL('../../worker', import.meta.url));
const { makeArchive } = await import(new URL('../../store/dist/testing.js', import.meta.url).href);

export const TAG = '20261104112839';
export const ORIGIN = 'https://surge.test';

export const LISTS = {
	google: [
		'# List of all domains being operated by Google Inc.',
		'include:youtube',
		'google.com',
		'google.cn @cn',
		'googleadservices.com @ads',
		...Array.from({ length: 240 }, (_, index) => `g${String(index).padStart(3, '0')}.example`)
	].join('\n'),
	youtube: 'youtube.com\nytimg.com\nregexp:^yt[0-9]+\\.example\\.com$\n',
	'category-ads-all': 'include:google @ads\n',
	'0x0': '0x0.st\n',
	netflix: 'netflix.com\nnflxvideo.net\n'
};

async function bundle(cwd, outdir) {
	await run(process.execPath, [wranglerBin, 'deploy', '--dry-run', '--outdir', outdir], {
		cwd,
		timeout: 120_000,
		env: { ...process.env, CI: 'true', WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false', WRANGLER_SEND_ERROR_REPORTS: 'false' }
	});
	const modules = {};
	for (const file of await readdir(outdir)) {
		if (file.endsWith('.js')) modules[file] = { type: 'esm', contents: await readFile(path.join(outdir, file), 'utf8') };
		if (file.endsWith('.wasm')) modules[file] = { type: 'wasm', contents: await readFile(path.join(outdir, file)) };
	}
	// Wrangler names the entry after the configured `main` file.
	const mainModule = ['index.js', '_worker.js'].find((file) => file in modules);
	return { mainModule, modulesRoot: outdir, modules };
}

/**
 * @param {{ noindex?: boolean, origin?: string, archive?: Uint8Array }} options
 *   `archive` replaces the fixture lists with a real upstream source archive.
 */
export async function startStack({ noindex = false, origin = ORIGIN, archive } = {}) {
	const output = await mkdtemp(path.join(tmpdir(), 'geosite-panel-stack-'));
	const [api, panel] = await Promise.all([bundle(workerDir, path.join(output, 'api')), bundle(panelDir, path.join(output, 'panel'))]);

	const runtime = new Miniflare({
		telemetry: { enabled: false },
		workers: [
			{
				config: {
					name: 'surge-geosite-panel',
					compatibilityDate: '2026-11-05',
					manifest: panel,
					assets: { directory: path.join(panelDir, '.svelte-kit/cloudflare'), hasUserWorker: true },
					env: {
						ASSETS: { type: 'assets' },
						GEOSITE_API: { type: 'worker', worker: 'surge-geosite' },
						SITE_ORIGIN: { type: 'text', value: origin },
						NOINDEX: { type: 'text', value: noindex ? '1' : '' }
					}
				}
			},
			{
				config: {
					name: 'surge-geosite',
					compatibilityDate: '2026-11-05',
					manifest: api,
					env: {
						GEOSITE_BUCKET: { type: 'r2', name: 'stack-bucket' },
						UPSTREAM_RELEASE_URL: { type: 'text', value: 'https://upstream.test/releases/latest' },
						UPSTREAM_ARCHIVE_URL: { type: 'text', value: 'https://upstream.test/archive/{tag}.tar.gz' },
						UPSTREAM_USER_AGENT: { type: 'text', value: 'stack-test' }
					}
				},
				dev: {
					outboundService: {
						type: 'fetcher',
						async handler(request) {
							const url = new URL(request.url);
							if (url.pathname === '/releases/latest') {
								return new MiniflareResponse(null, { status: 302, headers: { location: `https://upstream.test/releases/tag/${TAG}` } });
							}
							if (url.pathname === `/archive/${TAG}.tar.gz`) return new MiniflareResponse(archive ?? (await makeArchive(LISTS)));
							return new MiniflareResponse('unexpected upstream request', { status: 500 });
						}
					}
				}
			}
		]
	});

	const apiWorker = await runtime.getWorker('surge-geosite');
	const scheduled = await apiWorker.scheduled({ cron: '* * * * *' });
	if (scheduled.outcome !== 'ok') throw new Error(`initial build failed: ${scheduled.outcome}`);

	return {
		url: await runtime.ready,
		fetch: (pathname, init) => runtime.dispatchFetch(new URL(pathname, origin), init),
		async stop() {
			await runtime.dispose();
			await rm(output, { recursive: true, force: true });
		}
	};
}
