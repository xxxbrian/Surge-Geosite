import { fail, redirect } from '@sveltejs/kit';

import { parseLang } from '#lib/i18n.ts';
import { parseTheme } from '#lib/theme.ts';

import type { Actions, PageServerLoad } from './$types';

const COOKIE_OPTIONS = { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true } as const;

function returnTo(form: FormData): string {
	const back = form.get('back')?.toString() ?? '/';
	return back.startsWith('/') && !back.startsWith('//') && !back.includes('\\') ? back : '/';
}

export const load: PageServerLoad = () => redirect(303, '/');

export const actions = {
	lang: async ({ request, cookies, locals }) => {
		const form = await request.formData();
		locals.lang = parseLang(form.get('lang')?.toString());
		cookies.set('lang', locals.lang, COOKIE_OPTIONS);
		redirect(303, returnTo(form));
	},
	theme: async ({ request, cookies, locals }) => {
		const form = await request.formData();
		const theme = parseTheme(form.get('theme')?.toString());
		if (!theme) return fail(400);
		locals.theme = theme;
		cookies.set('theme', theme, COOKIE_OPTIONS);
		redirect(303, returnTo(form));
	}
} satisfies Actions;
