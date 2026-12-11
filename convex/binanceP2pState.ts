import { getAuthUserId } from '@convex-dev/auth/server';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import {
	internalMutation,
	mutation,
	query,
	type MutationCtx,
	type QueryCtx
} from './_generated/server';
import { configuredOwner } from './binanceState';
import { ledgerImportEntry, saveLedgerEntries } from './ledger';

import { p2pJobArgs } from './lib/binanceRecords';

function getState(ctx: QueryCtx, userId: string) {
	return ctx.db
		.query('binance_p2p_sync')
		.withIndex('by_userId', (q) => q.eq('userId', userId))
		.unique();
}

async function enqueue(ctx: MutationCtx, userId: string) {
	const now = Date.now();
	const state = await getState(ctx, userId);
	if (state && state.leaseUntil > now) return;
	const leaseUntil = now + 6 * 60_000;
	if (state) await ctx.db.patch(state._id, { leaseUntil, error: undefined });
	else await ctx.db.insert('binance_p2p_sync', { userId, leaseUntil });
	await ctx.scheduler.runAfter(0, internal.binanceP2pSync.run, {
		userId,
		leaseUntil,
		...(state?.lastSuccessAt ? { lastSuccessAt: state.lastSuccessAt } : {})
	});
}

export const status = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getAuthUserId(ctx);
		if (!userId || userId !== configuredOwner()) return null;
		const state = await getState(ctx, userId);
		const running = (state?.leaseUntil ?? 0) > Date.now();
		return {
			running,
			lastSuccessAt: state?.lastSuccessAt ?? null,
			error:
				state?.error ??
				(state?.leaseUntil && !running ? 'The P2P sync was interrupted. It will retry.' : null)
		};
	}
});

export const syncNow = mutation({
	args: {},
	handler: async (ctx) => {
		const userId = await getAuthUserId(ctx);
		if (!userId || userId !== configuredOwner())
			throw new Error('Binance P2P sync is unavailable for this account.');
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

async function activeJob(ctx: QueryCtx, userId: string, leaseUntil: number) {
	if (userId !== configuredOwner() || leaseUntil <= Date.now()) return null;
	const state = await getState(ctx, userId);
	return state?.leaseUntil === leaseUntil ? state : null;
}

export const saveBatch = internalMutation({
	args: { ...p2pJobArgs, entries: v.array(ledgerImportEntry) },
	handler: async (ctx, { userId, leaseUntil, entries }) => {
		if (!(await activeJob(ctx, userId, leaseUntil))) return false;
		await saveLedgerEntries(ctx, userId, entries);
		return true;
	}
});

export const finish = internalMutation({
	args: { ...p2pJobArgs, end: v.number(), error: v.optional(v.string()) },
	handler: async (ctx, { userId, leaseUntil, end, error }) => {
		const state = await activeJob(ctx, userId, leaseUntil);
		if (state)
			await ctx.db.patch(state._id, {
				leaseUntil: 0,
				error,
				...(error ? {} : { lastSuccessAt: end })
			});
	}
});
