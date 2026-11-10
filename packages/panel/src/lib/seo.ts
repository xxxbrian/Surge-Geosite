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

export function homeMeta(lang: Lang, origin: string, manifest: Manifest, { indexed = true }: MetaOptions = {}): PageMeta {
	const lists = formatNumber(manifest.stats.lists);
	const url = `${origin}/`;
	return {
		title: lang === 'zh' ? 'Surge Geosite：v2fly geosite 转 Surge 规则集' : 'Surge Geosite: v2fly geosite lists as Surge rule sets',
		description:
			lang === 'zh'
				? `把 v2fly/domain-list-community 的 geosite 规则转换为 Surge 规则集，并提供 sing-box 和 mihomo 格式。共 ${lists} 个规则集，跟随上游实时更新，支持 @cn 等标签过滤和 strict、balanced、full 三种模式。`
				: `${lists} v2fly/domain-list-community geosite lists as Surge rule sets, plus sing-box and mihomo formats. Follows upstream releases within minutes, with tag filters such as @cn and strict, balanced and full modes.`,
		url,
		canonical: indexed ? url : null,
		jsonLd: {
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: 'Surge Geosite',
			url: `${origin}/`,
			potentialAction: {
				'@type': 'SearchAction',
				target: `${origin}/?q={search_term_string}`,
				'query-input': 'required name=search_term_string'
			}
		}
	};
}

export function listMeta(lang: Lang, origin: string, { detail, includes: related }: ListPageData, { indexed = true }: MetaOptions = {}): PageMeta {
	const rules = formatNumber(detail.rules.balanced);
	const tags = detail.tags.map((tag) => `@${tag.name}`);
	const includes = related.map((item) => item.name);
	const shown = includes.slice(0, 3);
	const description =
		lang === 'zh'
			? `geosite:${detail.name} 的 Surge 规则集，${rules} 条规则` +
				(tags.length ? `，可按 ${tags.join('、')} 过滤` : '') +
				(includes.length ? `，包含 ${shown.join('、')}${includes.length > 3 ? ` 等 ${includes.length} 个列表` : ''}` : '') +
				'。同时提供 sing-box 和 mihomo 格式，跟随 v2fly/domain-list-community 实时更新。'
			: `Surge rule set for geosite:${detail.name} with ${rules} rules` +
				(tags.length ? `, filterable by ${tags.join(', ')}` : '') +
				(includes.length ? `, including ${shown.join(', ')}${includes.length > 3 ? ` and ${includes.length - 3} more lists` : ''}` : '') +
				'. Also as sing-box and mihomo rule sets, following v2fly/domain-list-community in real time.';
	const url = `${origin}${viewPath(detail.name)}`;
	return {
		title: `${detail.name} · ${lang === 'zh' ? 'Surge 规则集' : 'Surge rule set'} | Surge Geosite`,
		description,
		url,
		canonical: indexed ? url : null,
		jsonLd: {
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Surge Geosite', item: `${origin}/` },
				{ '@type': 'ListItem', position: 2, name: detail.name, item: url }
			]
		}
	};
}

export function aboutMeta(lang: Lang, origin: string, manifest: Manifest): PageMeta {
	const lists = formatNumber(manifest.stats.lists);
	const zh = lang === 'zh';
	const url = `${origin}/about`;
	const title = zh ? 'Surge Geosite 使用教程：规则集、模式与标签' : 'Surge Geosite guide: rule sets, modes and tags';
	const description = zh
		? `Surge、sing-box 和 mihomo 的配置方法，strict、balanced、full 三种正则转换，@标签 过滤，以及 ${lists} 个规则集如何跟随 v2fly/domain-list-community 更新。`
		: `How to use ${lists} rule sets with Surge, sing-box and mihomo, how strict, balanced and full convert regexes, tag filters, and how releases follow v2fly/domain-list-community.`;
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
					inLanguage: lang === 'zh' ? 'zh-CN' : 'en',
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

/** JSON for an inline `<script>`: `<` is escaped so the payload cannot close the element. */
export function inlineJson(value: unknown): string {
	return JSON.stringify(value).replaceAll('<', '\\u003c');
}