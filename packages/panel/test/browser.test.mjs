// Run with: pnpm --filter @surge-geosite/panel test:browser
// Serves the built panel and the bundled API worker in local workerd and checks the pages
// over HTTP and in Chromium. SCREENSHOT_DIR keeps screenshots for review.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { makeArchive } from '../../store/dist/testing.js';
import { ORIGIN, startStack } from './stack.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
let stack;
let browser;

before(async () => {
	stack = await startStack();
	browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL });
});
after(async () => {
	await browser?.close();
	await stack?.stop();
});

async function html(pathname, init) {
	const response = await stack.fetch(pathname, init);
	return { response, body: await response.text() };
}

async function open(t, pathname, viewport = { width: 1280, height: 900 }, options = {}) {
	const page = await browser.newPage({ viewport, ...options });
	t.after(() => page.close());
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	t.after(() => assert.deepEqual(errors, []));
	await page.goto(new URL(pathname, stack.url).href);
	await page.waitForLoadState('networkidle');
	return page;
}

async function screenshot(page, name) {
	if (!process.env.SCREENSHOT_DIR) return;
	await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
	await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, `${name}.png`), fullPage: true });
}

test('home lists every rule set as a crawlable link', async () => {
	const { response, body } = await html('/');
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('x-robots-tag'), null);
	assert.doesNotMatch(body, /<meta name="(?:robots|googlebot)" content="[^"]*noindex/);
	assert.equal(response.headers.get('vary'), 'cookie');
	assert.match(response.headers.get('cache-control'), /s-maxage=300/);
	assert.match(body, /<html lang="zh-CN">/);
	assert.match(body, /<title>Surge Geosite：Geosite 规则集（Surge \/ sing-box \/ mihomo）<\/title>/);
	assert.match(body, new RegExp(`<link rel="canonical" href="${ORIGIN}/"`));
	assert.match(body, /"@type":"WebSite"/);
	assert.doesNotMatch(body, /SearchAction/);
	for (const name of ['0x0', 'category-ads-all', 'google', 'netflix', 'youtube']) {
		assert.match(body, new RegExp(`<a href="/view/${name}">`));
	}
	// Full content is in the initial HTML; SvelteKit's generated client hydrates it.
	assert.match(body, /_app\/immutable\/entry\/start\./);
	assert.doesNotMatch(body, /enhance\.js|data-counts|data-template/);
	// The footer credits Cloudflare and the project, not the upstream repository.
	assert.match(body, /运行于 <span class="vendor">.*Cloudflare<\/span>/);
	assert.match(body, /在 GitHub 上开源/);
	assert.match(body, /<a class="guide" href="\/about">使用教程<\/a>/);
	assert.doesNotMatch(body, /github\.com\/v2fly/);
});

test('legacy language URLs permanently redirect to the shared homepage', async () => {
	for (const path of ['/zh', '/en', '/zh/', '/en/']) {
		const { response } = await html(`${path}?q=google`, { redirect: 'manual' });
		assert.equal(response.status, 308);
		assert.equal(response.headers.get('location'), '/?q=google');
		assert.equal(response.headers.get('x-robots-tag'), null);
	}
});

test('legacy list and view root URLs permanently redirect without chaining 404s', async () => {
	const legacy = await html('/google?mode=strict&tag=cn', { redirect: 'manual' });
	assert.equal(legacy.response.status, 308);
	assert.equal(legacy.response.headers.get('location'), '/view/google?mode=strict&tag=cn');

	const viewRoot = await html('/view', { redirect: 'manual' });
	assert.equal(viewRoot.response.status, 308);
	assert.equal(viewRoot.response.headers.get('location'), '/');

	const missingLegacy = await html('/not-a-list', { redirect: 'manual' });
	assert.equal(missingLegacy.response.status, 404);
});

test('rule set pages describe the list and default to balanced', async () => {
	const { response, body } = await html('/view/google');
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('x-robots-tag'), null);
	assert.doesNotMatch(body, /<meta name="(?:robots|googlebot)" content="[^"]*noindex/);
	assert.match(body, /<title>geosite:google 规则集 · Surge \/ sing-box \/ mihomo<\/title>/);
	assert.match(body, new RegExp(`<link rel="canonical" href="${ORIGIN}/view/google"`));
	assert.match(body, /List of all domains being operated by Google Inc\./);
	assert.match(body, /href="https:\/\/surge\.test\/geosite\/google"[^>]*data-url="surge"[^>]*>surge\.test\/geosite\/google<\/a>/);
	assert.match(body, /data-url="srs"[^>]*>surge\.test\/geosite-srs\/google</);
	assert.match(body, /data-url="mrs"[^>]*>surge\.test\/geosite-mrs\/google</);
	assert.match(body, /<a href="\/about#surge">Surge<\/a>/);
	assert.match(body, /<a href="\/about#sing-box">sing-box<\/a>/);
	assert.match(body, /<a href="\/about#mihomo">mihomo<\/a>/);
	assert.doesNotMatch(body, /RULE-SET|PROXY/);
	assert.match(body, /<a href="\/view\/youtube">youtube/);
	assert.match(body, /rel="nofollow"[^>]*data-mode-link="strict"/);
	assert.match(body, /rel="nofollow"[^>]*data-tag-link="cn"/);
	assert.match(body, /查看全部 246 条/);

	const filtered = await html('/view/google?mode=strict&tag=cn');
	assert.equal(filtered.response.headers.get('x-robots-tag'), 'noindex, follow');
	assert.doesNotMatch(filtered.body, /<link rel="canonical"/);
	assert.match(filtered.body, />surge\.test\/geosite\/strict\/google@cn</);
	assert.match(filtered.body, />surge\.test\/geosite-srs\/google@cn</);
	assert.match(filtered.body, /DOMAIN-SUFFIX,google\.cn/);
	assert.doesNotMatch(filtered.body, /DOMAIN-SUFFIX,google\.com/);

	const missing = await html('/view/not-a-list');
	assert.equal(missing.response.status, 404);
	assert.equal(missing.response.headers.get('cache-control'), 'public, max-age=60');
	assert.match(missing.body, /<meta name="robots" content="noindex"/);
	assert.equal((await html('/view/Google')).response.status, 404);
});

test('a search query hides other lists without removing them', async () => {
	const { response, body } = await html('/?q=goo');
	assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
	assert.doesNotMatch(body, /<link rel="canonical"/);
	assert.match(body, /<li data-name="google">/);
	assert.match(body, /<li data-name="netflix" hidden="">/);
	const none = await html('/?q=zzz');
	assert.match(none.body, /没有名称包含“zzz”的规则集/);
});

test('the language switch stores a cookie and keeps the URL', async () => {
	const form = new URLSearchParams({ lang: 'en', back: '/view/google?tag=cn' });
	const response = await stack.fetch('/settings?/lang', {
		method: 'POST',
		body: form,
		headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', origin: ORIGIN },
		redirect: 'manual'
	});
	assert.equal(response.status, 303);
	assert.equal(response.headers.get('location'), '/view/google?tag=cn');
	const cookie = response.headers.get('set-cookie');
	assert.match(cookie, /^lang=en;/);

	const english = await html('/view/google', { headers: { cookie: 'lang=en' } });
	assert.match(english.body, /<html lang="en">/);
	assert.match(english.body, /<title>geosite:google rule set · Surge \/ sing-box \/ mihomo<\/title>/);

	const offsite = await stack.fetch('/settings?/lang', {
		method: 'POST',
		body: new URLSearchParams({ lang: 'zh', back: '//evil.test/' }),
		headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', origin: ORIGIN },
		redirect: 'manual'
	});
	assert.equal(offsite.headers.get('location'), '/');
});

test('the theme switch stores a cookie and renders it on the server', async () => {
	const response = await stack.fetch('/settings?/theme', {
		method: 'POST',
		body: new URLSearchParams({ theme: 'dark', back: '/view/google' }),
		headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', origin: ORIGIN },
		redirect: 'manual'
	});
	assert.equal(response.status, 303);
	assert.equal(response.headers.get('location'), '/view/google');
	const cookie = response.headers.get('set-cookie');
	assert.match(cookie, /^theme=dark;/);
	// Preferences are written by form actions, so client code need not read the cookie.
	assert.match(cookie, /httponly/i);

	const dark = await html('/view/google', { headers: { cookie: 'theme=dark' } });
	assert.match(dark.body, /<html lang="zh-CN" data-theme="dark">/);
	const light = await html('/', { headers: { cookie: 'theme=light' } });
	assert.match(light.body, /<html lang="zh-CN" data-theme="light">/);
});

test('the theme toggle switches the palette in place and persists the choice', async (t) => {
	const page = await open(t, '/');
	await page.emulateMedia({ colorScheme: 'light' });
	const html = page.locator('html');
	const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	assert.equal(await html.getAttribute('data-theme'), null);
	assert.equal(await background(), 'rgb(255, 255, 255)');

	// A marker that a full navigation would erase proves the switch happened in place.
	await page.evaluate(() => {
		window.__themeTest = true;
	});
	const requests = [];
	page.on('request', (request) => requests.push(new URL(request.url()).pathname));
	let release;
	const saved = new Promise((resolve) => { release = resolve; });
	await page.route((url) => url.pathname === '/settings', async (route) => {
		await saved;
		await route.continue();
	});
	await page.getByRole('button', { name: '切换到深色模式' }).click();
	assert.equal(await page.evaluate(() => window.__themeTest), true);
	await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
	assert.equal(await background(), 'rgb(15, 15, 14)');
	assert.equal(await page.locator('.theme button:enabled').count(), 0, 'the palette updates before the save finishes');
	release();
	await page.waitForFunction(() => document.querySelector('.theme button').disabled === false);
	assert.deepEqual(requests, ['/settings'], 'saving a theme must not reload rule data');
	await page.unroute((url) => url.pathname === '/settings');
	const cookie = (await page.context().cookies()).find((cookie) => cookie.name === 'theme');
	assert.equal(cookie.value, 'dark');
	assert.equal(cookie.httpOnly, true);

	await page.locator('[data-name="google"] a').click();
	await page.waitForURL('**/view/google');
	assert.equal(await html.getAttribute('data-theme'), 'dark');
	await page.goBack();
	await page.waitForFunction(() => document.querySelector('[data-directory]') !== null);
	assert.equal(await html.getAttribute('data-theme'), 'dark');

	await page.reload();
	assert.equal(await html.getAttribute('data-theme'), 'dark');
	assert.equal(await background(), 'rgb(15, 15, 14)');

	await page.getByRole('button', { name: '切换到浅色模式' }).click();
	await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
	await page.waitForFunction(() => document.querySelector('.theme button').disabled === false);
	assert.equal(await background(), 'rgb(255, 255, 255)');

	await page.reload();
	assert.equal(await html.getAttribute('data-theme'), 'light');
});

test('a failed theme save restores the previous palette', async (t) => {
	const page = await open(t, '/', undefined, { colorScheme: 'light' });
	await page.route((url) => url.pathname === '/settings', (route) => route.fulfill({
		status: 200,
		contentType: 'application/json',
		body: JSON.stringify({ type: 'failure', status: 400, data: null })
	}));
	await page.getByRole('button', { name: '切换到深色模式' }).click();
	await page.waitForFunction(() => !document.querySelector('.theme button').disabled);
	assert.equal(await page.locator('html').getAttribute('data-theme'), null);
	assert.equal((await page.context().cookies()).some((cookie) => cookie.name === 'theme'), false);
});

test('the guide teaches every client and the update model', async () => {
	const { response, body } = await html('/about');
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('x-robots-tag'), null);
	assert.doesNotMatch(body, /<meta name="(?:robots|googlebot)" content="[^"]*noindex/);
	assert.equal(response.headers.get('vary'), 'cookie');
	assert.match(body, /<title>Geosite 规则集配置教程：Surge、sing-box、mihomo<\/title>/);
	assert.match(body, new RegExp(`<link rel="canonical" href="${ORIGIN}/about"`));
	assert.match(body, /property="og:type" content="article"/);
	assert.match(body, /"@type":"TechArticle"/);
	assert.match(body, /RULE-SET,https:\/\/surge\.bojin\.co\/geosite\/google,PROXY/);
	assert.match(body, /"format": "binary"/);
	assert.match(body, /behavior: domain/);
	assert.match(body, /MIT License/);
	assert.match(body, /<a href="\/about">使用教程<\/a>/);

	const english = await html('/about', { headers: { cookie: 'lang=en' } });
	assert.match(english.body, /<html lang="en">/);
	assert.match(english.body, /<title>How to use Geosite rule sets in Surge, sing-box and mihomo<\/title>/);
});

test('robots.txt and the sitemap point at every page', async () => {
	assert.equal((await html('/robots.txt')).body, `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
	const { response, body } = await html('/sitemap.xml');
	assert.ok(response.headers.get('etag'));
	const locations = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
	assert.deepEqual(locations, [
		`${ORIGIN}/`,
		`${ORIGIN}/about`,
		...['0x0', 'category-ads-all', 'google', 'netflix', 'youtube'].map((name) => `${ORIGIN}/view/${name}`)
	]);
});

test('search filters the directory as you type', async (t) => {
	const page = await open(t, '/');
	await screenshot(page, 'home-desktop');
	const requests = [];
	page.on('request', (request) => requests.push(request.url()));
	await page.getByRole('searchbox').fill('net');
	await page.waitForFunction(() => location.search === '?q=net');
	assert.equal(await page.locator('[data-name]:visible').count(), 1);
	assert.equal(await page.locator('[data-group-link]:visible').count(), 1);
	await page.getByRole('searchbox').fill('zzz');
	await page.waitForFunction(() => document.querySelector('[data-empty]').textContent.includes('“zzz”'));
	assert.equal(await page.locator('[data-name]:visible').count(), 0);
	await page.getByRole('searchbox').fill('');
	await page.waitForFunction(() => location.search === '');
	assert.equal(await page.locator('[data-name]:visible').count(), 5);
	assert.deepEqual(requests, [], 'filtering the loaded directory must not fetch server data');
	await page.getByRole('searchbox').fill('youtube');
	await page.getByRole('searchbox').press('Enter');
	await page.waitForURL('**/view/youtube');
});

test('mode and tag switches update the links, counts and preview in place', async (t) => {
	const page = await open(t, '/view/google');
	await screenshot(page, 'list-desktop');
	const surge = page.locator('[data-url="surge"]');
	assert.equal(await page.locator('[data-preview]').evaluate((element) => element.textContent.split('\n').length), 200);

	await page.locator('[data-tag-link="cn"]').click();
	await page.waitForFunction(() => document.querySelector('[data-preview]').textContent === 'DOMAIN-SUFFIX,google.cn');
	assert.equal(await surge.textContent(), 'surge.test/geosite/google@cn');
	assert.equal(await surge.getAttribute('href'), `${ORIGIN}/geosite/google@cn`);
	assert.equal(new URL(page.url()).search, '?tag=cn');
	assert.equal(await page.locator('[data-more]').isHidden(), true);
	assert.equal(await page.locator('[data-tag-link="cn"]').getAttribute('aria-current'), 'true');
	assert.equal(await page.locator('[data-url="srs"]').getAttribute('href'), `${ORIGIN}/geosite-srs/google@cn`);
	assert.equal(await page.locator('[data-url="mrs"]').textContent(), 'surge.test/geosite-mrs/google@cn');

	await page.locator('[data-mode-link="strict"]').click();
	await page.waitForFunction(() => location.search === '?mode=strict&tag=cn');
	assert.equal(await surge.textContent(), 'surge.test/geosite/strict/google@cn');
	assert.equal(await page.locator('[data-url="srs"]').textContent(), 'surge.test/geosite-srs/google@cn');
	assert.equal(await page.locator('[data-rule-count]').textContent(), '1');

	// Strict mode drops the regex youtube contributes; the fetched rule set must agree with the metadata.
	await page.locator('[data-tag-link=""]').click();
	await page.waitForFunction(() => location.search === '?mode=strict');
	const strict = await page.locator('[data-mode-link="strict"] small').textContent();
	assert.equal(strict, '245');
	await page.waitForFunction((count) => document.querySelector('[data-preview-total]').textContent === `共 ${count} 条`, strict);
	assert.equal(await page.locator('[data-rule-count]').textContent(), strict);
	assert.equal(await page.locator('[data-more] a').textContent(), `查看全部 ${strict} 条`);

	await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: stack.url.origin });
	const copySurge = page.getByRole('button', { name: '复制 Surge 链接' });
	await copySurge.click();
	await page.locator('[data-copy-url="surge"][data-done]').waitFor();
	assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${ORIGIN}/geosite/strict/google`);
	await page.getByRole('button', { name: '复制 mihomo (.mrs) 链接' }).click();
	await page.locator('[data-copy-url="mrs"][data-done]').waitFor();
	assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${ORIGIN}/geosite-mrs/google`);
});

test('client navigation and browser history keep rule selections and preferences consistent', async (t) => {
	const page = await open(t, '/view/google');
	await page.evaluate(() => (window.__navigationTest = true));
	await page.locator('[data-tag-link="cn"]').click();
	await page.waitForURL('**/view/google?tag=cn');
	await page.locator('[data-mode-link="strict"]').click();
	await page.waitForURL('**/view/google?mode=strict&tag=cn');
	await page.goBack();
	await page.waitForURL('**/view/google?tag=cn');
	await page.waitForFunction(() => document.querySelector('[data-mode-link="balanced"]').getAttribute('aria-current') === 'true');
	assert.equal(await page.locator('[data-url="surge"]').textContent(), 'surge.test/geosite/google@cn');
	await page.goForward();
	await page.waitForURL('**/view/google?mode=strict&tag=cn');
	await page.waitForFunction(() => document.querySelector('[data-url="surge"]').textContent === 'surge.test/geosite/strict/google@cn');

	await page.locator('.side a[href="/view/youtube"]').first().click();
	await page.waitForURL('**/view/youtube');
	await page.waitForFunction(() => document.querySelector('h1').textContent === 'geosite:youtube');
	assert.equal(await page.locator('[data-url="surge"]').textContent(), 'surge.test/geosite/youtube');
	await page.locator('footer a[href="/about"]').click();
	await page.waitForURL('**/about');
	await page.evaluate(() => scrollTo(0, 650));
	await page.getByRole('button', { name: '切换到深色模式' }).click();
	await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
	assert.equal(await page.evaluate(() => scrollY), 650);
	await page.waitForFunction(() => !document.querySelector('.theme button').disabled);
	await page.getByRole('button', { name: 'EN', exact: true }).click();
	await page.waitForFunction(() => document.documentElement.lang === 'en');
	assert.match(await page.title(), /How to use Geosite rule sets/);
	assert.equal(new URL(page.url()).pathname, '/about');
	assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
	assert.equal(await page.evaluate(() => window.__navigationTest), true, 'all navigation should stay in the hydrated document');
});

test('a filtered URL survives enhanced language and theme forms', async (t) => {
	const page = await open(t, '/');
	await page.getByRole('searchbox').fill('net');
	await page.waitForFunction(() => location.search === '?q=net');
	await page.getByRole('button', { name: 'EN', exact: true }).click();
	await page.waitForFunction(() => document.documentElement.lang === 'en');
	assert.equal(new URL(page.url()).search, '?q=net');
	assert.equal(await page.locator('[data-name]:visible').count(), 1);
	await page.getByRole('button', { name: 'Switch to dark mode' }).click();
	await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
	assert.equal(new URL(page.url()).search, '?q=net');
	assert.equal(await page.getByRole('searchbox').inputValue(), 'net');
	await page.waitForFunction(() => !document.querySelector('.theme button').disabled);
	await page.reload();
	assert.equal(await page.locator('[data-name]:visible').count(), 1);
});

test('search, rule links and preference forms work without JavaScript', async (t) => {
	const page = await open(t, '/?q=goo', undefined, { javaScriptEnabled: false, colorScheme: 'dark' });
	assert.equal(await page.locator('[data-name]:visible').count(), 1);
	await page.getByRole('searchbox').fill('netflix');
	await page.getByRole('searchbox').press('Enter');
	await page.waitForURL('**/?q=netflix');
	await page.locator('[data-name="netflix"] a').click();
	await page.waitForURL('**/view/netflix');
	await page.locator('[data-mode-link="full"]').click();
	await page.waitForURL('**/view/netflix?mode=full');
	assert.equal(await page.locator('[data-url="surge"]').textContent(), 'surge.test/geosite/full/netflix');
	await page.getByRole('button', { name: '切换到浅色模式' }).click();
	await page.waitForLoadState('networkidle');
	assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
	assert.equal(new URL(page.url()).search, '?mode=full');
	await page.getByRole('button', { name: 'EN', exact: true }).click();
	await page.waitForLoadState('networkidle');
	assert.equal(await page.locator('html').getAttribute('lang'), 'en');
	assert.match(await page.title(), /geosite:netflix rule set/);
});

test('source origins expand on demand, preserve selections and work without JavaScript', async (t) => {
	const sources = Object.fromEntries(Array.from({ length: 14 }, (_, index) => [`source${index}`, `source${index}.example\n`]));
	const archive = await makeArchive({ ...sources, large: [
		...Object.keys(sources).map((name) => `include:${name}`),
		'large.example @cn'
	].join('\n') });
	const sourceStack = await startStack({ archive });
	t.after(() => sourceStack.stop());
	for (const javaScriptEnabled of [true, false]) {
		const page = await browser.newPage({ javaScriptEnabled, viewport: { width: 390, height: 844 } });
		t.after(() => page.close());
		await page.goto(new URL('/view/large?mode=strict&tag=cn', sourceStack.url).href);
		await page.waitForLoadState('networkidle');
		assert.equal(await page.locator('[data-sources] li').count(), 12);
		assert.equal(await page.locator('[data-sources-summary]').textContent(), '显示前 12 个，共 15 个');
		await page.locator('[data-sources-toggle]').click();
		await page.locator('[data-sources-toggle][aria-expanded="true"]').waitFor();
		assert.equal(await page.locator('[data-sources] li').count(), 15);
		assert.equal(new URL(page.url()).search, '?mode=strict&tag=cn&sources=all');
		assert.equal(await page.locator('[data-rule-count]').textContent(), '1');
		assert.equal(await page.locator('[data-preview]').textContent(), 'DOMAIN-SUFFIX,large.example');
		assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
		await page.locator('[data-mode-link="full"]').click();
		await page.locator('[data-mode-link="full"][aria-current="true"]').waitFor();
		assert.equal(new URL(page.url()).search, '?mode=full&tag=cn&sources=all');
		await page.locator('[data-sources-toggle]').click();
		await page.locator('[data-sources-toggle][aria-expanded="false"]').waitFor();
		assert.equal(await page.locator('[data-sources] li').count(), 12);
		assert.equal(new URL(page.url()).search, '?mode=full&tag=cn');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
	}
});

test('short list pages keep the column divider to the bottom', async (t) => {
	const page = await open(t, '/view/netflix');
	const heights = await page.evaluate(() => {
		const height = (selector) => document.querySelector(selector).getBoundingClientRect().height;
		return { main: height('main.list'), doc: height('.doc'), side: height('.side') };
	});
	assert.ok(heights.main > 300);
	assert.ok(Math.abs(heights.doc - heights.main) < 0.5, JSON.stringify(heights));
	assert.ok(Math.abs(heights.side - heights.main) < 0.5, JSON.stringify(heights));
});

test('directory anchors and browser find reveal offscreen groups', async (t) => {
	const page = await open(t, '/', { width: 390, height: 400 });
	for (const key of ['y', 'g', 'n']) {
		await page.locator(`[data-group-link="${key}"]`).click();
		await page.waitForFunction((key) => location.hash === `#g-${key}`, key);
		const top = await page.locator(`#g-${key}`).evaluate((element) => element.getBoundingClientRect().top);
		const bottom = await page.locator('.jump').evaluate((element) => element.getBoundingClientRect().bottom);
		assert.ok(top >= bottom - 1, `group ${key} is obscured: ${top} < ${bottom}`);
	}
	assert.equal(await page.evaluate(() => { scrollTo(0, 0); return window.find('youtube'); }), true);
	assert.equal(await page.locator('[data-name="youtube"]').isVisible(), true);
});

test('phone layouts do not scroll sideways', async (t) => {
	for (const pathname of ['/', '/view/google', '/about']) {
		const page = await open(t, pathname, { width: 390, height: 844 });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, pathname);
		// Every index label and copy button stays on one line, the size of its neighbours.
		const heights = await page.locator('.jump a, .urls .icon').evaluateAll((items) => [...new Set(items.map((item) => item.getBoundingClientRect().height))]);
		assert.ok(heights.length <= 2, `${pathname}: ${heights}`);
		await screenshot(page, `${pathname === '/' ? 'home' : pathname === '/about' ? 'guide' : 'list'}-phone`);
	}
});
