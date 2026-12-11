import { v, type Infer } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction } from './_generated/server';
import {
	BinanceError,
	binanceGet,
	int,
	invalid,
	label,
	num,
	object,
	rows
} from './lib/binanceHttp';
import { spotFill, spotJobArgs } from './lib/binanceRecords';
import { USD_QUOTES } from './lib/spotCost';

type Fill = Infer<typeof spotFill>;
type Pair = { symbol: string; base: string; quote: string };

const API = 'https://api.binance.com/api/v3/';
const PAGE = 1000;
// Spot allows 6000 request weight per minute per IP. Convex shares egress IPs, so stay near half of it.
const WEIGHT_CEILING = 3000;
const RUN_BUDGET = 5 * 60_000;

const pairValidator = v.object({ symbol: v.string(), base: v.string(), quote: v.string() });

function client(key: string, secret: string) {
	return async (path: string, params: Record<string, string | number>, signed = true) => {
		const { body, weight } = await binanceGet(key, signed ? secret : null, API + path, params);
		if (weight > WEIGHT_CEILING)
			await new Promise((resolve) => setTimeout(resolve, 61_000 - (Date.now() % 60_000)));
		return body;
	};
}

export async function listPairs(request: ReturnType<typeof client>): Promise<Pair[]> {
	const info = object(await request('exchangeInfo', {}, false));
	return rows(info.symbols).map((row) => ({
		symbol: label(row.symbol),
		base: label(row.baseAsset),
		quote: label(row.quoteAsset)
	}));
}

export async function heldAssets(request: ReturnType<typeof client>) {
	const account = object(await request('account', { omitZeroBalances: 'true' }));
	return new Set(
		rows(account.balances).flatMap((row) => {
			const asset = label(row.asset);
			// Simple Earn flexible balances appear as LD + asset.
			return asset.startsWith('LD') && asset.length > 2 ? [asset, asset.slice(2)] : [asset];
		})
	);
}

export async function fetchFills(
	request: ReturnType<typeof client>,
	pair: Pair,
	fromId: number,
	prices: (asset: string, time: number) => Promise<number | undefined>
) {
	const batch = rows(await request('myTrades', { symbol: pair.symbol, fromId, limit: PAGE }));
	const fills: Fill[] = [];
	let next = fromId;
	for (const row of batch) {
		if (row.symbol !== pair.symbol || typeof row.isBuyer !== 'boolean') invalid();
		const fill: Fill = {
			...pair,
			fillId: int(row.id),
			orderId: int(row.orderId),
			time: int(row.time),
			isBuyer: row.isBuyer,
			qty: num(row.qty),
			price: num(row.price),
			quoteQty: num(row.quoteQty),
			commission: num(row.commission),
			commissionAsset: label(row.commissionAsset)
		};
		if (fill.qty <= 0 || fill.price <= 0 || fill.commission < 0) invalid();
		if (!USD_QUOTES.includes(pair.quote)) {
			const quoteUsd = await prices(pair.quote, fill.time);
			if (quoteUsd !== undefined) fill.quoteUsd = quoteUsd;
		}
		const feeAsset = fill.commissionAsset;
		if (
			fill.commission > 0 &&
			feeAsset !== pair.base &&
			feeAsset !== pair.quote &&
			!USD_QUOTES.includes(feeAsset)
		) {
			const feeUsd = await prices(feeAsset, fill.time);
			if (feeUsd !== undefined) fill.feeUsd = feeUsd;
		}
		fills.push(fill);
		next = Math.max(next, fill.fillId + 1);
	}
	return { fills, next, more: batch.length === PAGE };
}

/** USD price of an asset in the minute of `time`, from its first listed USD pair. */
function historicalPrices(request: ReturnType<typeof client>, symbols: Set<string>) {
	const cache = new Map<string, number | undefined>();
	return async (asset: string, time: number) => {
		const minute = time - (time % 60_000);
		const cacheKey = asset + ':' + minute;
		if (cache.has(cacheKey)) return cache.get(cacheKey);
		const symbol = USD_QUOTES.map((quote) => asset + quote).find((value) => symbols.has(value));
		let price: number | undefined;
		if (symbol) {
			const candles = await request(
				'klines',
				{ symbol, interval: '1m', startTime: minute, limit: 1 },
				false
			);
			if (!Array.isArray(candles)) invalid();
			const close = Array.isArray(candles[0]) ? Number(candles[0][4]) : NaN;
			price = close > 0 ? close : undefined;
		}
		cache.set(cacheKey, price);
		return price;
	};
}

export const run = internalAction({
	args: {
		...spotJobArgs,
		full: v.boolean(),
		offset: v.number(),
		pairs: v.optional(v.array(pairValidator))
	},
	handler: async (ctx, args): Promise<void> => {
		const started = Date.now();
		let { leaseUntil } = args;
		const { userId, full } = args;
		try {
			const key = process.env.BINANCE_API_KEY;
			const secret = process.env.BINANCE_API_SECRET;
			if (!key || !secret) throw new BinanceError('Binance credentials are missing.');
			const request = client(key, secret);
			const start: { leaseUntil: number; cursors: Record<string, number> } | null =
				await ctx.runMutation(internal.binanceSpotState.startRun, { userId, leaseUntil });
			if (!start) return;
			leaseUntil = start.leaseUntil;
			const { cursors } = start;
			const all = await listPairs(request);
			let pairs = args.pairs;
			if (!pairs) {
				const configured = new Set(
					(process.env.BINANCE_SPOT_SYMBOLS ?? '')
						.split(',')
						.map((value) => value.trim().toUpperCase())
				);
				const held = full ? new Set<string>() : await heldAssets(request);
				// Binance has no all-symbol fill history. A full scan reads every listed pair; hourly runs read pairs with
				// stored fills, USD pairs of held coins and configured pairs. The weekly full scan catches the rest.
				pairs = all.filter(
					(pair) =>
						full ||
						pair.symbol in cursors ||
						configured.has(pair.symbol) ||
						(held.has(pair.base) && USD_QUOTES.includes(pair.quote))
				);
			}
			const prices = historicalPrices(request, new Set(all.map((pair) => pair.symbol)));

			for (let index = args.offset; index < pairs.length; index++) {
				if (Date.now() - started > RUN_BUDGET) {
					await ctx.scheduler.runAfter(0, internal.binanceSpotSync.run, {
						userId,
						leaseUntil,
						full,
						offset: index,
						pairs
					});
					return;
				}
				const pair = pairs[index];
				let fromId = cursors[pair.symbol] ?? 0;
				for (let more = true; more;) {
					let page;
					try {
						page = await fetchFills(request, pair, fromId, prices);
					} catch (error) {
						// -1121 is an invalid symbol, for example a pair delisted since the list was read.
						if (error instanceof BinanceError && error.code === -1121) break;
						throw error;
					}
					more = page.more;
					if (!page.fills.length && !(pair.symbol in cursors)) break;
					const renewed: number | null = await ctx.runMutation(
						internal.binanceSpotState.saveFills,
						{
							userId,
							leaseUntil,
							symbol: pair.symbol,
							nextFromId: page.next,
							fills: page.fills
						}
					);
					if (renewed === null) return;
					leaseUntil = renewed;
					fromId = page.next;
				}
			}
			await ctx.runMutation(internal.binanceSpotState.finish, { userId, leaseUntil, full });
		} catch (error) {
			const message =
				error instanceof BinanceError
					? error.message
					: 'Could not read or save the Binance Spot history.';
			if (!(error instanceof BinanceError)) console.error('Spot sync failed', error);
			await ctx.runMutation(internal.binanceSpotState.finish, {
				userId,
				leaseUntil,
				full,
				error: message
			});
		}
	}
});
