<script lang="ts">
	import '#lib/app.css';
	import { page } from '$app/state';
	import { t } from '#lib/i18n.ts';

	let { data, children } = $props();
	const lang = $derived(data.lang);
	const back = $derived(`${page.url.pathname}${page.url.search}`);
	const query = $derived(page.url.pathname === '/' ? (page.url.searchParams.get('q') ?? '') : '');
</script>

<header class="top">
	<a class="brand" href="/">Surge Geosite</a>
	<form class="search" action="/" method="get" role="search">
		<input
			type="search"
			name="q"
			value={query}
			placeholder={t(lang, 'search')}
			aria-label={t(lang, 'searchLabel')}
			autocomplete="off"
			spellcheck="false"
			data-search
		/>
	</form>
	<nav class="tools">
		<a class="tool" href="https://ip.bojin.co/split-tunnel" rel="noopener" target="_blank">{t(lang, 'ipCheck')}</a>
		<form class="seg" method="post" action="/settings/lang" aria-label={t(lang, 'language')}>
			<input type="hidden" name="back" value={back} />
			<button name="lang" value="zh" aria-pressed={lang === 'zh'}>中</button>
			<button name="lang" value="en" aria-pressed={lang === 'en'}>EN</button>
		</form>
		<a class="tool" href="https://github.com/xxxbrian/Surge-Geosite" rel="noopener" target="_blank">GitHub</a>
	</nav>
</header>

{@render children()}

<footer class="foot">
	<span>{t(lang, 'dataFrom')} <a href="https://github.com/v2fly/domain-list-community" rel="noopener" target="_blank">v2fly/domain-list-community</a></span>
	<a href="/llms.txt">llms.txt</a>
	<a href="/sitemap.xml">sitemap</a>
</footer>
