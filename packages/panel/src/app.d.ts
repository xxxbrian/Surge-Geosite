import type { Group } from '#lib/geosite.ts';
import type { Lang } from '#lib/i18n.ts';
import type { Theme } from '#lib/theme.ts';

declare global {
	namespace App {
		interface PageData {
			groups?: Group<{ name: string; rules: number }>[];
		}

		interface Locals {
			lang: Lang;
			theme: Theme | null;
		}
	}
}

export {};
