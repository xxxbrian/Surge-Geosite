<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { t, type Lang } from '#lib/i18n.ts';
	import { parseTheme, type Theme } from '#lib/theme.ts';

	let { lang, back, theme = $bindable() }: { lang: Lang; back: string; theme: Theme | null } = $props();
	let saving = $state(false);

	const save: SubmitFunction = ({ formData, cancel }) => {
		const next = parseTheme(formData.get('theme')?.toString());
		if (!next || saving) return cancel();
		const previous = theme;
		theme = next;
		saving = true;
		return ({ result }) => {
			if (result.type !== 'redirect') theme = previous;
			saving = false;
		};
	};
</script>

<form class="theme" method="post" action="/settings?/theme" use:enhance={save}>
	<input type="hidden" name="back" value={back} />
	<!-- CSS chooses the opposite of the current palette, including the system default without JS. -->
	<button type="submit" name="theme" value="dark" class="tool square to-dark" disabled={saving} aria-label={t(lang, 'themeToDark')}>
		<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
			<path d="M13.4 9.7A6 6 0 0 1 6.3 2.6a6 6 0 1 0 7.1 7.1Z" />
		</svg>
	</button>
	<button type="submit" name="theme" value="light" class="tool square to-light" disabled={saving} aria-label={t(lang, 'themeToLight')}>
		<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
			<circle cx="8" cy="8" r="3.1" />
			<path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" />
		</svg>
	</button>
</form>
