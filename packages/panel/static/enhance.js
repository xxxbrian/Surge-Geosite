// Progressive enhancement for server-rendered pages. Without it, search submits a form,
// and mode and tag switches are plain links; with it, both update the page in place.
// Rule URLs mirror src/lib/geosite.ts.
(() => {
	const PREVIEW_LINES = 200;
	const search = document.querySelector('[data-search]');
	const directory = document.querySelector('[data-directory]');
	const list = document.querySelector('[data-list]');

	// Copy buttons: data-copy-url names the link whose full URL is copied.
	document.addEventListener('click', async (event) => {
		const button = event.target instanceof Element ? event.target.closest('[data-copy-url]') : null;
		const link = button && document.querySelector(`[data-url="${button.dataset.copyUrl}"]`);
		if (!link) return;
		try {
			await navigator.clipboard.writeText(link.href);
		} catch {
			const range = document.createRange();
			range.selectNodeContents(link);
			const selection = getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
		}
		button.dataset.done = '';
		clearTimeout(button.doneTimer);
		button.doneTimer = setTimeout(() => delete button.dataset.done, 1200);
	});

	// The theme form works without script; with it, the palette switches in place and the
	// cookie the server would have set is written directly.
	const themeForm = document.querySelector('[data-theme-form]');
	const themeButton = themeForm?.querySelector('button[name="theme"]');
	if (themeForm && themeButton) {
		themeForm.addEventListener('submit', (event) => {
			event.preventDefault();
			const current =
				document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
			const theme = current === 'dark' ? 'light' : 'dark';
			document.documentElement.dataset.theme = theme;
			themeButton.value = theme === 'dark' ? 'light' : 'dark';
			document.cookie = `theme=${theme}; path=/; max-age=31536000; samesite=lax`;
		});
	}

	if (search && directory) {
		const items = [...directory.querySelectorAll('[data-name]')];
		const groups = [...directory.querySelectorAll('[data-group]')];
		const empty = directory.querySelector('[data-empty]');
		const apply = () => {
			const query = search.value.trim().toLowerCase();
			for (const item of items) item.hidden = Boolean(query) && !item.dataset.name.includes(query);
			let shown = 0;
			for (const group of groups) {
				const visible = group.querySelector('[data-name]:not([hidden])') !== null;
				group.hidden = !visible;
				const link = directory.querySelector(`[data-group-link="${group.dataset.group}"]`);
				if (link) link.hidden = !visible;
				if (visible) shown += 1;
			}
			if (empty) empty.hidden = shown > 0;
			const url = new URL(location.href);
			if (query) url.searchParams.set('q', query);
			else url.searchParams.delete('q');
			history.replaceState(null, '', url);
		};
		search.form?.addEventListener('submit', (event) => {
			event.preventDefault();
			const first = directory.querySelector('[data-name]:not([hidden]) a');
			if (first && search.value.trim()) location.href = first.href;
		});
		search.addEventListener('input', apply);
	}

	if (list) {
		const counts = JSON.parse(list.querySelector('[data-counts]')?.textContent ?? '{}');
		const state = { name: list.dataset.list, origin: list.dataset.origin, mode: list.dataset.mode, tag: list.dataset.tag || null };
		const nf = new Intl.NumberFormat('en-US');
		const preview = list.querySelector('[data-preview]');
		const total = list.querySelector('[data-preview-total]');
		const more = list.querySelector('[data-more]');
		let pending = null;

		const id = () => (state.tag ? `${state.name}@${state.tag}` : state.name);
		const urlFor = (client) =>
			client === 'surge'
				? `${state.origin}/geosite/${state.mode === 'balanced' ? '' : `${state.mode}/`}${id()}`
				: `${state.origin}/geosite-${client}/${id()}`;
		const setCurrent = (element, current) => {
			if (current) element.setAttribute('aria-current', 'true');
			else element.removeAttribute('aria-current');
		};
		const countFor = (mode) => (state.tag ? (counts.filters?.[state.tag]?.[mode] ?? 0) : (counts.rules?.[mode] ?? 0));

		const render = () => {
			for (const link of list.querySelectorAll('[data-url]')) {
				link.href = urlFor(link.dataset.url);
				link.textContent = link.href.replace(/^https?:\/\//, '');
			}
			for (const link of list.querySelectorAll('[data-raw-link]')) link.href = urlFor('surge');
			for (const link of list.querySelectorAll('[data-mode-link]')) {
				const mode = link.dataset.modeLink;
				setCurrent(link, mode === state.mode);
				link.querySelector('small').textContent = nf.format(countFor(mode));
			}
			for (const link of list.querySelectorAll('[data-tag-link]')) {
				setCurrent(link, (link.dataset.tagLink || null) === state.tag);
			}
			const count = list.querySelector('[data-rule-count]');
			if (count) count.textContent = nf.format(countFor(state.mode));
			const url = new URL(location.href);
			url.searchParams.delete('mode');
			url.searchParams.delete('tag');
			if (state.mode !== 'balanced') url.searchParams.set('mode', state.mode);
			if (state.tag) url.searchParams.set('tag', state.tag);
			history.replaceState(null, '', url);
		};

		const loadPreview = async () => {
			pending?.abort();
			const controller = new AbortController();
			pending = controller;
			preview.setAttribute('aria-busy', 'true');
			try {
				// Same-origin path: the API worker answers it in production, the panel proxies it in development.
				const response = await fetch(`/geosite/${state.mode}/${encodeURIComponent(id())}`, { signal: controller.signal });
				const lines = (await response.text()).split('\n').filter(Boolean);
				if (pending !== controller) return;
				preview.textContent = lines.length ? lines.slice(0, PREVIEW_LINES).join('\n') : list.dataset.noRules;
				total.textContent = total.dataset.template.replace('{n}', nf.format(lines.length));
				more.hidden = lines.length <= PREVIEW_LINES;
				const view = more.querySelector('a');
				view.textContent = view.dataset.template.replace('{n}', nf.format(lines.length));
			} catch (error) {
				if (error?.name !== 'AbortError') location.href = `${location.pathname}${location.search}`;
			} finally {
				if (pending === controller) preview.removeAttribute('aria-busy');
			}
		};

		list.addEventListener('click', (event) => {
			const link = event.target instanceof Element ? event.target.closest('[data-mode-link], [data-tag-link]') : null;
			if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
			event.preventDefault();
			if (link.dataset.modeLink) state.mode = link.dataset.modeLink;
			else state.tag = link.dataset.tagLink || null;
			render();
			void loadPreview();
		});
	}
})();
