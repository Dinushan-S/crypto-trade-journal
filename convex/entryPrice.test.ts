/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const base = {
	date: '2026-11-10',
	coin: 'BTC',
	source: 'futures_import',
	quantity: 0.5,
	exit_price: 70000
};

test('imported trades get entry price derived from realized PnL', async () => {
	const t = convexTest(schema, modules).withIdentity({ subject: 'user-1' });
	await t.mutation(api.trades.batchCreateTrades, {
		trades: [
			{ ...base, position: 'Long', pnl: 500, order_id: 'BTCUSDT::1' },
			{ ...base, position: 'Short', pnl: 500, order_id: 'BTCUSDT::2' },
			{ ...base, position: 'Long', pnl: 500, entry_price: 1, order_id: 'BTCUSDT::3' }
		]
	});
	const prices = await t.run(async (ctx) =>
		(await ctx.db.query('trades').collect()).map((r) => r.entry_price ?? null)
	);
	expect(prices).toEqual([69000, 71000, 1]);
});

test('backfill fills only missing entry prices on imported trades', async () => {
	const t = convexTest(schema, modules);
	await t.run(async (ctx) => {
		await ctx.db.insert('trades', { ...base, userId: 'u', position: 'Short', pnl: -250 });
		await ctx.db.insert('trades', {
			...base,
			userId: 'u',
			position: 'Long',
			pnl: 10,
			entry_price: 5
		});
		await ctx.db.insert('trades', {
			...base,
			userId: 'u',
			position: 'Long',
			pnl: 10,
			source: 'manual'
		});
	});
	expect(await t.mutation(internal.trades.backfillEntryPrices, { userId: 'u' })).toBe(1);
	const prices = await t.run(async (ctx) =>
		(await ctx.db.query('trades').collect()).map((r) => r.entry_price ?? null)
	);
	expect(prices).toEqual([69500, 5, null]);
});

test('stored fills give synced trades their entry time and duration', async () => {
	const t = convexTest(schema, modules);
	const fill = {
		userId: 'u',
		symbol: 'BTCUSDT',
		positionSide: 'BOTH' as const,
		quantity: 1,
		commission: 0,
		commissionAsset: 'USDT'
	};
	const open = Date.parse('2026-11-10T08:00:00Z');
	const close = Date.parse('2026-11-10T10:30:00Z');
	await t.run(async (ctx) => {
		await ctx.db.insert('binance_fills', {
			...fill,
			fillId: '1',
			orderId: '1',
			time: open,
			side: 'BUY',
			price: 100,
			realized: 0
		});
		await ctx.db.insert('binance_fills', {
			...fill,
			fillId: '2',
			orderId: '2',
			time: close,
			side: 'SELL',
			price: 110,
			realized: 10
		});
		// CSV-first trade in UTC+5: entry date still equals the close.
		await ctx.db.insert('trades', {
			userId: 'u',
			coin: 'BTC',
			position: 'Long',
			order_id: 'BTCUSDT::2',
			source: 'futures_import',
			date: '2026-11-10',
			time: '15:30:00',
			date_closed: '2026-11-10',
			time_closed: '15:30:00'
		});
	});
	expect(await t.mutation(internal.positionTimes.apply, { userId: 'u' })).toBe(1);
	const [trade] = await t.run((ctx) => ctx.db.query('trades').collect());
	expect(trade).toMatchObject({ date: '2026-11-10', time: '13:00:00', duration: '2h 30m' });
	expect(await t.mutation(internal.positionTimes.apply, { userId: 'u' })).toBe(0);
});
