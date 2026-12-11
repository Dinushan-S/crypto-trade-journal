// @vitest-environment node
/// <reference types="vite/client" />
import { createHmac } from 'node:crypto';
import { convexTest } from 'convex-test';
import { afterEach, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import { spotHoldings, type SpotFill, type SpotHolding } from './lib/spotCost';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

const fill = (overrides: Partial<SpotFill>): SpotFill => ({
	id: '1',
	orderId: '1',
	symbol: 'SOLUSDT',
	base: 'SOL',
	quote: 'USDT',
	time: 1,
	isBuyer: true,
	qty: 10,
	price: 100,
	quoteQty: 1000,
	commission: 0,
	commissionAsset: 'USDT',
	...overrides
});

test('average cost covers partial sales, base, quote and third-asset fees', () => {
	const [sol] = spotHoldings(
		[
			fill({ id: '1', commission: 0.01, commissionAsset: 'SOL' }),
			fill({ id: '2', time: 2, price: 200, quoteQty: 2000, commission: 2 }),
			fill({
				id: '3',
				time: 3,
				isBuyer: false,
				qty: 5,
				price: 300,
				quoteQty: 1500,
				commission: 0.01,
				commissionAsset: 'BNB'
			})
		],
		{ SOL: 14.99 },
		{ SOL: 250, BNB: 600 }
	);
	// Held 19.99 for 3002 USD. Selling 5 costs 750.875... and the BNB fee is estimated at 6 USD.
	const average = 3002 / 19.99;
	expect(sol.averageCost).toBeCloseTo(average, 8);
	expect(sol.realized).toBeCloseTo(1494 - 5 * average, 8);
	expect(sol.unrealized).toBeCloseTo(14.99 * (250 - average), 8);
	expect(sol).toMatchObject({
		feeEstimated: true,
		unknownBasisQty: 0,
		soldWithoutBasisQty: 0,
		transferredOutQty: 0,
		value: 3747.5
	});
});

test('flags balances and sales without cost basis and transfers out', () => {
	const holdings = spotHoldings(
		[
			fill({ id: '1', qty: 1, quoteQty: 100, base: 'ETH', symbol: 'ETHUSDT' }),
			fill({
				id: '2',
				time: 2,
				isBuyer: false,
				qty: 3,
				quoteQty: 300,
				base: 'ETH',
				symbol: 'ETHUSDT'
			}),
			fill({ id: '3', qty: 10, quoteQty: 1000 })
		],
		{ ETH: 4, SOL: 6, USDT: 50 },
		{ ETH: 100, SOL: 100 }
	);
	const eth = holdings.find((row) => row.asset === 'ETH')!;
	const sol = holdings.find((row) => row.asset === 'SOL')!;
	expect(eth).toMatchObject({
		realized: 0,
		soldWithoutBasisQty: 2,
		unknownBasisQty: 4,
		heldWithBasis: 0,
		unrealized: null
	});
	expect(sol).toMatchObject({
		transferredOutQty: 4,
		heldWithBasis: 6,
		costBasis: 600,
		unrealized: 0
	});
	expect(holdings.some((row) => row.asset === 'USDT')).toBe(false);
});

test('third-asset fees are spent from that asset, not reported as a transfer', () => {
	const holdings = spotHoldings(
		[
			fill({ id: '1', base: 'BNB', symbol: 'BNBUSDT', qty: 1, quoteQty: 600 }),
			fill({ id: '2', time: 2, commission: 0.1, commissionAsset: 'BNB' })
		],
		{ BNB: 0.9, SOL: 10 },
		{ BNB: 600, SOL: 100 }
	);
	expect(holdings.find((row) => row.asset === 'BNB')).toMatchObject({
		transferredOutQty: 0,
		costBasis: 540,
		heldWithBasis: 0.9
	});
	expect(holdings.find((row) => row.asset === 'SOL')).toMatchObject({
		costBasis: 1060,
		feeEstimated: true
	});
});

test('coin-to-coin fills value both legs at the quote price and Earn rewards cost nothing', () => {
	const holdings = spotHoldings(
		[
			fill({
				id: '1',
				symbol: 'ETHBTC',
				base: 'ETH',
				quote: 'BTC',
				qty: 1,
				price: 0.05,
				quoteQty: 0.05,
				quoteUsd: 60000
			})
		],
		{ ETH: 1, BTC: 0.051 },
		{ ETH: 3000, BTC: 60000 },
		{ BTC: 0.001 }
	);
	const eth = holdings.find((row) => row.asset === 'ETH')!;
	const btc = holdings.find((row) => row.asset === 'BTC')!;
	expect(eth).toMatchObject({ costBasis: 3000, unknownBasisQty: 0, fills: [{ id: '1' }] });
	expect(btc).toMatchObject({
		reward: 0.001,
		soldWithoutBasisQty: 0.05,
		heldWithBasis: 0.001,
		costBasis: 0
	});
	expect(btc.unknownBasisQty).toBeCloseTo(0.05, 10);
});

test('stablecoin-to-stablecoin fills only move stablecoins', () => {
	expect(
		spotHoldings(
			[
				fill({ symbol: 'USDCUSDT', base: 'USDC', quote: 'USDT', qty: 100, price: 1, quoteQty: 100 })
			],
			{ USDC: 100 },
			{}
		)
	).toEqual([]);
});

const minute = 300_000;
const trades: Record<string, object[]> = {
	SOLUSDT: [
		{
			id: 7,
			orderId: 70,
			price: '100',
			qty: '1.5',
			quoteQty: '150',
			commission: '0.15',
			commissionAsset: 'USDT',
			time: 1000,
			isBuyer: true
		}
	],
	ETHUSDT: [
		{
			id: 8,
			orderId: 80,
			price: '2000',
			qty: '1',
			quoteQty: '2000',
			commission: '0',
			commissionAsset: 'USDT',
			time: 900,
			isBuyer: true
		},
		{
			id: 9,
			orderId: 90,
			price: '2500',
			qty: '1',
			quoteQty: '2500',
			commission: '2.5',
			commissionAsset: 'USDT',
			time: 950,
			isBuyer: false
		}
	],
	ETHBTC: [
		{
			id: 10,
			orderId: 100,
			price: '0.05',
			qty: '1',
			quoteQty: '0.05',
			commission: '0.001',
			commissionAsset: 'BNB',
			time: minute + 5,
			isBuyer: true
		}
	]
};
const unsigned = ['/api/v3/ticker/price', '/api/v3/exchangeInfo', '/api/v3/klines'];

function mockBinance(positions: unknown[]) {
	const request = vi.fn(async (input: string, init: RequestInit) => {
		const url = new URL(input);
		expect(init.method).toBe('GET');
		if (!unsigned.includes(url.pathname)) {
			expect(new Headers(init.headers).get('X-MBX-APIKEY')).toBe('read-key');
			const signature = url.searchParams.get('signature');
			url.searchParams.delete('signature');
			expect(signature).toBe(
				createHmac('sha256', 'read-secret').update(url.searchParams.toString()).digest('hex')
			);
		}
		const symbol = url.searchParams.get('symbol') ?? '';
		switch (url.origin + url.pathname) {
			case 'https://fapi.binance.com/fapi/v3/account':
				return Response.json({
					totalWalletBalance: '120.5',
					availableBalance: '100',
					totalMarginBalance: '123.5',
					totalUnrealizedProfit: '3',
					assets: [
						{
							asset: 'USDT',
							walletBalance: '120.5',
							availableBalance: '100',
							unrealizedProfit: '3'
						},
						{ asset: 'BNB', walletBalance: '0', availableBalance: '0', unrealizedProfit: '0' }
					]
				});
			case 'https://fapi.binance.com/fapi/v3/positionRisk':
				return Response.json(positions);
			case 'https://api.binance.com/api/v3/account':
				expect(url.searchParams.get('omitZeroBalances')).toBe('true');
				return Response.json({
					balances: [
						{ asset: 'SOL', free: '1', locked: '0.5' },
						{ asset: 'USDT', free: '20', locked: '0' },
						{ asset: 'ETH', free: '1', locked: '0' },
						{ asset: 'LDBTC', free: '0.06', locked: '0' },
						{ asset: 'LDUSDT', free: '5', locked: '0' },
						{ asset: 'PERL', free: '3', locked: '0' }
					]
				});
			case 'https://api.binance.com/sapi/v1/simple-earn/flexible/position':
				return Response.json({
					total: 2,
					rows: [
						{ asset: 'BTC', totalAmount: '0.06', cumulativeTotalRewards: '0.001' },
						{ asset: 'USDT', totalAmount: '5', cumulativeTotalRewards: '0.2' }
					]
				});
			case 'https://api.binance.com/sapi/v1/simple-earn/locked/position':
				return Response.json({ total: 0, rows: [] });
			case 'https://api.binance.com/api/v3/ticker/price':
				return Response.json(
					[
						['SOLUSDT', '150'],
						['ETHUSDT', '3000'],
						['币安人生USDT', '0.1'],
						['BTCUSDT', '60000'],
						['PERLUSDT', '0.001'],
						['BNBUSDT', '600']
					].map(([name, price]) => ({ symbol: name, price }))
				);
			case 'https://api.binance.com/api/v3/exchangeInfo':
				return Response.json({
					symbols: [
						['SOL', 'USDT'],
						['ETH', 'USDT'],
						['ETH', 'BTC'],
						['BTC', 'USDT'],
						['BNB', 'USDT'],
						['币安人生', 'USDT']
					].map(([baseAsset, quoteAsset]) => ({
						symbol: baseAsset + quoteAsset,
						baseAsset,
						quoteAsset
					}))
				});
			case 'https://api.binance.com/api/v3/klines':
				expect(url.searchParams.get('startTime')).toBe(String(minute));
				return Response.json([[minute, '0', '0', '0', symbol === 'BTCUSDT' ? '60000' : '600']]);
			case 'https://api.binance.com/api/v3/myTrades':
				if (url.searchParams.get('fromId') !== '0') return Response.json([]);
				return Response.json((trades[symbol] ?? []).map((row) => ({ symbol, ...row })));
			default:
				throw new Error('Unexpected endpoint ' + url.pathname);
		}
	});
	vi.stubGlobal('fetch', request);
	return request;
}

function stubOwner() {
	vi.stubEnv('BINANCE_JOURNAL_USER_ID', 'owner');
	vi.stubEnv('BINANCE_API_KEY', 'read-key');
	vi.stubEnv('BINANCE_API_SECRET', 'read-secret');
}

const tradeCalls = (request: ReturnType<typeof mockBinance>) =>
	request.mock.calls
		.map(([input]) => new URL(input))
		.filter((url) => url.pathname === '/api/v3/myTrades')
		.map((url) => url.searchParams.get('symbol') + ':' + url.searchParams.get('fromId'))
		.sort();

test('reads signed Futures snapshots for the journal owner only', async () => {
	stubOwner();
	const request = mockBinance([
		{
			symbol: 'BTCUSDT',
			positionSide: 'BOTH',
			positionAmt: '-0.01',
			entryPrice: '90000',
			markPrice: '89700',
			breakEvenPrice: '90036',
			liquidationPrice: '120000',
			notional: '-897',
			unRealizedProfit: '3',
			marginAsset: 'USDT',
			updateTime: 5
		},
		{
			symbol: 'ETHUSDT',
			positionSide: 'BOTH',
			positionAmt: '0',
			entryPrice: '0',
			markPrice: '3000',
			breakEvenPrice: '0',
			liquidationPrice: '0',
			notional: '0',
			unRealizedProfit: '0',
			marginAsset: 'USDT',
			updateTime: 0
		}
	]);
	const base = convexTest(schema, modules);
	expect(
		await base.withIdentity({ subject: 'other' }).action(api.portfolio.futures, {})
	).toBeNull();
	expect(request).not.toHaveBeenCalled();
	const futures = await base.withIdentity({ subject: 'owner' }).action(api.portfolio.futures, {});
	expect(futures).toMatchObject({
		walletBalance: 120.5,
		availableBalance: 100,
		unrealizedPnl: 3,
		assets: [{ asset: 'USDT' }],
		positions: [
			{
				symbol: 'BTCUSDT',
				side: 'Short',
				size: 0.01,
				entryPrice: 90000,
				markPrice: 89700,
				unrealizedPnl: 3
			}
		]
	});
	expect((futures as { positions: unknown[] }).positions).toHaveLength(1);
});

test('a full sync stores every pair with fills, and Spot combines them with Earn balances and rewards', async () => {
	stubOwner();
	vi.useFakeTimers();
	const request = mockBinance([]);
	const base = convexTest(schema, modules);
	const t = base.withIdentity({ subject: 'owner' });
	await expect(
		base.withIdentity({ subject: 'other' }).mutation(api.binanceSpotState.syncNow, {})
	).rejects.toThrow('unavailable');
	await t.mutation(api.binanceSpotState.syncNow, {});
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(await t.query(api.binanceSpotState.status, { now: Date.now() })).toMatchObject({
		running: false,
		error: null,
		lastFullScanAt: expect.any(Number)
	});
	expect(tradeCalls(request)).toEqual([
		'BNBUSDT:0',
		'BTCUSDT:0',
		'ETHBTC:0',
		'ETHUSDT:0',
		'SOLUSDT:0',
		'币安人生USDT:0'
	]);
	expect(await base.run((ctx) => ctx.db.query('binance_spot_pairs').collect())).toHaveLength(3);
	const stored = await base.run((ctx) => ctx.db.query('binance_spot_fills').collect());
	expect(stored.find((row) => row.fillId === 10)).toMatchObject({ quoteUsd: 60000, feeUsd: 600 });

	// Hourly runs resume stored pairs from their cursors and read the USD pairs of held coins, not every listed pair.
	request.mockClear();
	await base.mutation(internal.binanceSpotState.scheduledSync, {});
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(tradeCalls(request)).toEqual(['BTCUSDT:0', 'ETHBTC:11', 'ETHUSDT:10', 'SOLUSDT:8']);
	expect(await base.run((ctx) => ctx.db.query('binance_spot_fills').collect())).toHaveLength(4);
	vi.useRealTimers();

	const spot = await t.action(api.portfolio.spot, {});
	expect(spot).toMatchObject({
		dust: expect.arrayContaining(['PERL']),
		dustValue: 0.003,
		rewardsUsd: 60.2,
		pairs: ['ETHBTC', 'ETHUSDT', 'SOLUSDT'],
		cash: [{ asset: 'USDT', balance: 25, earn: 5, reward: 0.2 }]
	});
	const holdings = (spot as { holdings: SpotHolding[] }).holdings;
	expect(holdings.find((row) => row.asset === 'SOL')).toMatchObject({
		balance: 1.5,
		value: 225,
		costBasis: 150.15,
		fillCount: 1
	});
	const eth = holdings.find((row) => row.asset === 'ETH')!;
	expect(eth).toMatchObject({ balance: 1, realized: 497.5, unknownBasisQty: 0, fillCount: 3 });
	expect(eth.costBasis).toBeCloseTo(3000.6, 8);
	expect(holdings.find((row) => row.asset === 'BTC')).toMatchObject({
		spot: 0,
		earn: 0.06,
		reward: 0.001,
		soldWithoutBasisQty: 0.05
	});
});

test('reports an empty position list and a sanitized error', async () => {
	stubOwner();
	mockBinance([]);
	const t = convexTest(schema, modules).withIdentity({ subject: 'owner' });
	expect(await t.action(api.portfolio.futures, {})).toMatchObject({ positions: [] });
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response('read-secret', { status: 451 }))
	);
	expect(await t.action(api.portfolio.futures, {})).toEqual({
		error: 'Binance returned HTTP 451.'
	});
});
