<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { viewPath } from '#lib/geosite.ts';
	import { t, type Lang } from '#lib/i18n.ts';

	let { lang }: { lang: Lang } = $props();
	const url = $derived(page.shallow?.url ?? page.url);
	const query = $derived(url.pathname === '/' ? (url.searchParams.get('q') ?? '') : '');

	function search(event: Event & { currentTarget: HTMLInputElement }) {
		if (page.url.pathname !== '/') return;
		const target = new URL(url.href);
		if (event.currentTarget.value) target.searchParams.set('q', event.currentTarget.value);
		else target.searchParams.delete('q');
		// All names are already loaded. Keep filtering local and let SvelteKit own the URL.
		void goto(target, { shallow: true, replace: true, reset: false });
	}

	function submit(event: SubmitEvent) {
		if (page.url.pathname !== '/') return;
		const value = query.trim().toLowerCase();
		if (!value) return;
		for (const group of page.data.groups ?? []) {
			const first = group.items.find((list) => list.name.includes(value));
			if (!first) continue;
			event.preventDefault();
			void goto(viewPath(first.name));
			return;
		}
	}
</script>

<form class="search" action="/" method="get" role="search" onsubmit={submit}>
	<input
		type="search"
		name="q"
		value={query}
		placeholder={t(lang, 'search')}
		aria-label={t(lang, 'searchLabel')}
		autocomplete="off"
		spellcheck="false"
		oninput={search}
	/>
</form>
