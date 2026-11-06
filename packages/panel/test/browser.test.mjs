// Run with: pnpm --filter @surge-geosite/panel test:browser
// Serves the built panel and the bundled API worker in local workerd and checks the pages
// over HTTP and in Chromium. SCREENSHOT_DIR keeps screenshots for review.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';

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

async function open(t, pathname, viewport = { width: 1280, height: 900 }) {
	const page = await browser.newPage({ viewport });
	t.after(() => page.close());
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	t.after(() => assert.deepEqual(errors, []));
	await page.goto(new URL(pathname, stack.url).href);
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
	assert.equal(response.headers.get('vary'), 'cookie');
	assert.match(response.headers.get('cache-control'), /s-maxage=300/);
	assert.match(body, /<html lang="zh-CN">/);
	assert.match(body, /<title>Surge Geosite：v2fly geosite 转 Surge 规则集<\/title>/);
	assert.match(body, new RegExp(`<link rel="canonical" href="${ORIGIN}/"`));
	assert.match(body, /"@type":"WebSite"/);
	for (const name of ['0x0', 'category-ads-all', 'google', 'netflix', 'youtube']) {
		assert.match(body, new RegExp(`<a href="/${name}">`));
	}
	// Server-rendered only: the page script and structured data are the only scripts.
	const scripts = [...body.matchAll(/<script[^>]*>/g)].map((match) => match[0]);
	assert.deepEqual(scripts.sort(), ['<script src="/enhance.js" defer>', '<script type="application/ld+json">']);
	// The footer credits Cloudflare and the project, not the upstream repository.
	assert.match(body, /运行于 <span class="vendor">.*Cloudflare<\/span>/);
	assert.match(body, /在 GitHub 上开源/);
	assert.match(body, /<a class="guide" href="\/about">使用教程<\/a>/);
	assert.doesNotMatch(body, /github\.com\/v2fly/);
});

test('rule set pages describe the list and default to balanced', async () => {
	const { response, body } = await html('/google');
	assert.equal(response.status, 200);
	assert.match(body, /<title>google · Surge 规则集 \| Surge Geosite<\/title>/);
	assert.match(body, new RegExp(`<link rel="canonical" href="${ORIGIN}/google"`));
	assert.match(body, /List of all domains being operated by Google Inc\./);
	assert.match(body, /<a class="url" href="https:\/\/surge\.test\/geosite\/google" data-url="surge" rel="nofollow">surge\.test\/geosite\/google<\/a>/);
	assert.match(body, /data-url="srs" rel="nofollow">surge\.test\/geosite-srs\/google</);
	assert.match(body, /data-url="mrs" rel="nofollow">surge\.test\/geosite-mrs\/google</);
	assert.doesNotMatch(body, /RULE-SET|PROXY/);
	assert.match(body, /<a href="\/youtube">youtube/);
	assert.match(body, /查看全部 246 条/);

	const filtered = await html('/google?mode=strict&tag=cn');
	assert.match(filtered.body, />surge\.test\/geosite\/strict\/google@cn</);
	assert.match(filtered.body, />surge\.test\/geosite-srs\/google@cn</);
	assert.match(filtered.body, new RegExp(`<link rel="canonical" href="${ORIGIN}/google"`));
	assert.match(filtered.body, /DOMAIN-SUFFIX,google\.cn/);
	assert.doesNotMatch(filtered.body, /DOMAIN-SUFFIX,google\.com/);

	const missing = await html('/not-a-list');
	assert.equal(missing.response.status, 404);
	assert.equal(missing.response.headers.get('cache-control'), 'public, max-age=60');
	assert.match(missing.body, /<meta name="robots" content="noindex"/);
	assert.equal((await html('/Google')).response.status, 404);
});

test('a search query hides other lists without removing them', async () => {
	const { body } = await html('/?q=goo');
	assert.match(body, /<li data-name="google">/);
	assert.match(body, /<li data-name="netflix" hidden="">/);
	const none = await html('/?q=zzz');
	assert.match(none.body, /没有名称包含“zzz”的规则集/);
});

test('the language switch stores a cookie and keeps the URL', async () => {
	const form = new URLSearchParams({ lang: 'en', back: '/google?tag=cn' });
	const response = await stack.fetch('/settings/lang', {
		method: 'POST',
		body: form,
		headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
		redirect: 'manual'
	});
	assert.equal(response.status, 303);
	assert.equal(response.headers.get('location'), '/google?tag=cn');
	const cookie = response.headers.get('set-cookie');
	assert.match(cookie, /^lang=en;/);

	const english = await html('/google', { headers: { cookie: 'lang=en' } });
	assert.match(english.body, /<html lang="en">/);
	assert.match(english.body, /<title>google · Surge rule set \| Surge Geosite<\/title>/);

	const offsite = await stack.fetch('/settings/lang', {
		method: 'POST',
		body: new URLSearchParams({ lang: 'zh', back: '//evil.test/' }),
		headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
		redirect: 'manual'
	});
	assert.equal(offsite.headers.get('location'), '/');
});

test('the theme switch stores a cookie and renders it on the server', async () => {
	const response = await stack.fetch('/settings/theme', {
		method: 'POST',
		body: new URLSearchParams({ theme: 'dark', back: '/google' }),
		headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
		redirect: 'manual'
	});
	assert.equal(response.status, 303);
	assert.equal(response.headers.get('location'), '/google');
	const cookie = response.headers.get('set-cookie');
	assert.match(cookie, /^theme=dark;/);
	// The page script writes the same cookie when it switches in place.
	assert.doesNotMatch(cookie, /httponly/i);

	const dark = await html('/google', { headers: { cookie: 'theme=dark' } });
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
	await page.getByRole('button', { name: '切换到深色模式' }).click();
	assert.equal(await page.evaluate(() => window.__themeTest), true);
	assert.equal(await html.getAttribute('data-theme'), 'dark');
	assert.equal(await background(), 'rgb(15, 15, 14)');
	assert.match(await page.evaluate(() => document.cookie), /(?:^|; )theme=dark(?:;|$)/);

	await page.reload();
	assert.equal(await html.getAttribute('data-theme'), 'dark');
	assert.equal(await background(), 'rgb(15, 15, 14)');

	await page.getByRole('button', { name: '切换到浅色模式' }).click();
	assert.equal(await html.getAttribute('data-theme'), 'light');
	assert.equal(await background(), 'rgb(255, 255, 255)');

	await page.reload();
	assert.equal(await html.getAttribute('data-theme'), 'light');
});

test('the guide teaches every client and the update model', async () => {
	const { response, body } = await html('/about');
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('vary'), 'cookie');
	assert.match(body, /<title>Surge Geosite 使用教程：规则集、模式与标签<\/title>/);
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
	assert.match(english.body, /<title>Surge Geosite guide: rule sets, modes and tags<\/title>/);
});

test('robots.txt and the sitemap point at every page', async () => {
	assert.equal((await html('/robots.txt')).body, `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
	const { body } = await html('/sitemap.xml');
	const locations = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
	assert.deepEqual(locations, [
		`${ORIGIN}/`,
		`${ORIGIN}/about`,
		...['0x0', 'category-ads-all', 'google', 'netflix', 'youtube'].map((name) => `${ORIGIN}/${name}`)
	]);
});

test('search filters the directory as you type', async (t) => {
	const page = await open(t, '/');
	await screenshot(page, 'home-desktop');
	await page.getByRole('searchbox').fill('net');
	await page.waitForFunction(() => location.search === '?q=net');
	assert.equal(await page.locator('[data-name]:visible').count(), 1);
	assert.equal(await page.locator('[data-group-link]:visible').count(), 1);
	await page.getByRole('searchbox').fill('');
	assert.equal(await page.locator('[data-name]:visible').count(), 5);
	await page.getByRole('searchbox').fill('youtube');
	await page.getByRole('searchbox').press('Enter');
	await page.waitForURL('**/youtube');
});

test('mode and tag switches update the links, counts and preview in place', async (t) => {
	const page = await open(t, '/google');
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
	await page.getByRole('button', { name: '复制 mihomo 链接' }).click();
	assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${ORIGIN}/geosite-mrs/google`);
});

test('short list pages keep the column divider to the bottom', async (t) => {
	const page = await open(t, '/netflix');
	const heights = await page.evaluate(() => {
		const height = (selector) => document.querySelector(selector).getBoundingClientRect().height;
		return { main: height('main.list'), doc: height('.doc'), side: height('.side') };
	});
	assert.ok(heights.main > 300);
	assert.ok(Math.abs(heights.doc - heights.main) < 0.5, JSON.stringify(heights));
	assert.ok(Math.abs(heights.side - heights.main) < 0.5, JSON.stringify(heights));
});

test('phone layouts do not scroll sideways', async (t) => {
	for (const pathname of ['/', '/google', '/about']) {
		const page = await open(t, pathname, { width: 390, height: 844 });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, pathname);
		// Every index label and copy button stays on one line, the size of its neighbours.
		const heights = await page.locator('.jump a, .urls .icon').evaluateAll((items) => [...new Set(items.map((item) => item.getBoundingClientRect().height))]);
		assert.ok(heights.length <= 2, `${pathname}: ${heights}`);
		await screenshot(page, `${pathname === '/' ? 'home' : 'list'}-phone`);
	}
});
