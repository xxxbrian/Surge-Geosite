import type { Lang } from '#lib/i18n.ts';
import type { Theme } from '#lib/theme.ts';

declare global {
	namespace App {
		interface Locals {
			lang: Lang;
			theme: Theme | null;
		}
	}
}

export {};
