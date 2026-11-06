import { redirect } from '@sveltejs/kit';

import { parseTheme } from '#lib/theme.ts';

import type { RequestHandler } from './$types';

const ONE_YEAR = 60 * 60 * 24 * 365;

export const POST: RequestHandler = async ({ request, cookies }) => {
	const form = await request.formData();
	const theme = parseTheme(form.get('theme')?.toString());
	// Not httpOnly: the page script switches the theme in place and writes the same cookie.
	if (theme) cookies.set('theme', theme, { path: '/', maxAge: ONE_YEAR, sameSite: 'lax', httpOnly: false });
	const back = form.get('back')?.toString() ?? '/';
	// Only same-site paths; `//host` would leave the site.
	redirect(303, back.startsWith('/') && !back.startsWith('//') ? back : '/');
};
