<script lang="ts">
	import { page } from '$app/state';
	import Head from '#lib/components/head.svelte';
	import { formatVersion } from '#lib/geosite.ts';
	import { formatNumber, t } from '#lib/i18n.ts';

	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const lang = $derived(data.lang);
	const query = $derived(((page.shallow?.url ?? page.url).searchParams.get('q') ?? '').trim().toLowerCase());
	const groups = $derived(data.groups.map((group) => ({
		...group,
		items: group.items.map((list) => ({ ...list, match: list.name.includes(query) })),
		match: group.items.some((list) => list.name.includes(query))
	})));
	const matches = $derived(groups.reduce((total, group) => total + group.items.filter((list) => list.match).length, 0));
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
		<span>{t(lang, 'usageLabel')}</span>
		<code>{data.origin.replace(/^https?:\/\//, '')}/geosite/<i>&lt;{t(lang, 'usageList')}&gt;</i></code>
		<span>{t(lang, 'usageHint')}</span>
		<a class="guide" href="/about">{t(lang, 'guide')}</a>
	</p>

	<nav class="jump" aria-label={t(lang, 'indexNav')}>
		{#each groups as group (group.key)}
			<a href="#g-{group.key}" data-group-link={group.key} hidden={!group.match}>{group.label}</a>
		{/each}
	</nav>

	<p class="empty" data-empty hidden={matches > 0}>
		{t(lang, 'noMatch', { q: query })}
		<a href="/">{t(lang, 'showAll')}</a>
	</p>

	{#each groups as group (group.key)}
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
