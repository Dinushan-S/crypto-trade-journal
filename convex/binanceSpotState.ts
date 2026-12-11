import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import {
	internalMutation,
	internalQuery,
	mutation,
	query,
	type MutationCtx,
	type QueryCtx
} from './_generated/server';
import { configuredOwner } from './binanceState';
import { spotFill, spotJobArgs } from './lib/binanceRecords';

const LEASE = 10 * 60_000;
const FULL_SCAN_EVERY = 7 * 86_400_000;

function getState(ctx: QueryCtx, userId: string) {
	return ctx.db
		.query('binance_spot_sync')
		.withIndex('by_userId', (q) => q.eq('userId', userId))
		.unique();
}

async function enqueue(ctx: MutationCtx, userId: string, forceFull: boolean) {
	const now = Date.now();
	const state = await getState(ctx, userId);
	if (state && state.leaseUntil > now) return;
	const leaseUntil = now + LEASE;
	const full = forceFull || !state?.lastFullScanAt || state.lastFullScanAt < now - FULL_SCAN_EVERY;
	if (state) await ctx.db.patch(state._id, { leaseUntil, error: undefined });
	else await ctx.db.insert('binance_spot_sync', { userId, leaseUntil });
	await ctx.scheduler.runAfter(0, internal.binanceSpotSync.run, {
		userId,
		leaseUntil,
		full,
		offset: 0
	});
}

export const status = query({
	args: { now: v.number() },
	handler: async (ctx, { now }) => {
		const userId = await getAuthUserId(ctx);
		if (!userId || userId !== configuredOwner()) return null;
		const state = await getState(ctx, userId);
		const running = (state?.leaseUntil ?? 0) > now;
		return {
			running,
			lastSuccessAt: state?.lastSuccessAt ?? null,
			lastFullScanAt: state?.lastFullScanAt ?? null,
			error:
				state?.error ??
				(state?.leaseUntil && !running
					? 'The Spot sync was interrupted. It will resume on the next run.'
					: null)
		};
	}
});

export const syncNow = mutation({
	args: {},
	handler: async (ctx) => {
		const userId = await getAuthUserId(ctx);
		if (!userId || userId !== configuredOwner())
			throw new Error('Binance Spot sync is unavailable for this account.');
		await enqueue(ctx, userId, true);
	}
});

export const scheduledSync = internalMutation({
	args: {},
	handler: async (ctx) => {
		const userId = configuredOwner();
		if (userId) await enqueue(ctx, userId, false);
	}
});

async function activeJob(ctx: QueryCtx, userId: string, leaseUntil: number) {
	if (userId !== configuredOwner()) return null;
	const state = await getState(ctx, userId);
	return state && state.leaseUntil === leaseUntil && leaseUntil > Date.now() ? state : null;
}

/** Renews the lease at the start of each run and returns the saved cursors, or null when the job is stale. */
export const startRun = internalMutation({
	args: spotJobArgs,
	handler: async (ctx, { userId, leaseUntil }) => {
		const state = await activeJob(ctx, userId, leaseUntil);
		if (!state) return null;
		const renewed = Date.now() + LEASE;
		await ctx.db.patch(state._id, { leaseUntil: renewed });
		const pairs = await ctx.db
			.query('binance_spot_pairs')
			.withIndex('by_userId_and_symbol', (q) => q.eq('userId', userId))
			.collect();
		return {
			leaseUntil: renewed,
			cursors: Object.fromEntries(pairs.map((pair) => [pair.symbol, pair.nextFromId]))
		};
	}
});

/** Saves one page of fills and moves that pair's cursor. Returns the renewed lease, or null when the job is stale. */
export const saveFills = internalMutation({
	args: { ...spotJobArgs, symbol: v.string(), nextFromId: v.number(), fills: v.array(spotFill) },
	handler: async (ctx, { userId, leaseUntil, symbol, nextFromId, fills }) => {
		const state = await activeJob(ctx, userId, leaseUntil);
		if (!state) return null;
		for (const fill of fills) {
			if (fill.symbol !== symbol) throw new Error('Spot fill symbol mismatch.');
			const existing = await ctx.db
				.query('binance_spot_fills')
				.withIndex('by_userId_and_symbol_and_fillId', (q) =>
					q.eq('userId', userId).eq('symbol', symbol).eq('fillId', fill.fillId)
				)
				.unique();
			if (!existing) await ctx.db.insert('binance_spot_fills', { userId, ...fill });
		}
		const pair = await ctx.db
			.query('binance_spot_pairs')
			.withIndex('by_userId_and_symbol', (q) => q.eq('userId', userId).eq('symbol', symbol))
			.unique();
		if (pair) await ctx.db.patch(pair._id, { nextFromId: Math.max(pair.nextFromId, nextFromId) });
		else if (fills.length)
			await ctx.db.insert('binance_spot_pairs', { userId, symbol, nextFromId });
		const renewed = Date.now() + LEASE;
		await ctx.db.patch(state._id, { leaseUntil: renewed });
		return renewed;
	}
});

export const finish = internalMutation({
	args: { ...spotJobArgs, full: v.boolean(), error: v.optional(v.string()) },
	handler: async (ctx, { userId, leaseUntil, full, error }) => {
		const state = await activeJob(ctx, userId, leaseUntil);
		if (!state) return;
		const now = Date.now();
		await ctx.db.patch(state._id, {
			leaseUntil: 0,
			error,
			...(error ? {} : { lastSuccessAt: now, ...(full ? { lastFullScanAt: now } : {}) })
		});
	}
});

export const listFills = internalQuery({
	args: { userId: v.string() },
	// ponytail: reads every stored fill per page view. Fine for one account; add per-asset summaries if it nears read limits.
	handler: (ctx, { userId }) =>
		ctx.db
			.query('binance_spot_fills')
			.withIndex('by_userId_and_symbol_and_fillId', (q) => q.eq('userId', userId))
			.collect()
});
