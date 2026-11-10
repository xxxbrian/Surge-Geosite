<script lang="ts">
	import { navigating, page } from '$app/state';
	import Head from '#lib/components/head.svelte';
	import RuleUrl from '#lib/components/rule-url.svelte';
	import { CLIENTS, clientUrl, formatVersion, MODES, ruleUrl, viewPath, type Mode } from '#lib/geosite.ts';
	import { formatNumber, t } from '#lib/i18n.ts';

	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const lang = $derived(data.lang);
	const detail = $derived(data.detail);
	const host = $derived(data.origin.replace(/^https?:\/\//, ''));
	const ruleCount = $derived(data.tag ? (detail.filters[data.tag]?.[data.mode] ?? 0) : detail.rules[data.mode]);
	const maxSource = $derived(detail.sources[0]?.entries ?? 1);
	const loading = $derived(navigating.to?.url.pathname === page.url.pathname);

	function href(mode: Mode, tag: string | null, allSources = data.allSources): string {
		const query = new URLSearchParams();
		if (mode !== 'balanced') query.set('mode', mode);
		if (tag) query.set('tag', tag);
		if (allSources) query.set('sources', 'all');
		const search = query.toString();
		return search ? `?${search}` : viewPath(detail.name);
	}
</script>

<Head meta={data.meta} />

<main class="list">
	<div class="doc">
		<nav class="crumb"><a href="/">{host}</a> / {detail.name}</nav>
		<h1 class="name"><span class="ns">geosite:</span>{detail.name}</h1>
		{#if detail.description}<p class="note">{detail.description}</p>{/if}
		<p class="facts">
			<span><b data-rule-count>{formatNumber(ruleCount)}</b> {t(lang, 'rulesCount', { n: '' }).trim()}</span>
			{#if detail.tags.length}<span>{t(lang, 'tagsCount', { n: detail.tags.length })}</span>{/if}
			{#if data.includes.length}<span>{t(lang, 'includesCount', { n: data.includes.length })}</span>{/if}
			<span>{t(lang, 'upstream', { v: formatVersion(detail.tag) })}</span>
		</p>

		<div class="controls" data-sveltekit-reset="false" data-sveltekit-preload-data="tap">
			<div class="control">
				<span class="label">{t(lang, 'mode')}</span>
				<span class="seg">
					{#each MODES as mode (mode)}
						<a href={href(mode, data.tag)} rel="nofollow" data-mode-link={mode} aria-current={mode === data.mode ? 'true' : undefined} title={t(lang, `mode_${mode}`)}
							>{mode}<small>{formatNumber(data.tag ? (detail.filters[data.tag]?.[mode] ?? 0) : detail.rules[mode])}</small></a
						>
					{/each}
				</span>
			</div>
			{#if detail.tags.length}
				<div class="control">
					<span class="label">{t(lang, 'tag')}</span>
					<span class="chips">
						<a href={href(data.mode, null)} rel="nofollow" data-tag-link="" aria-current={data.tag === null ? 'true' : undefined}>{t(lang, 'allTags')}</a>
						{#each detail.tags as item (item.name)}
							<a href={href(data.mode, item.name)} rel="nofollow" data-tag-link={item.name} aria-current={item.name === data.tag ? 'true' : undefined}
								>@{item.name}<small>{formatNumber(item.entries)}</small></a
							>
						{/each}
					</span>
				</div>
			{/if}
		</div>

		<div class="urls">
			<ul>
				{#each CLIENTS as client (client.key)}
					<RuleUrl {client} url={clientUrl(client.key, data.origin, data.mode, detail.name, data.tag)} {lang} />
				{/each}
			</ul>
			<p class="hint">
				{t(lang, 'configGuide')}
				<a href="/about#surge">Surge</a> · <a href="/about#sing-box">sing-box</a> · <a href="/about#mihomo">mihomo</a>
			</p>
			{#if detail.mrsDropped}<p class="hint">{t(lang, 'mrsDropped', { n: detail.mrsDropped })}</p>{/if}
		</div>

		<section class="sec">
			<h2>
				<span>{t(lang, 'preview')}</span>
				<span data-preview-total>{t(lang, 'previewTotal', { n: data.preview.total })}</span>
			</h2>
			<pre data-preview aria-busy={loading}>{data.preview.lines.length ? data.preview.lines.join('\n') : t(lang, 'noRules')}</pre>
			<p class="more-row" data-more hidden={data.preview.total <= data.preview.lines.length}>
				<a class="more" href={ruleUrl(data.origin, data.mode, detail.name, data.tag)} data-raw-link data-sveltekit-reload rel="nofollow"
					>{t(lang, 'viewAll', { n: data.preview.total })}</a
				>
			</p>
		</section>
	</div>

	<aside class="side">
		{#if detail.sourcesTotal > 0}
			<section class="sec" id="sources">
				<h2><span>{t(lang, 'sources')}</span></h2>
				<p class="hint" data-sources-summary>{t(lang, detail.sources.length < detail.sourcesTotal ? 'sourcesShown' : 'sourcesAll', { n: detail.sources.length, total: detail.sourcesTotal })}</p>
				<ul class="bars" data-sources>
					{#each detail.sources as source (source.name)}
						<li>
							<a href={viewPath(source.name)}>{source.name}</a>
							<i style="width: {Math.max(2, (source.entries / maxSource) * 100)}%"></i>
							<span class="n">{formatNumber(source.entries)}</span>
						</li>
					{/each}
				</ul>
				{#if detail.sourcesTotal > 12}
					<p class="more-row"><a class="more" href={`${href(data.mode, data.tag, !data.allSources)}#sources`} rel="nofollow" data-sources-toggle aria-expanded={data.allSources}>{t(lang, data.allSources ? 'sourcesCollapse' : 'sourcesExpand')}</a></p>
				{/if}
			</section>
		{/if}
		{#each [{ key: 'includes', items: data.includes }, { key: 'includedBy', items: data.includedBy }] as block (block.key)}
			{#if block.items.length}
				<section class="sec">
					<h2><span>{t(lang, block.key as 'includes' | 'includedBy')}</span><span>{block.items.length}</span></h2>
					<ul class="links">
						{#each block.items as item (item.name)}
							<li><a href={viewPath(item.name)}>{item.name}{#if item.rules !== null}<span class="n">{formatNumber(item.rules)}</span>{/if}</a></li>
						{/each}
					</ul>
				</section>
			{/if}
		{/each}
	</aside>
</main>
