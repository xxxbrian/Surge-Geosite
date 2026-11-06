import { goto } from '$app/navigation';
import type { SubmitFunction } from '$app/forms';

/** Preferences refresh server data while keeping the reader's scroll position and focus. */
export const keepPage: SubmitFunction = () => async ({ result, update }) => {
	if (result.type === 'redirect') {
		await goto(result.location, { refreshAll: true, replace: true, reset: false });
	} else {
		await update();
	}
};
