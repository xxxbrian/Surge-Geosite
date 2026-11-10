<script lang="ts">
	import { onDestroy } from 'svelte';
	import CopyIcon from '#lib/components/copy-icon.svelte';
	import { displayUrl, type Client } from '#lib/geosite.ts';
	import { t, type Lang } from '#lib/i18n.ts';

	let { client, url, lang }: { client: { key: Client; label: string; copyLabel: string }; url: string; lang: Lang } = $props();
	let link: HTMLAnchorElement;
	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			clearTimeout(timer);
			timer = setTimeout(() => (copied = false), 1200);
		} catch {
			// If clipboard access is unavailable, select the visible URL for manual copying.
			const range = document.createRange();
			range.selectNodeContents(link);
			const selection = getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
		}
	}

	onDestroy(() => clearTimeout(timer));
</script>

<li>
	<span class="client">{client.label}</span>
	<a bind:this={link} class="url" href={url} data-url={client.key} rel="nofollow" data-sveltekit-reload>{displayUrl(url)}</a>
	<button type="button" class="icon" onclick={copy} data-copy-url={client.key} data-done={copied ? '' : undefined} aria-label={t(lang, 'copyLink', { client: client.copyLabel })}>
		<CopyIcon />
	</button>
</li>
