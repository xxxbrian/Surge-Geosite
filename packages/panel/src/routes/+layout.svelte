<script lang="ts">
	import '#lib/app.css';
	import { page } from '$app/state';
	import CloudflareIcon from '#lib/components/cloudflare-icon.svelte';
	import GitHubIcon from '#lib/components/github-icon.svelte';
	import { t } from '#lib/i18n.ts';
	import { nextTheme } from '#lib/theme.ts';

	let { data, children } = $props();
	const lang = $derived(data.lang);
	const back = $derived(`${page.url.pathname}${page.url.search}`);
	const query = $derived(page.url.pathname === '/' ? (page.url.searchParams.get('q') ?? '') : '');
	const next = $derived(nextTheme(data.theme));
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
		<form class="theme" method="post" action="/settings/theme" data-theme-form>
			<input type="hidden" name="back" value={back} />
			<button type="submit" name="theme" value={next} class="tool square" data-theme-toggle>
				<span class="to-dark">
					<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
						<path d="M13.4 9.7A6 6 0 0 1 6.3 2.6a6 6 0 1 0 7.1 7.1Z" />
					</svg>
					<span class="sr-only">{t(lang, 'themeToDark')}</span>
				</span>
				<span class="to-light">
					<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
						<circle cx="8" cy="8" r="3.1" />
						<path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" />
					</svg>
					<span class="sr-only">{t(lang, 'themeToLight')}</span>
				</span>
			</button>
		</form>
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
