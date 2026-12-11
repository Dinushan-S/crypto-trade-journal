import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { api } from '../../../../../convex/_generated/api';

export const load: PageServerLoad = async ({ locals: { convex } }) => ({
	spot: await convex
		.action(api.portfolio.spot, {})
		.catch(() => ({ error: 'Could not load the Spot portfolio.' })),
	sync: await convex.query(api.binanceSpotState.status, { now: Date.now() }).catch(() => null)
});

export const actions: Actions = {
	sync: async ({ locals: { convex } }) => {
		try {
			await convex.mutation(api.binanceSpotState.syncNow, {});
			return { syncRequested: true };
		} catch {
			return fail(400, { syncError: 'Could not start the Spot history sync.' });
		}
	}
};
