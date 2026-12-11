import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';

export async function tradeTransactionCosts(ctx: Pick<QueryCtx, 'db'>, trade: Doc<'trades'>) {
	if (trade.source !== 'futures_import' || !trade.order_id || trade.is_group) return trade;
	const matches = await ctx.db
		.query('trades')
		.withIndex('by_userId_and_order_id', (q) =>
			q.eq('userId', trade.userId).eq('order_id', trade.order_id)
		)
		.take(2);
	if (matches.length !== 1) return trade;
	const totals = await ctx.db
		.query('transaction_order_totals')
		.withIndex('by_userId_and_order_id', (q) =>
			q.eq('userId', trade.userId).eq('order_id', trade.order_id!)
		)
		.unique();
	if (!totals) return trade;
	const fee = Math.max(trade.fee ?? 0, -totals.commission);
	const liquidation_fee = -totals.clearance;
	return {
		...trade,
		recorded_fee: trade.fee,
		fee,
		liquidation_fee,
		net_pnl: (trade.pnl ?? 0) - fee - liquidation_fee,
		transaction_costs_matched: true
	};
}
