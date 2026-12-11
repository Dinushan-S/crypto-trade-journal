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
import { binanceFill, binanceForceOrder, DAY, jobArgs } from './lib/binanceRecords';
import { transactionValidator } from './schema';
import { saveImportedTrades, saveTransactions, tradeImportValidator } from './trades';

const LEASE = 6 * 60_000;

export function configuredOwner() {
	if (process.env.BINANCE_API_KEY && process.env.BINANCE_API_SECRET) {
		return process.env.BINANCE_JOURNAL_USER_ID;
	}
}

function syncState(ctx: QueryCtx, userId: string) {
	return ctx.db
		.query('binance_sync')
		.withIndex('by_userId', (q) => q.eq('userId', userId))
		.unique();
}

async function enqueue(ctx: MutationCtx, userId: string) {
	const state = await syncState(ctx, userId);
	const now = Date.now();
	if (state && state.leaseUntil > now) return;
	const target = now - 60_000;
	const earliest = target - 89 * DAY;
	const pending = state && state.cursor < state.target && state.cursor >= earliest;
	const cursor = pending ? state.cursor : Math.max(earliest, (state?.cursor ?? earliest) - 2 * DAY);
	const job = {
		cursor,
		target: pending ? state.target : target,
		generation: (state?.generation ?? 0) + 1,
		leaseUntil: now + LEASE
	};
	if (state) await ctx.db.patch(state._id, job);
	else await ctx.db.insert('binance_sync', { userId, ...job });
	await ctx.scheduler.runAfter(0, internal.binanceSync.runWindow, {
		userId,
		generation: job.generation,
		cursor
	});
}

export const status = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getAuthUserId(ctx);
		if (!userId || userId !== configuredOwner()) return null;
		const state = await syncState(ctx, userId);
		return {
			running: Boolean(state && state.leaseUntil > Date.now()),
			lastSuccessAt: state?.lastSuccessAt ?? null,
			error:
				state?.error ??
				(state?.leaseUntil && state.leaseUntil <= Date.now()
					? 'The sync was interrupted. It will retry on the next scheduled run.'
					: null)
		};
	}
});

export const syncNow = mutation({
	args: {},
	handler: async (ctx) => {
		const userId = await getAuthUserId(ctx);
		if (!userId || userId !== configuredOwner())
			throw new Error('Binance sync is unavailable for this journal account.');
		await enqueue(ctx, userId);
	}
});

export const scheduledSync = internalMutation({
	args: {},
	handler: async (ctx) => {
		const userId = configuredOwner();
		if (userId) await enqueue(ctx, userId);
	}
});

async function activeJob(
	ctx: QueryCtx,
	job: { userId: string; generation: number; cursor: number }
) {
	if (job.userId !== configuredOwner()) return null;
	const state = await syncState(ctx, job.userId);
	if (
		state?.generation === job.generation &&
		state.cursor === job.cursor &&
		state.leaseUntil > Date.now()
	)
		return state;
	return null;
}

export const getJob = internalQuery({ args: jobArgs, handler: activeJob });

export const saveBatch = internalMutation({
	args: {
		...jobArgs,
		fills: v.array(binanceFill),
		forceOrders: v.array(binanceForceOrder),
		transactions: v.array(transactionValidator),
		trades: v.array(tradeImportValidator)
	},
	handler: async (ctx, { fills, forceOrders, transactions, trades, ...job }) => {
		if (!(await activeJob(ctx, job))) return false;
		const { userId } = job;
		for (const fill of fills) {
			const existing = await ctx.db
				.query('binance_fills')
				.withIndex('by_userId_and_symbol_and_fillId', (q) =>
					q.eq('userId', userId).eq('symbol', fill.symbol).eq('fillId', fill.fillId)
				)
				.unique();
			if (!existing) await ctx.db.insert('binance_fills', { userId, ...fill });
			else if (
				Object.entries(fill).some(([key, value]) => existing[key as keyof typeof fill] !== value)
			) {
				throw new Error('Binance returned a changed fill for an existing fill ID.');
			}
		}
		for (const order of forceOrders) {
			const existing = await ctx.db
				.query('binance_force_orders')
				.withIndex('by_userId_and_symbol_and_orderId', (q) =>
					q.eq('userId', userId).eq('symbol', order.symbol).eq('orderId', order.orderId)
				)
				.unique();
			if (!existing) await ctx.db.insert('binance_force_orders', { userId, ...order });
			else if (order.updatedAt > existing.updatedAt) await ctx.db.patch(existing._id, order);
		}
		if (transactions.length) await saveTransactions(ctx, userId, transactions, true);
		if (trades.length) await saveImportedTrades(ctx, userId, trades, true);
		return true;
	}
});

export const finishWindow = internalMutation({
	args: { ...jobArgs, next: v.number(), error: v.optional(v.string()) },
	handler: async (ctx, { next, error, ...job }) => {
		const state = await activeJob(ctx, job);
		if (!state) return;
		if (error) {
			await ctx.db.patch(state._id, { error, leaseUntil: 0 });
		} else if (next < state.target) {
			await ctx.db.patch(state._id, { cursor: next, leaseUntil: Date.now() + LEASE });
			await ctx.scheduler.runAfter(7_000, internal.binanceSync.runWindow, { ...job, cursor: next });
		} else {
			await ctx.db.patch(state._id, {
				cursor: next,
				leaseUntil: 0,
				lastSuccessAt: Date.now(),
				error: undefined
			});
			await ctx.scheduler.runAfter(0, internal.positionTimes.apply, { userId: job.userId });
		}
	}
});
