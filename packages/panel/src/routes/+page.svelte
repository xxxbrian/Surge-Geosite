<script lang="ts">
	import Head from '#lib/components/head.svelte';
	import { formatVersion } from '#lib/geosite.ts';
	import { formatNumber, t } from '#lib/i18n.ts';

	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<Head meta={data.meta} />

<main class="home" data-directory>
	<section class="intro">
		<h1>Surge Geosite</h1>
		<p>{t(lang, 'tagline')}</p>
		<p class="facts">
			<span>{t(lang, 'listsCount', { n: data.stats.lists })}</span>
			<span>{t(lang, 'rulesCount', { n: data.stats.rules.balanced })}</span>
			<span>{t(lang, 'upstream', { v: formatVersion(data.tag) })}</span>
		</p>
	</section>

	<p class="usage">
		<code>[Rule] RULE-SET,{data.origin}/geosite/<i>&lt;{t(lang, 'usageList')}&gt;</i>,PROXY</code>
		<span>{t(lang, 'usageTag')} <code>google<i>@cn</i></code></span>
		<span>{t(lang, 'usageMode')} <code>/geosite/<i>strict</i>/google</code></span>
		<span>sing-box <code>/geosite-srs/google</code></span>
		<span>mihomo <code>/geosite-mrs/google</code></span>
	</p>

	<nav class="jump" aria-label={t(lang, 'indexNav')}>
		{#each data.groups as group (group.key)}
			<a href="#g-{group.key}" data-group-link={group.key} hidden={!group.match}>{group.label}</a>
		{/each}
	</nav>

	<p class="empty" data-empty hidden={data.matches > 0}>
		{t(lang, 'noMatch', { q: data.query })}
		<a href="/">{t(lang, 'showAll')}</a>
	</p>

	{#each data.groups as group (group.key)}
		<section class="group" id="g-{group.key}" data-group={group.key} hidden={!group.match}>
			<h2>{group.label}</h2>
			<ul class="cols">
				{#each group.items as list (list.name)}
					<li data-name={list.name} hidden={!list.match}><a href="/{list.name}"><span>{list.name}</span><span class="n">{formatNumber(list.rules)}</span></a></li>
				{/each}
			</ul>
		</section>
	{/each}
</main>
