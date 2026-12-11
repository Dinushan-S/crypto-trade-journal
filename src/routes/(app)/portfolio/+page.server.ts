import type { PageServerLoad } from './$types';
import { api } from '../../../../convex/_generated/api';

export const load: PageServerLoad = async ({ locals: { convex } }) => ({
	futures: await convex
		.action(api.portfolio.futures, {})
		.catch(() => ({ error: 'Could not load the Futures portfolio.' }))
});
