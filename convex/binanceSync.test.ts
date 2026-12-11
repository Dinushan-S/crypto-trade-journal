// @vitest-environment node
/// <reference types="vite/client" />
import { createHmac } from 'node:crypto';
import { convexTest } from 'convex-test';
import { afterEach, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import { fetchWindow } from './binanceSync';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const time = Date.parse('2026-11-13T03:23:20.567Z');
const cut = time + 1;
const order = '1000000001';
const transaction = '90071992547409939';
const fill = {
	id: 42,
	orderId: order,
	symbol: 'PENDLEUSDT',
	time,
	side: 'SELL',
	positionSide: 'BOTH',
	qty: '569',
	price: '2',
	realizedPnl: '-1500.12345678',
	commission: '2.5',
	commissionAsset: 'USDT'
};
const otherFill = {
	...fill,
	id: 43,
	orderId: '43',
	qty: '1',
	realizedPnl: '0',
	commission: '0',
	positionSide: 'LONG'
};
const income = [
	{ incomeType: 'REALIZED_PNL', income: '-1500.12345678', tradeId: '42' },
	{ incomeType: 'COMMISSION', income: '-2.5', tradeId: '42' },
	{ incomeType: 'INSURANCE_CLEAR', income: '-30.5' },
	{ incomeType: 'FUNDING_FEE', income: '-1.25' },
	{ incomeType: 'TRANSFER', income: '200' },
	{ incomeType: 'COMMISSION', income: '-0.02', asset: 'BNB' }
].map((row, i) => ({
	symbol: 'PENDLEUSDT',
	asset: 'USDT',
	time,
	tranId: i || transaction,
	...row
}));

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

function mockBinance() {
	const request = vi.fn(async (input: string, init: RequestInit) => {
		const url = new URL(input);
		expect(url.origin).toBe('https://fapi.binance.com');
		expect(init.method).toBe('GET');
		expect(new Headers(init.headers).get('X-MBX-APIKEY')).toBe('read-key');
		const signature = url.searchParams.get('signature');
		url.searchParams.delete('signature');
		expect(signature).toBe(
			createHmac('sha256', 'read-secret').update(url.searchParams.toString()).digest('hex')
		);
		switch (url.pathname) {
			case '/fapi/v1/income':
				return new Response(JSON.stringify(income).replace('"' + transaction + '"', transaction));
			case '/fapi/v1/forceOrders':
				return Response.json(
					url.searchParams.get('autoCloseType') === 'LIQUIDATION'
						? [
								{
									symbol: fill.symbol,
									orderId: order,
									time,
									updateTime: time,
									status: 'FILLED',
									executedQty: '569',
									avgPrice: '2'
								}
							]
						: []
				);
			case '/fapi/v1/userTrades':
				expect(url.searchParams.get('symbol')).toBe(fill.symbol);
				if (url.searchParams.get('orderId') === order) return Response.json([fill]);
				if (url.searchParams.get('orderId') === otherFill.orderId)
					return Response.json([otherFill]);
				return Response.json([fill, otherFill]);
			default:
				throw new Error('Unexpected endpoint');
		}
	});
	vi.stubGlobal('fetch', request);
	return request;
}

test('syncs signed read endpoints, reconciles CSV overlap, and preserves journal notes', async () => {
	vi.stubEnv('BINANCE_JOURNAL_USER_ID', 'owner');
	vi.stubEnv('BINANCE_API_KEY', 'read-key');
	vi.stubEnv('BINANCE_API_SECRET', 'read-secret');
	const request = mockBinance();
	const base = convexTest(schema, modules);
	const t = base.withIdentity({ subject: 'owner' });
	const other = base.withIdentity({ subject: 'other' });
	const csvTrade = {
		order_id: fill.symbol + '::' + order,
		coin: 'PENDLE',
		position: 'Long',
		quantity: 569,
		pnl: -1500.12345678,
		fee: 2.5,
		exit_price: 2,
		source: 'futures_import',
		date: '2026-11-13',
		time: '08:23:20',
		date_closed: '2026-11-13',
		time_closed: '08:23:20',
		reason: 'My reason',
		pre_notes: 'My confirmation'
	};
	const csvIncome = {
		transaction_id: transaction,
		symbol: fill.symbol,
		asset: 'USDT',
		type: 'REALIZED_PNL' as const,
		amount: -1500.12345678,
		time: '2026-11-13 08:23:20',
		time_utc: '2026-11-13T03:23:20.000Z'
	};
	await t.mutation(api.trades.batchCreateTrades, { trades: [csvTrade] });
	await t.mutation(api.trades.importTransactions, { transactions: [csvIncome] });
	expect(await other.query(api.binanceState.status, {})).toBeNull();
	await expect(other.mutation(api.binanceState.syncNow, {})).rejects.toThrow('unavailable');

	const job = { userId: 'owner', generation: 1, cursor: time };
	const state = await base.run((ctx) =>
		ctx.db.insert('binance_sync', { ...job, target: cut, leaseUntil: Date.now() + 60_000 })
	);
	await t.mutation(api.binanceState.syncNow, {});
	await base.mutation(internal.binanceState.scheduledSync, {});
	expect(await base.run((ctx) => ctx.db.get(state))).toMatchObject(job);
	await base.action(internal.binanceSync.runWindow, job);
	await base.action(internal.binanceSync.runWindow, job);
	expect(request).toHaveBeenCalledTimes(6);
	expect(await t.query(api.binanceState.status, {})).toMatchObject({
		running: false,
		lastSuccessAt: expect.any(Number),
		error: null
	});

	expect(
		await t.mutation(api.trades.importTransactions, {
			transactions: [
				csvIncome,
				{
					...csvIncome,
					transaction_id: '1',
					type: 'COMMISSION',
					amount: -2.5
				}
			]
		})
	).toEqual({ inserted: 0, skipped: 2 });
	expect(await base.run((ctx) => ctx.db.query('binance_fills').collect())).toHaveLength(2);
	expect(await base.run((ctx) => ctx.db.query('binance_force_orders').collect())).toHaveLength(1);
	const trades = await t.query(api.trades.getTrades, {});
	expect(trades).toHaveLength(2);
	expect(trades.find((trade) => trade.order_id === csvTrade.order_id)).toMatchObject({
		...csvTrade,
		liquidated: true
	});
	expect(trades.find((trade) => trade.order_id === 'PENDLEUSDT::43')).toMatchObject({
		source: 'futures_import',
		pnl: 0,
		time_closed: '03:23:20',
		be: true
	});
	const summary = await t.query(api.trades.getTransactionSummary, {
		dateFrom: '2026-11-13',
		dateTo: '2026-11-13',
		paginationOpts: { cursor: null, numItems: 20 }
	});
	expect(summary).toMatchObject({
		count: 6,
		unconverted: 1,
		realized: csvIncome.amount,
		commission: -2.5
	});
	expect(summary!.net.toFixed(2)).toBe('-1534.37');
}, 15_000);

test('failed Binance requests leave the cursor and last success intact and store a sanitized error', async () => {
	vi.stubEnv('BINANCE_JOURNAL_USER_ID', 'owner');
	vi.stubEnv('BINANCE_API_KEY', 'read-key');
	vi.stubEnv('BINANCE_API_SECRET', 'read-secret');
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response('read-secret', { status: 429 }))
	);
	const base = convexTest(schema, modules);
	const t = base.withIdentity({ subject: 'owner' });
	const job = { userId: 'owner', generation: 1, cursor: time };
	const lastSuccessAt = time - 1000;
	const state = await base.run((ctx) =>
		ctx.db.insert('binance_sync', {
			...job,
			target: cut,
			leaseUntil: Date.now() + 60_000,
			lastSuccessAt
		})
	);
	await base.action(internal.binanceSync.runWindow, job);
	expect(await base.run((ctx) => ctx.db.get(state))).toMatchObject({ cursor: time, leaseUntil: 0 });
	expect(await t.query(api.binanceState.status, {})).toEqual({
		running: false,
		lastSuccessAt,
		error: 'Binance rate-limited the sync. It will retry on the next scheduled run.'
	});
});

test('rejects a malformed response without returning Binance response content', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => Response.json({ msg: 'private upstream data' }))
	);
	await expect(fetchWindow('read-key', 'read-secret', time, time, [])).rejects.toThrow(
		'unexpected response'
	);
});
