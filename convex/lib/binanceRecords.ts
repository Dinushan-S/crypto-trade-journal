import { v } from 'convex/values';

export const binanceFill = v.object({
	fillId: v.string(),
	orderId: v.string(),
	symbol: v.string(),
	time: v.number(),
	side: v.union(v.literal('BUY'), v.literal('SELL')),
	positionSide: v.union(v.literal('BOTH'), v.literal('LONG'), v.literal('SHORT')),
	quantity: v.number(),
	price: v.number(),
	realized: v.number(),
	commission: v.number(),
	commissionAsset: v.string()
});

export const binanceForceOrder = v.object({
	orderId: v.string(),
	symbol: v.string(),
	type: v.union(v.literal('LIQUIDATION'), v.literal('ADL')),
	status: v.string(),
	time: v.number(),
	updatedAt: v.number(),
	quantity: v.number(),
	price: v.number()
});

export const DAY = 86_400_000;
export const jobArgs = { userId: v.string(), generation: v.number(), cursor: v.number() };

export function isJournalCurrency(asset: string) {
	return asset === 'USDT' || asset === 'USDC';
}

export const p2pJobArgs = { userId: v.string(), leaseUntil: v.number() };

export const spotFill = v.object({
	symbol: v.string(),
	base: v.string(),
	quote: v.string(),
	fillId: v.number(),
	orderId: v.number(),
	time: v.number(),
	isBuyer: v.boolean(),
	qty: v.number(),
	price: v.number(),
	quoteQty: v.number(),
	commission: v.number(),
	commissionAsset: v.string(),
	quoteUsd: v.optional(v.number()),
	feeUsd: v.optional(v.number())
});

export const spotJobArgs = { userId: v.string(), leaseUntil: v.number() };
