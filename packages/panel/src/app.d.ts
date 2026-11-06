import type { Lang } from '#lib/i18n.ts';

declare global {
	namespace App {
		interface Locals {
			lang: Lang;
		}
	}
}

export {};
