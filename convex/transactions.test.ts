/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const trade = {
	coin: 'PENDLE',
	position: 'Long',
	date: '2026-11-13',
	date_closed: '2026-11-13',
	time: '08:23:20',
	time_closed: '08:23:20',
	pnl: -150.25,
	fee: 0,
	quantity: 569,
	order_id: 'PENDLEUSDT::1000000001',
	source: 'futures_import',
	pre_notes: 'Keep my notes'
};
const tx = (
	id: string,
	type: 'REALIZED_PNL' | 'COMMISSION' | 'INSURANCE_CLEAR' | 'FUNDING_FEE' | 'TRANSFER',
	amount: number
) => ({
	transaction_id: id,
	type,
	asset: 'USDT',
	symbol: 'PENDLEUSDT',
	amount,
	time: '2026-11-13 08:23:20',
	time_utc: '2026-11-13T03:23:20.000Z'
});

test('imports costs once without guessing trade attribution and isolates users', async () => {
	const base = convexTest(schema, modules);
	const t = base.withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
	const rows = [
		tx('1', 'REALIZED_PNL', trade.pnl),
		tx('1', 'COMMISSION', -0.2),
		tx('2', 'INSURANCE_CLEAR', -10.5)
	];
	expect(await t.mutation(api.trades.importTransactions, { transactions: rows })).toEqual({
		inserted: 3,
		skipped: 0
	});
	expect(await t.mutation(api.trades.importTransactions, { transactions: rows })).toEqual({
		inserted: 0,
		skipped: 3
	});
	const [saved] = await t.query(api.trades.getTrades, {});
	expect(saved).toMatchObject({
		pnl: trade.pnl,
		fee: 0,
		liquidated: false,
		pre_notes: 'Keep my notes'
	});
	expect(await t.query(api.liquidations.getLiquidations, {})).toHaveLength(0);
	await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
	expect((await t.query(api.trades.getTrades, {}))[0].fee).toBe(0);
	await expect(
		t.mutation(api.trades.importTransactions, { transactions: [{ ...rows[0], amount: -1 }] })
	).rejects.toThrow('differs');
	const other = base.withIdentity({ subject: 'other' });
	expect(
		await other.query(api.trades.getTransactionSummary, {
			paginationOpts: { cursor: null, numItems: 10 }
		})
	).toBeNull();
});

test('grouped close costs roll up once and partial commission exports keep recorded fees', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.batchCreateTrades, {
		trades: [
			{ ...trade, fee: 1 },
			{ ...trade, order_id: 'PENDLEUSDT::next', date: '2026-11-14', date_closed: '2026-11-14' }
		]
	});
	const [a, b] = await t.query(api.trades.getTrades, {});
	const id = await t.mutation(api.trades.combineTrades, {
		ids: [a._id, b._id],
		primaryId: a._id,
		original_quantity: 1138,
		date: '2026-11-12'
	});
	const rows = [
		tx('1', 'REALIZED_PNL', trade.pnl),
		tx('2', 'COMMISSION', -0.2),
		tx('3', 'INSURANCE_CLEAR', -12)
	];
	await t.mutation(api.trades.importTransactions, { transactions: rows });
	await t.mutation(api.trades.importTransactions, { transactions: rows });
	expect(await t.query(api.trades.getTradeById, { id })).toMatchObject({
		fee: 1,
		liquidation_fee: 0,
		net_pnl: expect.closeTo(2 * trade.pnl - 1, 7)
	});
	expect((await t.query(api.trades.getTrades, {}))[0]).not.toHaveProperty('partial_closes');
});

test('unauthenticated imports fail and conflicting duplicates roll back the whole import', async () => {
	const base = convexTest(schema, modules);
	await expect(
		base.mutation(api.trades.importTransactions, { transactions: [tx('1', 'COMMISSION', -1)] })
	).rejects.toThrow('Unauthenticated');
	const t = base.withIdentity({ subject: 'owner' });
	await expect(
		t.mutation(api.trades.importTransactions, {
			transactions: [tx('1', 'COMMISSION', -1), tx('1', 'COMMISSION', -2)]
		})
	).rejects.toThrow('differs');
	expect(
		await t.query(api.trades.getTransactionSummary, {
			paginationOpts: { cursor: null, numItems: 10 }
		})
	).toBeNull();
});

test('transactions imported first match later; ambiguous or different symbols never get guessed', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.importTransactions, {
		transactions: [tx('1', 'REALIZED_PNL', trade.pnl), tx('2', 'INSURANCE_CLEAR', -12)]
	});
	await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
	expect((await t.query(api.trades.getTrades, {}))[0].liquidated).toBe(false);
	await t.mutation(api.trades.batchCreateTrades, {
		trades: [
			{ ...trade, order_id: 'PENDLEUSDT::other' },
			{ ...trade, order_id: 'PENDLEUSDC::3' }
		]
	});
	expect((await t.query(api.trades.getTrades, {})).every((t) => !t.liquidation_fee)).toBe(true);
});

test('UTC daily reconciliation reproduces Binance total and excludes transfers and previous-day funding', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	const rows = [
		tx('1', 'REALIZED_PNL', -1500.12345678),
		tx('2', 'COMMISSION', -2.5),
		tx('3', 'INSURANCE_CLEAR', -30.5),
		tx('4', 'FUNDING_FEE', -1.25),
		tx('5', 'TRANSFER', 200),
		{
			...tx('6', 'FUNDING_FEE', -0.04),
			time: '2026-11-13 01:00:00',
			time_utc: '2026-11-12T20:00:00.000Z'
		}
	];
	await t.mutation(api.trades.importTransactions, { transactions: rows });
	const summary = await t.query(api.trades.getTransactionSummary, {
		dateFrom: '2026-11-13',
		dateTo: '2026-11-13',
		paginationOpts: { cursor: null, numItems: 100 }
	});
	expect(summary!.net.toFixed(2)).toBe('-1534.37');
});

test('overlapping imports reconcile all pages without guessing or changing manual liquidation marks', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.batchCreateTrades, { trades: [{ ...trade, liquidated: true }] });
	const rows = [
		tx('1', 'REALIZED_PNL', trade.pnl),
		tx('2', 'COMMISSION', -2),
		tx('3', 'INSURANCE_CLEAR', -3)
	];
	await t.mutation(api.trades.importTransactions, { transactions: rows.slice(0, 2) });
	expect(await t.mutation(api.trades.importTransactions, { transactions: rows.slice(1) })).toEqual({
		inserted: 1,
		skipped: 1
	});
	let cursor: string | null = null;
	let net = 0;
	let count = 0;
	do {
		const page = await t.query(api.trades.getTransactionSummary, {
			paginationOpts: { cursor, numItems: 1 }
		});
		expect(page).not.toBeNull();
		count += page!.count;
		net += page!.net;
		cursor = page!.isDone ? null : page!.continueCursor;
	} while (cursor !== null);
	expect(count).toBe(3);
	expect(net).toBeCloseTo(trade.pnl - 5);
	expect((await t.query(api.trades.getTrades, {}))[0]).toMatchObject({
		liquidated: true,
		pre_notes: 'Keep my notes',
		fee: 0
	});
	expect(await t.query(api.liquidations.getLiquidations, {})).toHaveLength(1);
});

test('rejects noncanonical or inconsistent transaction timestamps', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await expect(
		t.mutation(api.trades.importTransactions, {
			transactions: [{ ...tx('1', 'COMMISSION', -1), time_utc: '2026-11-13T03:23:20+00:00' }]
		})
	).rejects.toThrow('timestamp');
	await expect(
		t.mutation(api.trades.importTransactions, {
			transactions: [{ ...tx('1', 'COMMISSION', -1), time_utc: '2026-11-10T03:23:20.000Z' }]
		})
	).rejects.toThrow('timestamp');
});

test('only explicit order IDs attach costs, regardless of import order or duplicate exports', async () => {
	for (const transactionsFirst of [true, false]) {
		const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
		const rows = [
			{ ...tx('101', 'COMMISSION', -2), order_id: trade.order_id },
			{ ...tx('102', 'INSURANCE_CLEAR', -3), order_id: trade.order_id },
			tx('103', 'COMMISSION', -100)
		];
		if (transactionsFirst) await t.mutation(api.trades.importTransactions, { transactions: rows });
		await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
		if (!transactionsFirst) await t.mutation(api.trades.importTransactions, { transactions: rows });
		await t.mutation(api.trades.importTransactions, { transactions: rows });
		expect((await t.query(api.trades.getTrades, {}))[0]).toMatchObject({
			fee: 2,
			liquidation_fee: 3,
			net_pnl: expect.closeTo(trade.pnl - 5),
			liquidated: false
		});
		const [saved] = await t.query(api.trades.getTrades, {});
		expect(await t.query(api.trades.getTradeById, { id: saved._id })).toMatchObject({
			fee: 2,
			recorded_fee: 0
		});
		expect(await t.query(api.liquidations.getLiquidations, {})).toHaveLength(0);
	}
});

test('later exports can enrich an existing transaction with an order ID once', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
	const row = tx('101', 'COMMISSION', -2);
	await t.mutation(api.trades.importTransactions, { transactions: [row] });
	const before = await t.query(api.trades.getTransactionSummary, {
		paginationOpts: { cursor: null, numItems: 1 }
	});
	await t.mutation(api.trades.importTransactions, {
		transactions: [{ ...row, order_id: trade.order_id }]
	});
	await t.mutation(api.trades.importTransactions, {
		transactions: [row, { ...row, order_id: trade.order_id }]
	});
	const after = await t.query(api.trades.getTransactionSummary, {
		paginationOpts: { cursor: null, numItems: 1 }
	});
	expect(after!.revision).toBe(before!.revision + 1);
	expect(after!.commission).toBe(-2);
	expect((await t.query(api.trades.getTrades, {}))[0].fee).toBe(2);
});

test('ambiguous order IDs detach computed costs without changing a manual liquidation', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
	await t.mutation(api.trades.importTransactions, {
		transactions: [{ ...tx('101', 'COMMISSION', -2), order_id: trade.order_id }]
	});
	expect((await t.query(api.trades.getTrades, {}))[0].fee).toBe(2);
	await t.mutation(api.trades.createTrade, { ...trade, liquidated: true });
	const trades = await t.query(api.trades.getTrades, {});
	expect(trades).toHaveLength(2);
	expect(trades.every((item) => item.fee === 0)).toBe(true);
	expect(trades.some((item) => item.liquidated && item.pre_notes === 'Keep my notes')).toBe(true);
	expect(await t.query(api.liquidations.getLiquidations, {})).toHaveLength(1);
});

test('reconciles more than 10,000 transactions through bounded pages', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.importTransactions, { transactions: [tx('1', 'COMMISSION', -1)] });
	await t.run(async (ctx) => {
		const existing = (await ctx.db.query('futures_transactions').first())!;
		for (let i = 2; i <= 10001; i++) {
			const { _id, _creationTime, ...row } = existing;
			await ctx.db.insert('futures_transactions', { ...row, transaction_id: String(i) });
		}
	});
	let cursor: string | null = null;
	let count = 0;
	let commission = 0;
	do {
		const page = await t.query(api.trades.getTransactionSummary, {
			paginationOpts: { cursor, numItems: 500 }
		});
		count += page!.count;
		commission += page!.commission;
		cursor = page!.isDone ? null : page!.continueCursor;
	} while (cursor);
	expect(count).toBe(10001);
	expect(commission).toBe(-10001);
}, 120000);

test('trade views remain available beyond 5,000 trades without transactions', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	await t.mutation(api.trades.batchCreateTrades, { trades: [trade] });
	const first = (await t.query(api.trades.getTrades, {}))[0];
	await t.run(async (ctx) => {
		const { _id, _creationTime, ...row } = (await ctx.db.get(first._id))!;
		for (let i = 0; i < 5000; i++)
			await ctx.db.insert('trades', { ...row, order_id: `PENDLEUSDT::${i}` });
	});
	expect(await t.query(api.trades.getTrades, {})).toHaveLength(1000);
	expect(await t.query(api.trades.getTradeById, { id: first._id })).toMatchObject({
		pnl: trade.pnl
	});
}, 120000);
