import { site } from '#lib/server/api.ts';

import type { LayoutServerLoad } from './$types';

// Pages are rendered on the server only; /enhance.js adds search, copy and switching.
export const csr = false;

export const load: LayoutServerLoad = ({ locals }) => ({ lang: locals.lang, theme: locals.theme, origin: site().origin });
