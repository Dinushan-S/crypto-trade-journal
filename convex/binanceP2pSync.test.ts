// @vitest-environment node
/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import { fetchP2pPages, toLedgerEntry } from './binanceP2pSync';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const createTime = Date.parse('2026-11-13T03:23:20Z');
const row = {
	orderStatus: 'COMPLETED',
	tradeType: 'BUY',
	fiat: 'LKR',
	asset: 'USDT',
	orderNumber: '20000000000000000001',
	createTime,
	amount: '100',
	totalPrice: '30500',
	unitPrice: '305',
	advertisementRole: 'TAKER',
	takerCommission: '0.1'
};

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

test('maps only completed LKR stablecoin orders and keeps the reported fiat total', () => {
	expect(toLedgerEntry(row)).toMatchObject({
		type: 'deposit',
		fiat_sent: 30500,
		usd_received: 99.9,
		date: '2026-11-13',
		order_number: row.orderNumber
	});
	expect(toLedgerEntry({ ...row, tradeType: 'SELL' })).toMatchObject({
		type: 'withdrawal',
		fiat_amount: 30500,
		usd_quantity: 100.1,
		fee: 0.1
	});
	expect(toLedgerEntry({ ...row, orderStatus: 'CANCELLED' })).toBeUndefined();
	expect(toLedgerEntry({ ...row, fiat: 'USD' })).toBeUndefined();
	expect(toLedgerEntry({ ...row, asset: 'BTC' })).toBeUndefined();
});

test('paginates both sides of signed P2P history', async () => {
	const request = vi.fn(async (input: string, options: RequestInit) => {
		const url = new URL(input),
			q = url.searchParams;
		expect(url.pathname).toBe('/sapi/v1/c2c/orderMatch/listUserOrderHistory');
		expect(q.get('signature')).toMatch(/^[a-f0-9]{64}$/);
		expect(new Headers(options.headers).get('X-MBX-APIKEY')).toBe('test-key');
		const tradeType = q.get('tradeType');
		const count = tradeType === 'SELL' ? 1 : q.get('page') === '1' ? 100 : 2;
		const base = tradeType === 'SELL' ? 200 : q.get('page') === '1' ? 1 : 101;
		return Response.json({
			code: '000000',
			success: true,
			data: Array.from({ length: count }, (_, i) => ({
				...row,
				tradeType,
				orderNumber: String(base + i)
			}))
		});
	});
	vi.stubGlobal('fetch', request);
	const entries = [];
	for await (const page of fetchP2pPages('test-key', 'test-secret', createTime, createTime + 1))
		entries.push(...page);
	expect(request).toHaveBeenCalledTimes(3);
	expect(entries.filter((entry) => entry.type === 'deposit')).toHaveLength(102);
	expect(entries.filter((entry) => entry.type === 'withdrawal')).toHaveLength(1);
});

test('P2P sync preserves a CSV entry and gets the latest positive rate for the signed-in user', async () => {
	vi.stubEnv('BINANCE_JOURNAL_USER_ID', 'owner');
	vi.stubEnv('BINANCE_API_KEY', 'test-key');
	vi.stubEnv('BINANCE_API_SECRET', 'test-secret');
	const db = convexTest(schema, modules);
	const owner = db.withIdentity({ subject: 'owner' });
	const other = db.withIdentity({ subject: 'other' });
	const deposit = toLedgerEntry(row)!;
	const sell = toLedgerEntry({
		...row,
		tradeType: 'SELL',
		orderNumber: '2',
		createTime: createTime + 86400000,
		unitPrice: '306'
	})!;
	await owner.mutation(api.ledger.batchCreateLedger, {
		entries: [
			{ ...deposit, notes: 'Keep this note', my_bank: 'My bank' },
			{ type: 'deposit', date: '2026-11-15', usd_rate: 0 }
		]
	});
	const job = { userId: 'owner', leaseUntil: Date.now() + 60_000 };
	await db.run((ctx) => ctx.db.insert('binance_p2p_sync', job));
	await expect(
		db.mutation(internal.binanceP2pState.saveBatch, { ...job, entries: [deposit, sell] })
	).resolves.toBe(true);
	await expect(
		db.mutation(internal.binanceP2pState.saveBatch, { ...job, entries: [deposit, sell] })
	).resolves.toBe(true);
	const saved = await owner.query(api.ledger.getLedger, {});
	expect(saved).toHaveLength(3);
	expect(saved.find((entry) => entry.order_number === row.orderNumber)).toMatchObject({
		notes: 'Keep this note',
		my_bank: 'My bank'
	});
	expect(await owner.query(api.ledger.getLkrRate, {})).toEqual({ rate: 306, date: '2026-11-14' });
	expect(await other.query(api.ledger.getLkrRate, {})).toBeNull();
	expect(await other.query(api.binanceP2pState.status, {})).toBeNull();
});
