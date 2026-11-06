/**
 * Pages change only when upstream publishes, so the edge may keep them for five minutes.
 * Language and theme come from cookies, hence `Vary: Cookie`.
 */
export const PAGE_HEADERS = {
	'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=60',
	vary: 'cookie'
} as const;
