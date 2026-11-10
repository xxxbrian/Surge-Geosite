import type { ListPageData, Manifest } from '@surge-geosite/store';

import { viewPath } from '#lib/geosite.ts';
import { formatNumber, type Lang } from '#lib/i18n.ts';

export interface PageMeta {
	title: string;
	description: string;
	url: string;
	canonical: string | null;
	jsonLd: unknown;
	ogType?: 'website' | 'article';
}

export interface MetaOptions {
	indexed?: boolean;
}

const SECOND_LEVEL_TLDS = new Set(['ac', 'co', 'com', 'edu', 'gov', 'mil', 'net', 'or', 'org']);
const NOISE_LABEL = /(?:cdn|static|img|ads|test|telemetry|track|analytic|metric|edge|cache|beacon)/i;
const TLD_RANK: Record<string, number> = { com: 0, org: 1, net: 2, io: 3, ai: 4, me: 5, gg: 6, be: 7, cn: 8, tv: 9 };

type RuleKind = 'suffix' | 'domain' | 'keyword' | 'wildcard';
interface ParsedRule {
	kind: RuleKind;
	value: string;
}

export function homeMeta(lang: Lang, origin: string, manifest: Manifest, { indexed = true }: MetaOptions = {}): PageMeta {
	const lists = formatNumber(manifest.stats.lists);
	const url = `${origin}/`;
	return {
		title:
			lang === 'zh'
				? 'Surge Geosite：Geosite 规则集（Surge / sing-box / mihomo）'
				: 'Surge Geosite — Geosite rule sets for Surge, sing-box and mihomo',
		description:
			lang === 'zh'
				? `收录全部 ${lists} 个 Geosite 分流规则集，可直接用于 Surge（RULE-SET）、sing-box（.srs）和 mihomo / Clash Meta（.mrs）。可在线查看每个列表的域名，按 @cn 等标签筛选，自动更新。`
				: `All ${lists} Geosite rule sets ready for Surge (RULE-SET), sing-box (.srs), and mihomo / Clash Meta (.mrs). Browse domains in each list, filter by tags like @cn, and stay updated automatically.`,
		url,
		canonical: indexed ? url : null,
		jsonLd: {
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: 'Surge Geosite',
			url
		}
	};
}

export function listMeta(lang: Lang, origin: string, data: ListPageData, { indexed = true }: MetaOptions = {}): PageMeta {
	const { detail } = data;
	const url = `${origin}${viewPath(detail.name)}`;
	return {
		title:
			lang === 'zh'
				? `geosite:${detail.name} 规则集 · Surge / sing-box / mihomo`
				: `geosite:${detail.name} rule set · Surge / sing-box / mihomo`,
		description: listDescription(lang, data),
		url,
		canonical: indexed ? url : null,
		jsonLd: {
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Surge Geosite', item: `${origin}/` },
				{ '@type': 'ListItem', position: 2, name: `geosite:${detail.name}`, item: url }
			]
		}
	};
}

export function aboutMeta(lang: Lang, origin: string): PageMeta {
	const zh = lang === 'zh';
	const url = `${origin}/about`;
	const title = zh ? 'Geosite 规则集配置教程：Surge、sing-box、mihomo' : 'How to use Geosite rule sets in Surge, sing-box and mihomo';
	const description = zh
		? '在 Surge（RULE-SET）、sing-box（.srs）和 mihomo / Clash Meta（.mrs）中使用 Geosite 规则集的配置示例，以及 @cn、@ads 等标签筛选与正则处理说明。'
		: 'Configuration examples for using Geosite rule sets in Surge (RULE-SET), sing-box (.srs), and mihomo / Clash Meta (.mrs), plus @cn/@ads tag filters and regex handling.';
	return {
		title,
		description,
		url,
		canonical: url,
		ogType: 'article',
		jsonLd: {
			'@context': 'https://schema.org',
			'@graph': [
				{
					'@type': 'TechArticle',
					headline: title,
					description,
					url,
					inLanguage: zh ? 'zh-CN' : 'en',
					author: { '@type': 'Organization', name: 'Surge Geosite', url: `${origin}/` },
					isPartOf: { '@type': 'WebSite', name: 'Surge Geosite', url: `${origin}/` },
					about: {
						'@type': 'WebApplication',
						name: 'Surge Geosite',
						applicationCategory: 'DeveloperApplication',
						operatingSystem: 'Any',
						url: `${origin}/`
					}
				},
				{
					'@type': 'BreadcrumbList',
					itemListElement: [
						{ '@type': 'ListItem', position: 1, name: 'Surge Geosite', item: `${origin}/` },
						{ '@type': 'ListItem', position: 2, name: zh ? '使用教程' : 'Guide', item: url }
					]
				}
			]
		}
	};
}

function listDescription(lang: Lang, { detail, includes: related, preview }: ListPageData): string {
	const zh = lang === 'zh';
	const name = detail.name;
	const total = detail.rules.balanced;
	const rulesText = formatNumber(total);
	if (total === 0) {
		return zh ? `geosite:${name} 当前没有可用规则。` : `geosite:${name} currently has no rules.`;
	}

	const parsed = parseRules(preview.lines);
	const domainRules = parsed.filter((rule) => rule.kind === 'suffix' || rule.kind === 'domain');
	const keywordCount = parsed.filter((rule) => rule.kind === 'keyword').length;
	const wildcardCount = parsed.filter((rule) => rule.kind === 'wildcard').length;
	const hasDomain = domainRules.length > 0;
	const supportsMrs = hasDomain || (total > preview.lines.length && detail.mrsDropped < total);

	const tail = zh
		? supportsMrs
			? '适用于 Surge、sing-box（.srs）和 mihomo（.mrs）。'
			: '适用于 Surge 和 sing-box（.srs）。'
		: supportsMrs
			? 'Ready for Surge, sing-box (.srs), and mihomo (.mrs).'
			: 'Ready for Surge and sing-box (.srs).';

	const tags = detail.tags.slice(0, 2).map((tag) => `@${tag.name}`);
	const tagPart = tags.length ? (zh ? `可按 ${tags.join('、')} 筛选，` : ` Filter by ${tags.join(', ')}.`) : '';

	if (total === 1 && parsed.length === 1) {
		const single = describeSingleRule(lang, parsed[0]!);
		return zh
			? `geosite:${name} 只有 1 条规则：${single}，${tagPart}${tail}`
			: `geosite:${name} has 1 rule: ${single}.${tagPart} ${tail}`;
	}

	const includes = related.map((item) => item.name);
	const useIncludes = includes.length >= 3 || (includes.length >= 2 && total > preview.lines.length);
	if (useIncludes) {
		const shown = includes.slice(0, 3);
		if (zh) {
			const group =
				includes.length > 3
					? `${shown.join('、')} 等 ${formatNumber(includes.length)} 个子列表`
					: `${shown.join('、')} 子列表`;
			return `geosite:${name} 包含 ${group}，共 ${rulesText} 条规则，${tagPart}${tail}`;
		}
		const group =
			includes.length > 3
				? `${shown.join(', ')} and ${formatNumber(includes.length - 3)} more lists`
				: shown.join(', ');
		return `geosite:${name} combines ${group} (${rulesText} rules).${tagPart} ${tail}`;
	}

	if (total >= 2 && total <= 5 && parsed.length === total && domainRules.length === total) {
		const exact = uniqueValues(domainRules.map((rule) => rule.value.toLowerCase()));
		if (exact.every((host) => host.includes('.'))) {
			return zh
				? `geosite:${name} 共 ${rulesText} 条规则：${exact.join('、')}，${tagPart}${tail}`
				: `geosite:${name} has ${rulesText} rules: ${exact.join(', ')}.${tagPart} ${tail}`;
		}
	}

	const picked = pickRepresentativeDomains(domainRules, name, 3);
	if (picked.length > 0) {
		if (zh) {
			const suffix = total > picked.length ? ' 等' : '';
			return `geosite:${name} 共 ${rulesText} 条规则，包含 ${picked.join('、')}${suffix}，${tagPart}${tail}`;
		}
		return `geosite:${name} has ${rulesText} rules, including ${picked.join(', ')}.${tagPart} ${tail}`;
	}

	if (hasDomain) {
		const tlds = uniqueValues(domainRules.map((rule) => rule.value.toLowerCase())).slice(0, 3).map((tld) => `.${tld}`);
		if (zh) {
			const suffix = total > tlds.length ? ' 等' : '';
			return `geosite:${name} 共 ${rulesText} 条规则，包含 ${tlds.join('、')}${suffix}顶级域名，${tagPart}${tail}`;
		}
		return `geosite:${name} has ${rulesText} rules for top-level domains including ${tlds.join(', ')}.${tagPart} ${tail}`;
	}

	const matchType =
		keywordCount > 0 && wildcardCount > 0
			? zh
				? '关键词和通配符匹配'
				: 'keyword and wildcard rules'
			: keywordCount > 0
				? zh
					? '关键词匹配'
					: 'keyword rules'
				: zh
					? '通配符匹配'
					: 'wildcard rules';
	return zh
		? `geosite:${name} 共 ${rulesText} 条规则（${matchType}），${tagPart}${tail}`
		: `geosite:${name} has ${rulesText} ${matchType}.${tagPart} ${tail}`;
}

function parseRules(lines: readonly string[]): ParsedRule[] {
	const rules: ParsedRule[] = [];
	for (const raw of lines) {
		const line = raw.trim();
		if (!line || line.startsWith('#')) continue;
		const comma = line.indexOf(',');
		if (comma === -1) continue;
		const type = line.slice(0, comma);
		const value = line.slice(comma + 1).trim();
		if (!value) continue;
		if (type === 'DOMAIN-SUFFIX') rules.push({ kind: 'suffix', value });
		else if (type === 'DOMAIN') rules.push({ kind: 'domain', value });
		else if (type === 'DOMAIN-KEYWORD') rules.push({ kind: 'keyword', value });
		else if (type === 'DOMAIN-WILDCARD') rules.push({ kind: 'wildcard', value });
	}
	return rules;
}

function describeSingleRule(lang: Lang, rule: ParsedRule): string {
	const zh = lang === 'zh';
	const v = rule.value;
	switch (rule.kind) {
		case 'suffix':
			if (!v.includes('.')) return zh ? `.${v} 顶级域名` : `the .${v} top-level domain`;
			return zh ? `${v} 及其子域名` : `${v} and its subdomains`;
		case 'domain':
			return zh ? `仅 ${v}` : `${v} only`;
		case 'keyword':
			return zh ? `包含 ${v} 的域名` : `domains containing ${v}`;
		case 'wildcard':
			return zh ? `通配符 ${v}` : `wildcard ${v}`;
	}
}

function apexDomain(host: string): string | null {
	const parts = host.toLowerCase().split('.');
	if (parts.length < 2) return null;
	const last = parts[parts.length - 1]!;
	const prev = parts[parts.length - 2]!;
	if (parts.length >= 3 && last.length === 2 && SECOND_LEVEL_TLDS.has(prev)) {
		return parts.slice(-3).join('.');
	}
	return parts.slice(-2).join('.');
}

function pickRepresentativeDomains(rules: readonly ParsedRule[], listName: string, limit: number): string[] {
	const candidates: string[] = [];
	const seen = new Set<string>();
	for (const kind of ['suffix', 'domain'] as const) {
		for (const rule of rules) {
			if (rule.kind !== kind) continue;
			const domain = apexDomain(rule.value);
			if (domain && !seen.has(domain)) {
				seen.add(domain);
				candidates.push(domain);
			}
		}
	}
	const norm = listName.replaceAll('-', '');
	const score = (domain: string): [number, number, number, string] => {
		const parts = domain.split('.');
		const sld = parts[0] ?? '';
		const tld = parts[parts.length - 1] ?? '';
		const noisy = NOISE_LABEL.test(sld) || /^\d/.test(sld);
		let tier: number;
		if (sld === listName || sld === norm) tier = 0;
		else if (!noisy && /^[a-z]+$/.test(sld)) tier = 1;
		else if (!noisy) tier = 2;
		else tier = 3;
		const secondary = tier === 0 ? (TLD_RANK[tld] ?? 10) : domain.length;
		return [tier, secondary, domain.length, domain];
	};
	candidates.sort((left, right) => {
		const a = score(left);
		const b = score(right);
		for (let i = 0; i < 3; i++) {
			if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number);
		}
		return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0;
	});

	const picked: string[] = [];
	const usedSld = new Set<string>();
	for (const domain of candidates) {
		const sld = domain.split('.')[0] ?? '';
		if (!usedSld.has(sld)) {
			usedSld.add(sld);
			picked.push(domain);
			if (picked.length >= limit) return picked;
		}
	}
	for (const domain of candidates) {
		if (!picked.includes(domain)) {
			picked.push(domain);
			if (picked.length >= limit) return picked;
		}
	}
	return picked;
}

function uniqueValues(values: readonly string[]): string[] {
	return [...new Set(values)];
}

/** JSON for an inline `<script>`: `<` is escaped so the payload cannot close the element. */
export function inlineJson(value: unknown): string {
	return JSON.stringify(value).replaceAll('<', '\\u003c');
}
