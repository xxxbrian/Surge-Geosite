export type Theme = 'light' | 'dark';

export function parseTheme(value: string | null | undefined): Theme | null {
	return value === 'light' || value === 'dark' ? value : null;
}

/** What the toggle offers next; without a cookie it offers dark, the non-default. */
export function nextTheme(theme: Theme | null): Theme {
	return theme === 'dark' ? 'light' : 'dark';
}
