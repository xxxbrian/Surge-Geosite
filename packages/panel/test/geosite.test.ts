import { describe, expect, test } from 'vitest';

import { clientUrl, displayUrl, firstLines, formatVersion, groupByInitial, ruleUrl } from '../src/lib/geosite.ts';
import { t } from '../src/lib/i18n.ts';
import { inlineJson } from '../src/lib/seo.ts';

describe('rule links', () => {
	test('keep the short form for the default mode', () => {
		expect(ruleUrl('https://surge.test', 'balanced', 'google', null)).toBe('https://surge.test/geosite/google');
		expect(ruleUrl('https://surge.test', 'strict', 'apple', 'cn')).toBe('https://surge.test/geosite/strict/apple@cn');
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

test('previews count every non-empty line', () => {
	expect(firstLines('a\nb\nc\n', 2)).toEqual({ lines: ['a', 'b'], total: 3 });
	expect(firstLines('', 2)).toEqual({ lines: [], total: 0 });
});

test('messages interpolate formatted numbers', () => {
	expect(t('zh', 'viewAll', { n: 12345 })).toBe('查看全部 12,345 条');
	expect(t('en', 'noMatch', { q: 'xyz' })).toBe('No list name contains “xyz”.');
});

test('inline JSON cannot close its script element', () => {
	expect(inlineJson({ text: '</script><script>' })).not.toContain('</script>');
});
