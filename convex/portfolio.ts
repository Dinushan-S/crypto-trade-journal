import { getAuthUserId } from '@convex-dev/auth/server';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { action, type ActionCtx } from './_generated/server';
import { configuredOwner } from './binanceState';
import {
	BinanceError,
	binanceGet,
	int,
	invalid,
	label,
	num,
	object,
	rows,
	type Row
} from './lib/binanceHttp';
import { spotHoldings, USD_QUOTES } from './lib/spotCost';

const MIN_LISTED_USD = 1;
const RECENT_FILLS = 200;

const get = async (
	key: string,
	secret: string | null,
	url: string,
	params: Record<string, string | number> = {}
) => (await binanceGet(key, secret, url, params)).body;

export async function fetchFutures(key: string, secret: string) {
	const account = object(await get(key, secret, 'https://fapi.binance.com/fapi/v3/account'));
	const risk = rows(await get(key, secret, 'https://fapi.binance.com/fapi/v3/positionRisk'));
	return {
		takenAt: Date.now(),
		walletBalance: num(account.totalWalletBalance),
		availableBalance: num(account.availableBalance),
		marginBalance: num(account.totalMarginBalance),
		unrealizedPnl: num(account.totalUnrealizedProfit),
		assets: rows(account.assets)
			.map((row) => ({
				asset: label(row.asset),
				walletBalance: num(row.walletBalance),
				availableBalance: num(row.availableBalance),
				unrealizedPnl: num(row.unrealizedProfit)
			}))
			.filter((row) => row.walletBalance !== 0 || row.unrealizedPnl !== 0),
		positions: risk
			.map((row) => {
				const size = num(row.positionAmt);
				const positionSide = row.positionSide;
				if (positionSide !== 'BOTH' && positionSide !== 'LONG' && positionSide !== 'SHORT')
					invalid();
				return {
					symbol: label(row.symbol),
					positionSide,
					side:
						positionSide === 'SHORT' || (positionSide === 'BOTH' && size < 0) ? 'Short' : 'Long',
					size: Math.abs(size),
					entryPrice: num(row.entryPrice),
					markPrice: num(row.markPrice),
					breakEvenPrice: num(row.breakEvenPrice),
					liquidationPrice: num(row.liquidationPrice),
					notional: Math.abs(num(row.notional)),
					unrealizedPnl: num(row.unRealizedProfit),
					marginAsset: label(row.marginAsset),
					updatedAt: int(row.updateTime)
				};
			})
			.filter((position) => position.size > 0)
			.sort((a, b) => b.notional - a.notional)
	};
}

async function earnRows(key: string, secret: string, kind: 'flexible' | 'locked') {
	const all: Row[] = [];
	for (let current = 1; ; current++) {
		const page = object(
			await get(key, secret, `https://api.binance.com/sapi/v1/simple-earn/${kind}/position`, {
				current,
				size: 100
			})
		);
		const batch = rows(page.rows);
		all.push(...batch);
		if (batch.length < 100 || current >= 50) return all;
	}
}

const optional = (value: unknown) => (typeof value === 'string' && value !== '' ? num(value) : 0);

export async function fetchEarn(key: string, secret: string) {
	const positions = new Map<
		string,
		{ asset: string; flexible: number; locked: number; rewards: number }
	>();
	const rewards: Record<string, number> = {};
	const entry = (asset: string) => {
		if (!positions.has(asset)) positions.set(asset, { asset, flexible: 0, locked: 0, rewards: 0 });
		return positions.get(asset)!;
	};
	const addReward = (asset: string, amount: number) => {
		entry(asset).rewards += amount;
		rewards[asset] = (rewards[asset] ?? 0) + amount;
	};
	for (const row of await earnRows(key, secret, 'flexible')) {
		const asset = label(row.asset);
		entry(asset).flexible += num(row.totalAmount);
		// ponytail: cumulative rewards cover current positions only; read the rewards history to include redeemed ones.
		addReward(asset, optional(row.cumulativeTotalRewards));
	}
	for (const row of await earnRows(key, secret, 'locked')) {
		const asset = label(row.asset);
		entry(asset).locked += num(row.amount);
		addReward(
			typeof row.rewardAsset === 'string' && row.rewardAsset ? label(row.rewardAsset) : asset,
			optional(row.rewardAmt)
		);
	}
	return { positions, rewards };
}

export async function fetchSpot(ctx: ActionCtx, userId: string, key: string, secret: string) {
	const account = object(
		await get(key, secret, 'https://api.binance.com/api/v3/account', { omitZeroBalances: 'true' })
	);
	const prices = new Map(
		rows(await get(key, null, 'https://api.binance.com/api/v3/ticker/price'))
			.filter((row) => typeof row.symbol === 'string')
			.map((row) => [row.symbol as string, num(row.price)])
	);
	const markOf = (asset: string) =>
		USD_QUOTES.includes(asset)
			? 1
			: USD_QUOTES.map((quote) => prices.get(asset + quote)).find((price) => price !== undefined);

	const balances: Record<string, number> = {};
	const spotBalances: Record<string, number> = {};
	for (const row of rows(account.balances)) {
		const asset = label(row.asset);
		const total = num(row.free) + num(row.locked);
		// Simple Earn flexible balances appear as LD + asset, such as LDBTC. They are counted from the Earn positions.
		// LDO stays a coin because LDOUSDT trades.
		if (total <= 0 || (asset.startsWith('LD') && asset.length > 2 && markOf(asset) === undefined))
			continue;
		spotBalances[asset] = total;
		balances[asset] = total;
	}
	const earn = await fetchEarn(key, secret);
	for (const position of earn.positions.values()) {
		balances[position.asset] =
			(balances[position.asset] ?? 0) + position.flexible + position.locked;
	}

	const stored: Doc<'binance_spot_fills'>[] = await ctx.runQuery(
		internal.binanceSpotState.listFills,
		{ userId }
	);
	const fills = stored.map((row) => ({
		id: String(row.fillId),
		orderId: String(row.orderId),
		symbol: row.symbol,
		base: row.base,
		quote: row.quote,
		time: row.time,
		isBuyer: row.isBuyer,
		qty: row.qty,
		price: row.price,
		quoteQty: row.quoteQty,
		commission: row.commission,
		commissionAsset: row.commissionAsset,
		...(row.quoteUsd !== undefined ? { quoteUsd: row.quoteUsd } : {}),
		...(row.feeUsd !== undefined ? { feeUsd: row.feeUsd } : {})
	}));
	const marks: Record<string, number> = {};
	for (const asset of new Set([
		...Object.keys(balances),
		...fills.flatMap((f) => [f.base, f.quote, f.commissionAsset]),
		...Object.keys(earn.rewards)
	])) {
		const mark = markOf(asset);
		if (mark !== undefined) marks[asset] = mark;
	}

	const holdings = spotHoldings(fills, balances, marks, earn.rewards).map(({ fills, ...row }) => {
		const position = earn.positions.get(row.asset);
		return {
			...row,
			spot: spotBalances[row.asset] ?? 0,
			earn: (position?.flexible ?? 0) + (position?.locked ?? 0),
			fillCount: fills.length,
			fills: fills.slice(-RECENT_FILLS).reverse()
		};
	});
	const isDust = (row: { fillCount: number; value: number | null }) =>
		!row.fillCount && (row.value ?? 0) < MIN_LISTED_USD;
	return {
		takenAt: Date.now(),
		cash: USD_QUOTES.filter((asset) => balances[asset]).map((asset) => ({
			asset,
			balance: balances[asset],
			earn: balances[asset] - (spotBalances[asset] ?? 0),
			reward: earn.rewards[asset] ?? 0
		})),
		holdings: holdings.filter((row) => !isDust(row)),
		dust: holdings.filter(isDust).map((row) => row.asset),
		dustValue: holdings.filter(isDust).reduce((total, row) => total + (row.value ?? 0), 0),
		rewardsUsd:
			holdings.reduce((total, row) => total + row.reward * (row.mark ?? 0), 0) +
			USD_QUOTES.reduce((total, asset) => total + (earn.rewards[asset] ?? 0), 0),
		pairs: [...new Set(fills.map((fill) => fill.symbol))].sort()
	};
}

async function credentials(ctx: ActionCtx) {
	const userId = await getAuthUserId(ctx);
	const key = process.env.BINANCE_API_KEY;
	const secret = process.env.BINANCE_API_SECRET;
	if (!userId || userId !== configuredOwner() || !key || !secret) return null;
	return { userId, key, secret };
}

async function safely<T>(load: () => Promise<T>): Promise<T | { error: string }> {
	try {
		return await load();
	} catch (error) {
		if (!(error instanceof BinanceError)) console.error('Portfolio read failed', error);
		return {
			error:
				error instanceof BinanceError ? error.message : 'Could not read the portfolio from Binance.'
		};
	}
}

export const futures = action({
	args: {},
	handler: async (ctx) => {
		const auth = await credentials(ctx);
		return auth && safely(() => fetchFutures(auth.key, auth.secret));
	}
});

export const spot = action({
	args: {},
	handler: async (ctx) => {
		const auth = await credentials(ctx);
		return auth && safely(() => fetchSpot(ctx, auth.userId, auth.key, auth.secret));
	}
});
