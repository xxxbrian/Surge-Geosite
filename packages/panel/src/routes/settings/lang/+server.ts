import { redirect } from '@sveltejs/kit';

import { parseLang } from '#lib/i18n.ts';

import type { RequestHandler } from './$types';

const ONE_YEAR = 60 * 60 * 24 * 365;

export const POST: RequestHandler = async ({ request, cookies }) => {
	const form = await request.formData();
	cookies.set('lang', parseLang(form.get('lang')?.toString()), { path: '/', maxAge: ONE_YEAR, sameSite: 'lax', httpOnly: true });
	const back = form.get('back')?.toString() ?? '/';
	// Only same-site paths; `//host` would leave the site.
	redirect(303, back.startsWith('/') && !back.startsWith('//') ? back : '/');
};
