<script lang="ts">
	import Head from '#lib/components/head.svelte';
	import { binaryUrl, formatVersion, MODES, ruleUrl, type Mode } from '#lib/geosite.ts';
	import { formatNumber, t } from '#lib/i18n.ts';
	import { inlineJson } from '#lib/seo.ts';

	let { data } = $props();
	const lang = $derived(data.lang);
	const detail = $derived(data.detail);
	const host = $derived(data.origin.replace(/^https?:\/\//, ''));
	const ruleCount = $derived(data.tag ? (detail.filters[data.tag]?.[data.mode] ?? 0) : detail.rules[data.mode]);
	const maxSource = $derived(detail.sources[0]?.entries ?? 1);

	function href(mode: Mode, tag: string | null): string {
		const query = new URLSearchParams();
		if (mode !== 'balanced') query.set('mode', mode);
		if (tag) query.set('tag', tag);
		const search = query.toString();
		return search ? `?${search}` : `/${detail.name}`;
	}
</script>

<Head meta={data.meta} />

<main
	class="list"
	data-list={detail.name}
	data-origin={data.origin}
	data-mode={data.mode}
	data-tag={data.tag ?? ''}
	data-copied={t(lang, 'copied')}
	data-loading={t(lang, 'loading')}
	data-no-rules={t(lang, 'noRules')}
>
	{@html `<script type="application/json" data-counts>${inlineJson({ rules: detail.rules, filters: detail.filters })}</script>`}
	<div class="doc">
		<nav class="crumb"><a href="/">{host}</a> / {detail.name}</nav>
		<h1 class="name">{detail.name}</h1>
		{#if detail.description}<p class="note">{detail.description}</p>{/if}
		<p class="facts">
			<span><b data-rule-count>{formatNumber(ruleCount)}</b> {t(lang, 'rulesCount', { n: '' }).trim()}</span>
			{#if detail.tags.length}<span>{t(lang, 'tagsCount', { n: detail.tags.length })}</span>{/if}
			{#if detail.includes.length}<span>{t(lang, 'includesCount', { n: detail.includes.length })}</span>{/if}
			<span>{t(lang, 'upstream', { v: formatVersion(detail.tag) })}</span>
		</p>

		<div class="controls">
			<div class="control">
				<span class="label">{t(lang, 'mode')}</span>
				<span class="seg">
					{#each MODES as mode (mode)}
						<a href={href(mode, data.tag)} data-mode-link={mode} aria-current={mode === data.mode ? 'true' : undefined} title={t(lang, `mode_${mode}`)}
							>{mode}<small>{formatNumber(data.tag ? (detail.filters[data.tag]?.[mode] ?? 0) : detail.rules[mode])}</small></a
						>
					{/each}
				</span>
			</div>
			{#if detail.tags.length}
				<div class="control">
					<span class="label">{t(lang, 'tag')}</span>
					<span class="chips">
						<a href={href(data.mode, null)} data-tag-link="" aria-current={data.tag === null ? 'true' : undefined}>{t(lang, 'allTags')}</a>
						{#each detail.tags as item (item.name)}
							<a href={href(data.mode, item.name)} data-tag-link={item.name} aria-current={item.name === data.tag ? 'true' : undefined}
								>@{item.name}<small>{formatNumber(item.entries)}</small></a
							>
						{/each}
					</span>
				</div>
			{/if}
		</div>

		<div class="copy">
			<code id="rule-line" data-line>{data.line}</code>
			<button type="button" data-copy="rule-line">{t(lang, 'copy')}</button>
		</div>
		<p class="alt">
			<a href={ruleUrl(data.origin, data.mode, detail.name, data.tag)} data-raw-link rel="nofollow">{t(lang, 'rawUrl')}</a>
			<a href={binaryUrl(data.origin, 'srs', detail.name, data.tag)} data-binary-link="srs" rel="nofollow">sing-box .srs</a>
			<a href={binaryUrl(data.origin, 'mrs', detail.name, data.tag)} data-binary-link="mrs" rel="nofollow">mihomo .mrs</a>
			{#if detail.formats.mrs?.dropped}<span>{t(lang, 'mrsDropped', { n: detail.formats.mrs.dropped })}</span>{/if}
		</p>

		<section class="sec">
			<h2>
				<span>{t(lang, 'preview')}</span>
				<span data-preview-total data-template={t(lang, 'previewTotal')}>{t(lang, 'previewTotal', { n: data.preview.total })}</span>
			</h2>
			<pre data-preview>{data.preview.lines.length ? data.preview.lines.join('\n') : t(lang, 'noRules')}</pre>
			<p class="more-row" data-more hidden={data.preview.total <= data.preview.lines.length}>
				<a class="more" href={ruleUrl(data.origin, data.mode, detail.name, data.tag)} data-raw-link data-template={t(lang, 'viewAll')} rel="nofollow"
					>{t(lang, 'viewAll', { n: data.preview.total })}</a
				>
			</p>
		</section>
	</div>

	<aside class="side">
		{#if detail.sources.length > 1}
			<section class="sec">
				<h2><span>{t(lang, 'sources')}</span></h2>
				<ul class="bars">
					{#each detail.sources.slice(0, 12) as source (source.name)}
						<li>
							<a href="/{source.name}">{source.name}</a>
							<i style="width: {Math.max(2, (source.entries / maxSource) * 100)}%"></i>
							<span class="n">{formatNumber(source.entries)}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#each [{ key: 'includes', items: data.includes }, { key: 'includedBy', items: data.includedBy }] as block (block.key)}
			{#if block.items.length}
				<section class="sec">
					<h2><span>{t(lang, block.key as 'includes' | 'includedBy')}</span><span>{block.items.length}</span></h2>
					<ul class="links">
						{#each block.items as item (item.name)}
							<li><a href="/{item.name}">{item.name}{#if item.rules !== null}<span class="n">{formatNumber(item.rules)}</span>{/if}</a></li>
						{/each}
					</ul>
				</section>
			{/if}
		{/each}
	</aside>
</main>
