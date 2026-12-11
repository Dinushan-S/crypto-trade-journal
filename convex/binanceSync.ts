'use node';

import { createHmac } from 'node:crypto';
import type { Infer } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction } from './_generated/server';
import {
	DAY,
	jobArgs,
	isJournalCurrency,
	type binanceFill,
	type binanceForceOrder
} from './lib/binanceRecords';
import type { tradeImportValidator } from './trades';
import type { transactionValidator } from './schema';

type Fill = Infer<typeof binanceFill>;
type ForceOrder = Infer<typeof binanceForceOrder>;
type Transaction = Infer<typeof transactionValidator>;
type Trade = Infer<typeof tradeImportValidator>;
type Row = Record<string, unknown>;
type Endpoint = 'income' | 'userTrades' | 'forceOrders';

class SyncError extends Error {}

function invalidResponse(): never {
	throw new SyncError(
		'Binance returned an unexpected response. The sync will retry from the same point.'
	);
}

function text(value: unknown): string {
	if (typeof value !== 'string') invalidResponse();
	return value;
}

function symbol(value: unknown, allowEmpty = false): string {
	const result = text(value);
	if (!(allowEmpty && result === '') && !/^[A-Z0-9_]{1,40}$/.test(result)) invalidResponse();
	return result;
}

function id(value: unknown): string {
	if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
	if (typeof value === 'string' && /^\d+$/.test(value)) return value;
	return invalidResponse();
}

function decimal(value: unknown): number {
	if (
		typeof value !== 'string' ||
		!/^-?\d+(\.\d+)?$/.test(value) ||
		!Number.isFinite(Number(value))
	)
		invalidResponse();
	return Number(value);
}

function timestamp(value: unknown): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0 || value > 8.64e15)
		invalidResponse();
	return value;
}

function parseRows(body: string): Row[] {
	// Binance uses int64 IDs. Preserve integer tokens outside JavaScript's safe range before parsing.
	const value: unknown = JSON.parse(
		body.replace(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (token) =>
			/^-?\d+$/.test(token) && !Number.isSafeInteger(Number(token)) ? '"' + token + '"' : token
		)
	);
	if (
		!Array.isArray(value) ||
		value.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
	) {
		return invalidResponse();
	}
	return value;
}

function client(key: string, secret: string) {
	let nextRequest = 0;
	return async (endpoint: Endpoint, params: Record<string, string | number>) => {
		const delay = nextRequest - Date.now();
		if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
		nextRequest =
			Date.now() + (endpoint === 'forceOrders' ? 1400 : endpoint === 'income' ? 850 : 150);
		const query = new URLSearchParams();
		for (const [name, value] of Object.entries(params)) query.set(name, String(value));
		query.set('timestamp', String(Date.now()));
		query.set('signature', createHmac('sha256', secret).update(query.toString()).digest('hex'));
		try {
			const response = await fetch(
				'https://fapi.binance.com/fapi/v1/' + endpoint + '?' + query.toString(),
				{
					method: 'GET',
					headers: { 'X-MBX-APIKEY': key },
					redirect: 'error',
					signal: AbortSignal.timeout(10_000)
				}
			);
			if (response.status === 429 || response.status === 418) {
				throw new SyncError(
					'Binance rate-limited the sync. It will retry on the next scheduled run.'
				);
			}
			if (response.status === 401 || response.status === 403) {
				throw new SyncError(
					'Binance denied access. Check the read-only API key, IP restrictions, and Futures account access.'
				);
			}
			if (!response.ok)
				throw new SyncError('Binance returned HTTP ' + response.status + ' for ' + endpoint + '.');
			return parseRows(await response.text());
		} catch (error) {
			if (error instanceof SyncError) throw error;
			throw new SyncError('Could not read ' + endpoint + ' from Binance.');
		}
	};
}

async function timeRange(
	request: ReturnType<typeof client>,
	endpoint: Endpoint,
	start: number,
	end: number,
	limit: number,
	params: Record<string, string> = {}
): Promise<Row[]> {
	const rows = await request(endpoint, { ...params, startTime: start, endTime: end, limit });
	if (rows.length < limit) return rows;
	if (start === end) {
		if (endpoint !== 'income')
			throw new SyncError(
				'Binance returned too many records at the same timestamp to sync safely.'
			);
		const all = [...rows];
		for (let page = 2; ; page++) {
			const more = await request(endpoint, { startTime: start, endTime: end, limit, page });
			const ids = new Set(all.map((row) => row.incomeType + ':' + id(row.tranId)));
			if (more.some((row) => ids.has(row.incomeType + ':' + id(row.tranId)))) invalidResponse();
			all.push(...more);
			if (more.length < limit) return all;
		}
	}
	const middle = start + Math.floor((end - start) / 2);
	return [
		...(await timeRange(request, endpoint, start, middle, limit, params)),
		...(await timeRange(request, endpoint, middle + 1, end, limit, params))
	];
}

function toFill(row: Row): Fill {
	const { side, positionSide } = row;
	if (side !== 'BUY' && side !== 'SELL') invalidResponse();
	if (positionSide !== 'BOTH' && positionSide !== 'LONG' && positionSide !== 'SHORT')
		invalidResponse();
	const quantity = decimal(row.qty);
	const price = decimal(row.price);
	if (quantity <= 0 || price <= 0) invalidResponse();
	return {
		fillId: id(row.id),
		orderId: id(row.orderId),
		symbol: symbol(row.symbol),
		side,
		positionSide,
		quantity,
		price,
		time: timestamp(row.time),
		realized: decimal(row.realizedPnl),
		commission: decimal(row.commission),
		commissionAsset: symbol(row.commissionAsset)
	};
}

const orderKey = (row: { symbol: string; orderId: string }) => row.symbol + '::' + row.orderId;

function toTrade(fills: Fill[], liquidated: boolean): Trade | undefined {
	const first = fills[0];
	const total = fills.reduce((sum, fill) => sum + fill.realized, 0);
	const position = first.side === 'SELL' ? 'Long' : 'Short';
	const explicitClose =
		(first.positionSide === 'LONG' && first.side === 'SELL') ||
		(first.positionSide === 'SHORT' && first.side === 'BUY');
	if (Math.abs(total) < 0.000001 && !liquidated && !explicitClose) return;
	const quantity = fills.reduce((sum, fill) => sum + fill.quantity, 0);
	const exitPrice = fills.reduce((sum, fill) => sum + fill.price * fill.quantity, 0) / quantity;
	const latest = new Date(Math.max(...fills.map((fill) => fill.time))).toISOString();
	return {
		date: latest.slice(0, 10),
		date_closed: latest.slice(0, 10),
		time: latest.slice(11, 19),
		time_closed: latest.slice(11, 19),
		coin: first.symbol.replace(/(?:USDT|BUSD)$/, ''),
		position,
		pnl: Math.round(total * 1e8) / 1e8,
		quantity,
		exit_price: exitPrice,
		fee: fills.reduce(
			(sum, fill) => sum + (isJournalCurrency(fill.commissionAsset) ? fill.commission : 0),
			0
		),
		source: 'futures_import',
		order_id: orderKey(first),
		fills: fills.length,
		...(liquidated && total <= -0.000000005 ? { liquidated: true } : {})
	};
}

export async function fetchWindow(
	key: string,
	secret: string,
	start: number,
	end: number,
	configuredSymbols: string[]
) {
	const request = client(key, secret);
	const income = await timeRange(request, 'income', start, end, 1000);
	// shortcut: fills require a symbol; configure fee-free markets until Binance offers all-symbol history.
	const symbols = new Set(configuredSymbols.map((value) => symbol(value)));
	const forceOrders: ForceOrder[] = [];
	for (const type of ['LIQUIDATION', 'ADL'] as const) {
		const rows = await timeRange(request, 'forceOrders', start, end, 100, { autoCloseType: type });
		for (const row of rows) {
			const market = symbol(row.symbol);
			symbols.add(market);
			forceOrders.push({
				orderId: id(row.orderId),
				symbol: market,
				type,
				status: text(row.status),
				time: timestamp(row.time),
				updatedAt: timestamp(row.updateTime ?? row.time),
				quantity: decimal(row.executedQty),
				price: decimal(row.avgPrice)
			});
		}
	}

	for (const row of income) {
		const market = symbol(row.symbol, true);
		if (market) symbols.add(market);
	}
	const forced = new Set(
		forceOrders.filter((row) => row.type === 'LIQUIDATION' && row.quantity > 0).map(orderKey)
	);
	const fills = new Map<string, Fill>();
	const trades: Trade[] = [];
	for (const market of symbols) {
		const rows = await timeRange(request, 'userTrades', start, end, 1000, { symbol: market });
		const orderFills = new Map<string, Set<string>>();
		for (const row of rows) {
			const fill = toFill(row);
			if (fill.symbol !== market || fill.time < start || fill.time > end) invalidResponse();
			if (!orderFills.has(fill.orderId)) orderFills.set(fill.orderId, new Set());
			orderFills.get(fill.orderId)!.add(fill.fillId);
		}
		for (const order of forceOrders) {
			if (order.symbol === market && order.quantity > 0 && !orderFills.has(order.orderId)) {
				orderFills.set(order.orderId, new Set());
			}
		}
		for (const [orderId, windowIds] of orderFills) {
			// Read the whole order so orders crossing a CSV or sync-window boundary have one set of totals.
			const snapshot = await request('userTrades', { symbol: market, orderId, limit: 1000 });
			// shortcut: capped snapshots are rejected; add order-level pagination if Binance supports it.
			if (snapshot.length >= 1000)
				throw new SyncError(
					'An order reached the Binance fill limit. Its journal totals were kept.'
				);
			const complete = new Map<string, Fill>();
			for (const row of snapshot) {
				const fill = toFill(row);
				if (fill.symbol !== market || fill.orderId !== orderId) invalidResponse();
				complete.set(fill.fillId, fill);
				fills.set(market + '::' + fill.fillId, fill);
			}
			if (Array.from(windowIds).some((fillId) => !complete.has(fillId))) invalidResponse();
			if (!complete.size) continue;
			const trade = toTrade([...complete.values()], forced.has(market + '::' + orderId));
			if (trade) trades.push(trade);
		}
	}

	const transactions: Transaction[] = [];
	for (const row of income) {
		const type = row.incomeType;
		if (
			type !== 'REALIZED_PNL' &&
			type !== 'COMMISSION' &&
			type !== 'FUNDING_FEE' &&
			type !== 'INSURANCE_CLEAR' &&
			type !== 'TRANSFER'
		)
			continue;
		const market = symbol(row.symbol, true);
		const millis = timestamp(row.time);
		if (millis < start || millis > end) invalidResponse();
		const utc = new Date(Math.floor(millis / 1000) * 1000).toISOString();
		const hasTradeId =
			(type === 'COMMISSION' || type === 'INSURANCE_CLEAR') &&
			row.tradeId !== '' &&
			row.tradeId != null;
		const fill = hasTradeId ? fills.get(market + '::' + id(row.tradeId)) : undefined;
		transactions.push({
			symbol: market,
			transaction_id: id(row.tranId),
			amount: decimal(row.income),
			type,
			asset: symbol(row.asset),
			time: utc.slice(0, 19).replace('T', ' '),
			time_utc: utc,
			...(fill ? { order_id: orderKey(fill) } : {})
		});
	}
	return { transactions, trades, fills: [...fills.values()], forceOrders };
}

export const runWindow = internalAction({
	args: jobArgs,
	handler: async (ctx, job): Promise<void> => {
		const state = await ctx.runQuery(internal.binanceState.getJob, job);
		if (!state) return;
		const next = Math.min(job.cursor + DAY, state.target);
		try {
			const key = process.env.BINANCE_API_KEY;
			const secret = process.env.BINANCE_API_SECRET;
			if (!key || !secret) return;
			const symbols = (process.env.BINANCE_FUTURES_SYMBOLS ?? '')
				.split(',')
				.map((value) => value.trim().toUpperCase())
				.filter(Boolean);
			const result = await fetchWindow(key, secret, job.cursor, next - 1, symbols);
			const size = 100;
			const count = Math.max(
				result.fills.length,
				result.forceOrders.length,
				result.transactions.length,
				result.trades.length
			);
			for (let i = 0; i < count; i += size) {
				const saved: boolean = await ctx.runMutation(internal.binanceState.saveBatch, {
					...job,
					fills: result.fills.slice(i, i + size),
					forceOrders: result.forceOrders.slice(i, i + size),
					transactions: result.transactions.slice(i, i + size),
					trades: result.trades.slice(i, i + size)
				});
				if (!saved) return;
			}
			await ctx.runMutation(internal.binanceState.finishWindow, { ...job, next });
		} catch (error) {
			const message =
				error instanceof SyncError
					? error.message
					: 'Binance data could not be saved. Check for conflicting CSV totals or timestamps.';
			await ctx.runMutation(internal.binanceState.finishWindow, { ...job, next, error: message });
		}
	}
});
