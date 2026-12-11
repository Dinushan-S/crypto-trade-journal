// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { load } from './+page.server';
import { formatPnl } from '../../../lib/utils';

async function loadTrades(trades: Record<string, unknown>[], query = '') {
	return (await load({
		locals: {
			convex: {
				query: vi
					.fn()
					.mockResolvedValueOnce(trades)
					.mockResolvedValueOnce(null)
					.mockResolvedValueOnce({ rate: 305, date: '2026-11-13' })
			}
		},
		url: new URL(`http://localhost/trades${query}`)
	} as unknown as Parameters<typeof load>[0])) as Exclude<Awaited<ReturnType<typeof load>>, void>;
}

describe('trade summary cards', () => {
	it('does not display totals assembled across different import revisions', async () => {
		const batch = {
			count: 1,
			unconverted: 0,
			realized: 0,
			commission: -1,
			funding: 0,
			clearance: 0,
			net: -1,
			from: '2026-11-13',
			to: '2026-11-13'
		};
		const query = vi
			.fn()
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce({ ...batch, revision: 1, isDone: false, continueCursor: 'next' })
			.mockResolvedValueOnce({ ...batch, revision: 2, isDone: true, continueCursor: '' });
		await expect(
			load({
				locals: { convex: { query } },
				url: new URL('http://localhost/trades')
			} as unknown as Parameters<typeof load>[0])
		).rejects.toThrow('Transactions changed');
	});
	it('summarizes every filtered trade before pagination', async () => {
		const trades = Array.from({ length: 51 }, (_, i) => ({
			_id: String(i),
			coin: 'BTC',
			pnl: 2,
			win: true
		}));
		trades.push({ _id: 'other', coin: 'ETH', pnl: -100, win: false });
		const data = await loadTrades(trades, '?coin=BTC&page=2');
		expect(data.trades).toHaveLength(1);
		expect(data.lkr).toEqual({ rate: 305, date: '2026-11-13' });
		expect(formatPnl(-3, data.lkr.rate)).toBe('-$3.00 / -LKR 915.00');
		expect(formatPnl(3, undefined)).toBe('+$3.00');
		expect(data.total).toBe(51);
		expect(data.summary).toEqual({
			totalPnl: 102,
			wins: 51,
			losses: 0,
			breakEven: 0,
			winRate: 100
		});
	});

	it('includes realized partial PnL without counting an unfinished group as an outcome', async () => {
		const data = await loadTrades([
			{ _id: 'win', pnl: 10, win: true },
			{ _id: 'loss', pnl: -4, loss: true },
			{ _id: 'be', pnl: 0, be: true },
			{ _id: 'partial', pnl: 3, is_group: true, status: 'Partially closed' }
		]);
		expect(data.summary).toEqual({
			totalPnl: 9,
			wins: 1,
			losses: 1,
			breakEven: 1,
			winRate: expect.closeTo(33.3333)
		});
	});

	it('returns zero values when no trades match', async () => {
		const data = await loadTrades([{ _id: 'other', coin: 'ETH', pnl: -10 }], '?coin=BTC');
		expect(data.summary).toEqual({ totalPnl: 0, wins: 0, losses: 0, breakEven: 0, winRate: 0 });
	});
});
