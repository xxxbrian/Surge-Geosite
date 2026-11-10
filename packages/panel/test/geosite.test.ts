import type { ListPageData, Manifest } from '@surge-geosite/store';
import { describe, expect, test } from 'vitest';

import { clientUrl, displayUrl, formatVersion, groupByInitial, ruleUrl, viewPath } from '../src/lib/geosite.ts';
import { t } from '../src/lib/i18n.ts';
import { aboutMeta, homeMeta, inlineJson, listMeta } from '../src/lib/seo.ts';

function makeListPage(overrides: {
	name: string;
	lines: string[];
	total?: number;
	includes?: string[];
	tags?: Array<{ name: string; entries: number }>;
	mrsDropped?: number;
}): ListPageData {
	const total = overrides.total ?? overrides.lines.length;
	return {
		detail: {
			name: overrides.name,
			description: null,
			tag: '20261104112839',
			tags: overrides.tags ?? [],
			rules: { strict: total, balanced: total, full: total },
			filters: {},
			sources: [{ name: overrides.name, entries: total }],
			sourcesTotal: 1,
			mrsDropped: overrides.mrsDropped ?? 0
		},
		mode: 'balanced',
		filter: null,
		preview: { lines: overrides.lines, total },
		includes: (overrides.includes ?? []).map((name) => ({ name, rules: 10 })),
		includedBy: []
	};
}

describe('rule links', () => {
	test('keep the short form for the default mode', () => {
		expect(ruleUrl('https://surge.test', 'balanced', 'google', null)).toBe('https://surge.test/geosite/google');
		expect(ruleUrl('https://surge.test', 'strict', 'apple', 'cn')).toBe('https://surge.test/geosite/strict/apple@cn');
		expect(viewPath('google')).toBe('/view/google');
	});

	test('give each client its URL; only Surge follows the mode', () => {
		expect(clientUrl('surge', 'https://surge.test', 'full', 'netflix', null)).toBe('https://surge.test/geosite/full/netflix');
		expect(clientUrl('srs', 'https://surge.test', 'full', 'google', 'cn')).toBe('https://surge.test/geosite-srs/google@cn');
		expect(clientUrl('mrs', 'https://surge.test', 'strict', 'google', null)).toBe('https://surge.test/geosite-mrs/google');
	});

	test('show URLs without their scheme', () => {
		expect(displayUrl('https://surge.test/geosite/google')).toBe('surge.test/geosite/google');
	});
});

test('groups names by initial with digits first under #', () => {
	const groups = groupByInitial(['google', '115', 'apple', '0x0', 'amazon'].map((name) => ({ name })));
	expect(groups.map((group) => [group.label, group.items.map((item) => item.name)])).toEqual([
		['#', ['115', '0x0']],
		['A', ['apple', 'amazon']],
		['G', ['google']]
	]);
});

test('formats release tags as dates', () => {
	expect(formatVersion('20261104112839')).toBe('2026-11-04 11:28');
	expect(formatVersion('local')).toBe('local');
});

test('messages interpolate formatted numbers', () => {
	expect(t('zh', 'viewAll', { n: 12345 })).toBe('查看全部 12,345 条');
	expect(t('en', 'noMatch', { q: 'xyz' })).toBe('No list name contains “xyz”.');
});

test('inline JSON cannot close its script element', () => {
	expect(inlineJson({ text: '</script><script>' })).not.toContain('</script>');
});

describe('SEO metadata', () => {
	const origin = 'https://surge.bojin.co';
	const manifest: Manifest = {
		schema: 2,
		tag: '20261104112839',
		builtAt: '2026-11-04T11:28:39.000Z',
		stats: { lists: 1560, entries: 100000, artifacts: 6000, rules: { strict: 10, balanced: 10, full: 10 } },
		lists: []
	};

	test('homeMeta keeps Surge focus, covers all clients, and drops deprecated SearchAction', () => {
		const zh = homeMeta('zh', origin, manifest);
		expect(zh.title).toBe('Surge Geosite：Geosite 规则集（Surge / sing-box / mihomo）');
		expect(zh.description).toContain('1,560');
		expect(zh.description).toContain('sing-box（.srs）');
		expect(zh.description).toContain('Clash Meta（.mrs）');
		expect(zh.description).not.toContain('v2fly/domain-list-community');
		expect(zh.canonical).toBe(`${origin}/`);
		expect(JSON.stringify(zh.jsonLd)).not.toContain('SearchAction');

		const filtered = homeMeta('zh', origin, manifest, { indexed: false });
		expect(filtered.canonical).toBeNull();
		expect(filtered.url).toBe(`${origin}/`);
	});

	test('listMeta adapts descriptions cleanly across rule shapes', () => {
		const single = listMeta('zh', origin, makeListPage({ name: 'reurl', lines: ['DOMAIN-SUFFIX,reurl.cc'] }));
		expect(single.title).toBe('geosite:reurl 规则集 · Surge / sing-box / mihomo');
		expect(single.canonical).toBe(`${origin}/view/reurl`);
		expect(single.description).toBe('geosite:reurl 只有 1 条规则：reurl.cc 及其子域名，适用于 Surge、sing-box（.srs）和 mihomo（.mrs）。');

		const small = listMeta('zh', origin, makeListPage({ name: 'kubernetes', lines: ['DOMAIN-SUFFIX,k8s.io', 'DOMAIN-SUFFIX,kubernetes.io'] }));
		expect(small.description).toBe('geosite:kubernetes 共 2 条规则：k8s.io、kubernetes.io，适用于 Surge、sing-box（.srs）和 mihomo（.mrs）。');

		const normal = listMeta('zh', origin, makeListPage({
			name: 'openai',
			total: 19,
			lines: ['DOMAIN-SUFFIX,cdn.openai.com', 'DOMAIN-SUFFIX,chat.com', 'DOMAIN-SUFFIX,chatgpt.com', 'DOMAIN-SUFFIX,openai.com', 'DOMAIN-SUFFIX,sora.com'],
			tags: [{ name: 'ads', entries: 1 }, { name: 'telemetry', entries: 2 }]
		}));
		expect(normal.description).toBe(
			'geosite:openai 共 19 条规则，包含 openai.com、chat.com、sora.com 等，可按 @ads、@telemetry 筛选，适用于 Surge、sing-box（.srs）和 mihomo（.mrs）。'
		);

		const aggregate = listMeta('zh', origin, makeListPage({
			name: 'category-ads-all',
			total: 690,
			lines: ['DOMAIN-SUFFIX,1rx.io'],
			includes: ['category-ads', 'adjust', 'clearbit', 'ogury']
		}));
		expect(aggregate.description).toBe(
			'geosite:category-ads-all 包含 category-ads、adjust、clearbit 等 4 个子列表，共 690 条规则，适用于 Surge、sing-box（.srs）和 mihomo（.mrs）。'
		);

		const tlds = listMeta('zh', origin, makeListPage({
			name: 'tld-cn',
			total: 42,
			lines: ['DOMAIN-SUFFIX,alibaba', 'DOMAIN-SUFFIX,baidu', 'DOMAIN-SUFFIX,cn']
		}));
		expect(tlds.description).toBe(
			'geosite:tld-cn 共 42 条规则，包含 .alibaba、.baidu、.cn 等顶级域名，适用于 Surge、sing-box（.srs）和 mihomo（.mrs）。'
		);

		const keywordOnly = listMeta('zh', origin, makeListPage({
			name: 'kw-only',
			total: 3,
			lines: ['DOMAIN-KEYWORD,foo', 'DOMAIN-KEYWORD,bar', 'DOMAIN-KEYWORD,baz'],
			mrsDropped: 3
		}));
		expect(keywordOnly.description).toBe('geosite:kw-only 共 3 条规则（关键词匹配），适用于 Surge 和 sing-box（.srs）。');
	});

	test('aboutMeta targets client setup queries', () => {
		const zh = aboutMeta('zh', origin);
		expect(zh.title).toBe('Geosite 规则集配置教程：Surge、sing-box、mihomo');
		expect(zh.canonical).toBe(`${origin}/about`);
		const en = aboutMeta('en', origin);
		expect(en.title).toBe('How to use Geosite rule sets in Surge, sing-box and mihomo');
	});
});
