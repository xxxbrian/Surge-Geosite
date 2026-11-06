import { describe, expect, test } from 'vitest';

import { firstLines, formatVersion, groupByInitial, policyFor, ruleSetLine, ruleUrl } from '../src/lib/geosite.ts';
import { t } from '../src/lib/i18n.ts';
import { inlineJson } from '../src/lib/seo.ts';

describe('rule links', () => {
	test('keep the short form for the default mode', () => {
		expect(ruleUrl('https://surge.test', 'balanced', 'google', null)).toBe('https://surge.test/geosite/google');
		expect(ruleUrl('https://surge.test', 'strict', 'apple', 'cn')).toBe('https://surge.test/geosite/strict/apple@cn');
	});

	test.each([
		['category-ads-all', null, 'REJECT'],
		['google', 'ads', 'REJECT'],
		['geolocation-cn', null, 'DIRECT'],
		['cn', null, 'DIRECT'],
		['apple', 'cn', 'DIRECT'],
		['google', null, 'PROXY'],
		['adobe', null, 'PROXY'],
		['downloads', null, 'PROXY']
	] as const)('%s @%s → %s', (name, tag, policy) => {
		expect(policyFor(name, tag)).toBe(policy);
	});

	test('build a complete Surge rule line', () => {
		expect(ruleSetLine('https://surge.test', 'full', 'netflix', null)).toBe('RULE-SET,https://surge.test/geosite/full/netflix,PROXY');
	});
});

test('groups names by initial with digits first', () => {
	const groups = groupByInitial(['google', '115', 'apple', '0x0', 'amazon'].map((name) => ({ name })));
	expect(groups.map((group) => [group.label, group.items.map((item) => item.name)])).toEqual([
		['0–9', ['115', '0x0']],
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
