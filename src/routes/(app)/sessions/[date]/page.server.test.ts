// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { actions } from './+page.server';

const save = async (entries: Record<string, string>) => {
	const mutation = vi.fn().mockResolvedValue('id');
	const body = new FormData();
	for (const [k, v] of Object.entries(entries)) body.set(k, v);
	await actions.save({
		request: new Request('http://localhost/sessions/2026-11-13?/save', { method: 'POST', body }),
		params: { date: '2026-11-13' },
		locals: { convex: { mutation } }
	} as unknown as Parameters<typeof actions.save>[0]);
	return mutation.mock.calls[0][1];
};

it('saves every pre-session field, splitting the watchlist into lines', async () => {
	expect(
		await save({
			session_type: 'pre',
			market_bias: 'Bullish',
			key_levels: '64k support',
			watchlist: 'BTC breakout\n\n ETH ',
			plan: 'Wait for retest',
			notes: 'Calm'
		})
	).toMatchObject({
		date: '2026-11-13',
		session_type: 'pre',
		market_bias: 'Bullish',
		key_levels: '64k support',
		watchlist: ['BTC breakout', 'ETH'],
		plan: 'Wait for retest',
		session_notes: 'Calm'
	});
});

it('saves the post-session review and clears blank fields and bad ratings', async () => {
	const args = await save({
		session_type: 'post',
		review: 'Followed plan',
		mistakes: '',
		lessons: 'Size down',
		emotion_rating: '9'
	});
	expect(args).toMatchObject({ review: 'Followed plan', what_right: 'Size down' });
	expect(args.mistakes).toBeUndefined();
	expect(args.emotion_rating).toBeUndefined();
});
