<script lang="ts">
	import '#lib/app.css';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import CloudflareIcon from '#lib/components/cloudflare-icon.svelte';
	import GitHubIcon from '#lib/components/github-icon.svelte';
	import Search from '#lib/components/search.svelte';
	import ThemeToggle from '#lib/components/theme-toggle.svelte';
	import { keepPage } from '#lib/forms.ts';
	import { htmlLang, t } from '#lib/i18n.ts';

	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const lang = $derived(data.lang);
	let theme = $derived(data.theme);
	const url = $derived(page.shallow?.url ?? page.url);
	const back = $derived(`${url.pathname}${url.search}${url.hash}`);

	// The server supplies these on first render; keep the document root in sync after navigation.
	$effect(() => {
		document.documentElement.lang = htmlLang(data.lang);
		if (theme) document.documentElement.dataset.theme = theme;
		else delete document.documentElement.dataset.theme;
	});
</script>

<header class="top">
	<a class="brand" href="/">Surge Geosite</a>
	<Search {lang} />
	<nav class="tools">
		<a class="tool" href="https://ip.bojin.co/split-tunnel" rel="noopener" target="_blank">{t(lang, 'ipCheck')}</a>
		<form class="seg" method="post" action="/settings?/lang" use:enhance={keepPage} aria-label={t(lang, 'language')}>
			<input type="hidden" name="back" value={back} />
			<button name="lang" value="zh" aria-pressed={lang === 'zh'}>中</button>
			<button name="lang" value="en" aria-pressed={lang === 'en'}>EN</button>
		</form>
		<ThemeToggle {lang} {back} bind:theme />
		<a class="tool square" href="https://github.com/xxxbrian/Surge-Geosite" rel="noopener" target="_blank" aria-label="GitHub">
			<GitHubIcon />
		</a>
	</nav>
</header>

{@render children()}

<footer class="foot">
	<span class="credit">{t(lang, 'poweredBy')} <span class="vendor"><CloudflareIcon />Cloudflare</span></span>
	<span class="sep" aria-hidden="true">|</span>
	<a class="open" href="https://github.com/xxxbrian/Surge-Geosite" rel="noopener" target="_blank">
		<GitHubIcon />{t(lang, 'openSource')}
	</a>
	<span class="foot-nav"><a href="/about">{t(lang, 'guide')}</a><a href="/llms.txt">llms.txt</a><a href="/sitemap.xml">sitemap.xml</a></span>
</footer>
