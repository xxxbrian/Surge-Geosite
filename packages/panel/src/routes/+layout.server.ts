import { site } from '#lib/server/api.ts';

import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({ lang: locals.lang, theme: locals.theme, origin: site().origin });
