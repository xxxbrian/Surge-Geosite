<script lang="ts">
	import { page } from '$app/state';
	import { parseLang, t } from '#lib/i18n.ts';

	const lang = $derived(parseLang(page.data.lang));
</script>

<svelte:head>
	<title>{page.status} · Surge Geosite</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="doc narrow">
	<p class="eyebrow">{page.status}</p>
	<h1 class="name">{page.status === 404 ? t(lang, 'notFound') : t(lang, 'unavailable')}</h1>
	<p><a class="more" href="/">{t(lang, 'backHome')}</a></p>
</main>
