export const MODES = ['strict', 'balanced', 'full'] as const;
export type Mode = (typeof MODES)[number];
export const DEFAULT_MODE: Mode = 'balanced';
export const PREVIEW_LINES = 200;

export function isMode(value: string | null | undefined): value is Mode {
	return MODES.includes(value as Mode);
}

/** `google`, `google@cn` */
export function listId(name: string, tag: string | null): string {
	return tag ? `${name}@${tag}` : name;
}

/** Public rule set URL; the default mode keeps the short form. */
export function ruleUrl(origin: string, mode: Mode, name: string, tag: string | null): string {
	return `${origin}/geosite/${mode === DEFAULT_MODE ? '' : `${mode}/`}${listId(name, tag)}`;
}

export function binaryUrl(origin: string, format: 'srs' | 'mrs', name: string, tag: string | null): string {
	return `${origin}/geosite-${format}/${listId(name, tag)}`;
}

/** The policy a Surge user most likely wants for a list: block ads, go direct for CN, proxy the rest. */
export function policyFor(name: string, tag: string | null): 'REJECT' | 'DIRECT' | 'PROXY' {
	if (tag === 'ads' || /(^|-)ads($|-)/.test(name)) return 'REJECT';
	if (tag === 'cn' || name === 'cn' || name.endsWith('-cn')) return 'DIRECT';
	return 'PROXY';
}

export function ruleSetLine(origin: string, mode: Mode, name: string, tag: string | null): string {
	return `RULE-SET,${ruleUrl(origin, mode, name, tag)},${policyFor(name, tag)}`;
}

export interface Group<T> {
	key: string;
	label: string;
	items: T[];
}

/** Groups names by first character: digits together, then each letter. */
export function groupByInitial<T extends { name: string }>(items: readonly T[]): Group<T>[] {
	const groups = new Map<string, Group<T>>();
	for (const item of items) {
		const first = item.name[0] ?? '';
		const key = /[a-z]/.test(first) ? first : '0-9';
		let group = groups.get(key);
		if (!group) {
			group = { key, label: key === '0-9' ? '0–9' : key.toUpperCase(), items: [] };
			groups.set(key, group);
		}
		group.items.push(item);
	}
	return [...groups.values()].sort((left, right) =>
		left.key === '0-9' ? -1 : right.key === '0-9' ? 1 : left.key < right.key ? -1 : 1
	);
}

/** Upstream tags are release timestamps (`20261104112839`); shows them as `2026-11-04 11:28`. */
export function formatVersion(tag: string): string {
	const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\d{2}$/.exec(tag);
	return match ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}` : tag;
}

export function firstLines(text: string, limit: number): { lines: string[]; total: number } {
	const all = text.split('\n').filter((line) => line.length > 0);
	return { lines: all.slice(0, limit), total: all.length };
}
