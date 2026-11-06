export type Lang = 'zh' | 'en';

const zh = {
	search: '搜索规则集，例如 google',
	searchLabel: '搜索规则集',
	ipCheck: 'IP 分流检测',
	language: '语言',
	guide: '使用教程',
	themeToDark: '切换到深色模式',
	themeToLight: '切换到浅色模式',
	tagline: '把 v2fly geosite 转成 Surge 规则集，同时提供 sing-box 和 mihomo 格式。',
	listsCount: '{n} 个规则集',
	rulesCount: '{n} 条规则',
	tagsCount: '{n} 个标签',
	includesCount: '{n} 个子列表',
	upstream: '上游 {v}',
	usageLabel: '规则链接',
	usageList: '规则集',
	usageHint: '加 @标签 只保留带该标签的条目，sing-box 和 mihomo 链接见各规则集页面',
	indexNav: '按首字母跳转',
	noMatch: '没有名称包含“{q}”的规则集。',
	showAll: '显示全部',
	mode: '模式',
	tag: '标签',
	allTags: '全部',
	mode_strict: '只保留可以无损转换的正则',
	mode_balanced: '默认：正则转换宁缺毋滥，避免误匹配',
	mode_full: '尽量转换所有正则，可能误匹配',
	copyLink: '复制 {client} 链接',
	mrsDropped: 'mihomo 不支持关键词和正则，省略了 {n} 条',
	preview: '规则预览',
	previewTotal: '共 {n} 条',
	viewAll: '查看全部 {n} 条',
	noRules: '（这个组合没有规则）',
	sources: '规则来源',
	sourcesShown: '显示前 {n} 个，共 {total} 个',
	sourcesAll: '共 {total} 个来源',
	sourcesExpand: '查看全部来源',
	sourcesCollapse: '收起来源',
	includes: '包含',
	includedBy: '被这些列表包含',
	poweredBy: '运行于',
	openSource: '在 GitHub 上开源',
	notFound: '没有找到这个页面。',
	unavailable: '数据正在准备，请稍后刷新。',
	backHome: '返回全部规则集'
};

const en: typeof zh = {
	search: 'Search lists, e.g. google',
	searchLabel: 'Search lists',
	ipCheck: 'IP routing check',
	language: 'Language',
	guide: 'Guide',
	themeToDark: 'Switch to dark mode',
	themeToLight: 'Switch to light mode',
	tagline: 'v2fly geosite lists as Surge rule sets, plus sing-box and mihomo formats.',
	listsCount: '{n} lists',
	rulesCount: '{n} rules',
	tagsCount: '{n} tags',
	includesCount: '{n} sub-lists',
	upstream: 'upstream {v}',
	usageLabel: 'Rule URL',
	usageList: 'list',
	usageHint: 'append @tag to keep only entries with that tag; sing-box and mihomo links are on each list page',
	indexNav: 'Jump to letter',
	noMatch: 'No list name contains “{q}”.',
	showAll: 'Show all',
	mode: 'Mode',
	tag: 'Tag',
	allTags: 'all',
	mode_strict: 'Keeps only regexes that convert losslessly',
	mode_balanced: 'Default: converts regexes conservatively to avoid false matches',
	mode_full: 'Converts as many regexes as possible; may over-match',
	copyLink: 'Copy {client} URL',
	mrsDropped: 'mihomo cannot express keywords and regexes; {n} left out',
	preview: 'Rule preview',
	previewTotal: '{n} total',
	viewAll: 'View all {n}',
	noRules: '(no rules for this combination)',
	sources: 'Rule origins',
	sourcesShown: 'Showing the first {n} of {total}',
	sourcesAll: '{total} origins',
	sourcesExpand: 'View all origins',
	sourcesCollapse: 'Show fewer origins',
	includes: 'Includes',
	includedBy: 'Included by',
	poweredBy: 'Powered by',
	openSource: 'Open source on GitHub',
	notFound: 'This page does not exist.',
	unavailable: 'The data is being prepared. Refresh in a minute.',
	backHome: 'All lists'
};

export type MessageKey = keyof typeof zh;
const messages: Record<Lang, typeof zh> = { zh, en };

export function t(lang: Lang, key: MessageKey, vars: Record<string, string | number> = {}): string {
	let text = messages[lang][key];
	for (const [name, value] of Object.entries(vars)) {
		text = text.replaceAll(`{${name}}`, typeof value === 'number' ? formatNumber(value) : value);
	}
	return text;
}

export function formatNumber(value: number): string {
	return value.toLocaleString('en-US');
}

export function htmlLang(lang: Lang): string {
	return lang === 'en' ? 'en' : 'zh-CN';
}

export function parseLang(value: string | null | undefined): Lang {
	return value === 'en' ? 'en' : 'zh';
}
