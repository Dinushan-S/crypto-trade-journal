import { fail } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { api } from '../../../../../convex/_generated/api';

export const load: PageServerLoad = async ({ params, locals: { convex } }) => {
	const { date } = params;

	const sessions = await convex.query(api.sessions.getSessions, {}).catch(() => []);
	const dateSessions = sessions.filter((s) => s.date === date);

	const byType = (type: string) => {
		const s = dateSessions.find((x) => x.session_type === type);
		return s ? { ...s, id: s._id } : null;
	};

	return {
		date,
		pre: byType('pre'),
		tcl: byType('tcl'),
		post: byType('post')
	};
};

export const actions: Actions = {
	save: async ({ request, params, locals: { convex } }) => {
		const form = await request.formData();
		const date = params.date;
		const session_type = form.get('session_type') as string;

		// Empty inputs become undefined, which clears the stored value on update.
		const text = (name: string) => (form.get(name) as string | null)?.trim() || undefined;
		const fields: Record<string, unknown> = { session_notes: text('notes') };

		if (session_type === 'pre') {
			fields.market_bias = text('market_bias');
			fields.key_levels = text('key_levels');
			fields.plan = text('plan');
			const watchlist = text('watchlist')
				?.split('\n')
				.map((line) => line.trim())
				.filter(Boolean);
			fields.watchlist = watchlist?.length ? watchlist : undefined;
		} else if (session_type === 'tcl') {
			fields.observations = text('observations');
			fields.active_trades = text('active_trades');
			fields.adjustments = text('adjustments');
		} else if (session_type === 'post') {
			fields.review = text('review');
			fields.mistakes = text('mistakes');
			fields.what_right = text('lessons');
			const rating = Number(form.get('emotion_rating'));
			fields.emotion_rating = rating >= 1 && rating <= 5 ? rating : undefined;
		}

		try {
			await convex.mutation(api.sessions.upsertSession, {
				date,
				session_type,
				status: 'completed',
				...fields
			});
			return { success: true };
		} catch (err) {
			return fail(500, { error: err instanceof Error ? err.message : String(err) });
		}
	}
};
