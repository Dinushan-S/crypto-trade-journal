import { expect, test } from 'vitest';
import { formatDuration, positionTimes, type PositionFill } from './positionOpen';

const H = 3_600_000;
const fill = (
	orderId: string,
	time: number,
	side: 'BUY' | 'SELL',
	quantity: number,
	price: number,
	realized = 0,
	positionSide = 'BOTH'
): PositionFill => ({
	orderId,
	symbol: 'BTCUSDT',
	time,
	side,
	quantity,
	price,
	realized,
	positionSide
});

test('finds the open time for partial and full closes of a one-way long', () => {
	const times = positionTimes([
		fill('1', 0, 'BUY', 1, 100),
		fill('2', H, 'BUY', 1, 110), // add: avg 105
		fill('3', 2 * H, 'SELL', 1, 120, 15), // partial close
		fill('4', 3 * H, 'SELL', 1, 90, -15) // final close
	]);
	expect(times.get('BTCUSDT::3')).toEqual({ openedAt: 0, closedAt: 2 * H });
	expect(times.get('BTCUSDT::4')).toEqual({ openedAt: 0, closedAt: 3 * H });
});

test('a reversal closes the long and opens a short at the same fill', () => {
	const times = positionTimes([
		fill('1', 0, 'BUY', 1, 100),
		fill('2', H, 'SELL', 3, 110, 10), // close 1 long, open 2 short @110
		fill('3', 5 * H, 'BUY', 2, 100, 20) // close short
	]);
	expect(times.get('BTCUSDT::2')?.openedAt).toBe(0);
	expect(times.get('BTCUSDT::3')?.openedAt).toBe(H);
});

test('positions opened before the history starts are left out', () => {
	const times = positionTimes([
		fill('0', 0, 'SELL', 1, 120, 20), // closes an unseen long
		fill('1', H, 'BUY', 1, 100), // add to an unseen 2 BTC long @ 90
		fill('2', 2 * H, 'SELL', 1, 110, 15), // realized implies entry 95, not 100
		fill('3', 3 * H, 'BUY', 1, 100),
		fill('4', 4 * H, 'SELL', 1, 110, 10)
	]);
	expect(times.has('BTCUSDT::0')).toBe(false);
	expect(times.has('BTCUSDT::2')).toBe(false);
	expect(times.get('BTCUSDT::4')?.openedAt).toBe(3 * H);
});

test('hedge mode tracks long and short sides separately', () => {
	const times = positionTimes([
		fill('1', 0, 'BUY', 1, 100, 0, 'LONG'),
		fill('2', H, 'SELL', 1, 100, 0, 'SHORT'),
		fill('3', 2 * H, 'BUY', 1, 90, 10, 'SHORT'),
		fill('4', 3 * H, 'SELL', 1, 105, 5, 'LONG')
	]);
	expect(times.get('BTCUSDT::3')?.openedAt).toBe(H);
	expect(times.get('BTCUSDT::4')?.openedAt).toBe(0);
});

test('formats durations', () => {
	expect(formatDuration(45_000)).toBe('45s');
	expect(formatDuration(2 * H + 30 * 60_000)).toBe('2h 30m');
	expect(formatDuration(27 * H)).toBe('1d 3h');
});
