import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
import { formatDuration, positionTimes } from './lib/positionOpen';

const QUARTER_HOUR = 900_000;

// Fills in duration and the real entry date/time on synced trades from stored Binance fills.
// Runs after each completed sync. Never overwrites a duration or an entry date you edited.
export const apply = internalMutation({
	args: { userId: v.string() },
	handler: async (ctx, { userId }) => {
		// ponytail: reads every stored fill in one transaction (~500/month); batch by symbol past ~15k fills.
		const fills = [];
		for await (const fill of ctx.db
			.query('binance_fills')
			.withIndex('by_userId_and_symbol_and_fillId', (q) => q.eq('userId', userId)))
			fills.push(fill);
		// The index orders fill IDs as strings ("999" after "1000"); same-ms fills must stay in Binance's numeric order.
		fills.sort(
			(a, b) =>
				a.fillId.length - b.fillId.length ||
				(a.fillId < b.fillId ? -1 : a.fillId > b.fillId ? 1 : 0)
		);
		let updated = 0;
		for (const [orderKey, { openedAt, closedAt }] of positionTimes(fills)) {
			const trade = await ctx.db
				.query('trades')
				.withIndex('by_userId_and_order_id', (q) => q.eq('userId', userId).eq('order_id', orderKey))
				.first();
			if (!trade || trade.is_group) continue;
			const patch: { duration?: string; date?: string; time?: string } = {};
			if (trade.duration === undefined) patch.duration = formatDuration(closedAt - openedAt);
			// Entry date still equals the close (the import default): shift the open time into the trade's own timezone.
			if (
				!trade.parent_trade_id &&
				trade.time_closed &&
				trade.date === trade.date_closed &&
				trade.time === trade.time_closed
			) {
				const offset =
					Math.round(
						(Date.parse(trade.date_closed + 'T' + trade.time_closed + 'Z') - closedAt) /
							QUARTER_HOUR
					) * QUARTER_HOUR;
				if (Math.abs(offset) <= 14 * 3_600_000) {
					const open = new Date(openedAt + offset).toISOString();
					if (open.slice(0, 10) !== trade.date || open.slice(11, 19) !== trade.time)
						Object.assign(patch, { date: open.slice(0, 10), time: open.slice(11, 19) });
				}
			}
			if (Object.keys(patch).length) {
				await ctx.db.patch(trade._id, patch);
				updated++;
			}
		}
		return updated;
	}
});
