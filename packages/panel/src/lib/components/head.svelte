<script lang="ts">
	import { inlineJson, type PageMeta } from '#lib/seo.ts';

	let { meta }: { meta: PageMeta } = $props();
</script>

<svelte:head>
	<title>{meta.title}</title>
	<meta name="description" content={meta.description} />
	{#if meta.canonical}<link rel="canonical" href={meta.canonical} />{/if}
	<meta property="og:type" content={meta.ogType ?? 'website'} />
	<meta property="og:site_name" content="Surge Geosite" />
	<meta property="og:title" content={meta.title} />
	<meta property="og:description" content={meta.description} />
	<meta property="og:url" content={meta.url} />
	{@html `<script type="application/ld+json">${inlineJson(meta.jsonLd)}</script>`}
</svelte:head>
