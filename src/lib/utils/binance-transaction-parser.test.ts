import { expect, test } from 'vitest';
import { isTransactionCSV, parseTransactionCSV } from './binance-transaction-parser';

const header = 'Time,Type,Amount,Asset,Symbol,Transaction ID';
test('detects transactions, preserves large IDs, and converts export time to UTC', () => {
	const csv =
		'\uFEFF' + header + '\n2026-11-13 01:00:00,FUNDING_FEE,-0.04,USDT,PUMPUSDT,1234567890123456789';
	expect(isTransactionCSV(csv)).toBe(true);
	expect(isTransactionCSV('Time,Symbol,Order ID\n2026-11-13,BTCUSDT,1')).toBe(false);
	expect(parseTransactionCSV(csv, 5)[0]).toMatchObject({
		time_utc: '2026-11-12T20:00:00.000Z',
		transaction_id: '1234567890123456789',
		amount: -0.04
	});
});

test('rejects invalid money, dates, types and unsupported currency conversions', () => {
	for (const row of [
		'2026-11-13 05:00:00,COMMISSION,NaN,USDT,BTCUSDT,1',
		'2026-02-30 05:00:00,COMMISSION,-1,USDT,BTCUSDT,1',
		'2026-11-13 05:00:00,COMMISSION,-1,BNB,BTCUSDT,1',
		'2026-11-13 05:00:00,UNKNOWN,-1,USDT,BTCUSDT,1'
	])
		expect(() => parseTransactionCSV(header + '\n' + row, 5)).toThrow();
});

test('uses an explicit order ID without treating a transaction ID as an order', () => {
	const csv = header + ',Order ID\n2026-11-13 05:00:00,COMMISSION,-1,USDT,BTCUSDT,987,123';
	expect(parseTransactionCSV(csv, 5)[0]).toMatchObject({
		transaction_id: '987',
		order_id: 'BTCUSDT::123'
	});
	expect(
		parseTransactionCSV(header + '\n2026-11-13 05:00:00,COMMISSION,-1,USDT,BTCUSDT,123', 5)[0]
	).not.toHaveProperty('order_id');
});
