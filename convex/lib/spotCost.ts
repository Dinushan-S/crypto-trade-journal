// Spot cost basis: weighted average cost in USD, with USDT, USDC and FDUSD each valued at $1.
// Each fill becomes legs:
// - The base asset is bought or sold for the quote amount in USD. A pair quoted in another coin, such as ETHBTC,
//   uses `quoteUsd`, the quote coin's USD price at the fill time, and also sells or buys the quote coin.
// - A base-asset fee changes the quantity received or spent. A quote fee adds to the cost or reduces the proceeds.
// - A fee paid in a third asset, such as BNB, is also a disposal of that asset at its USD value.
//   Without a price at the fill time, it uses the current mark and is flagged as estimated.
// - Earn rewards are added at zero cost after the fills.
// - Quantity sold beyond the tracked holding has no cost basis. Its proceeds are left out of realized PnL.
// - The tracked holding is then reconciled with the live Spot plus Earn balance. Any extra balance has no cost
//   basis, for example from deposits or history before the first fill. Any shortfall was moved out at average cost.

export const USD_QUOTES = ['USDT', 'USDC', 'FDUSD'];

export type SpotFill = {
	id: string;
	orderId: string;
	symbol: string;
	base: string;
	quote: string;
	time: number;
	isBuyer: boolean;
	qty: number;
	price: number;
	quoteQty: number;
	commission: number;
	commissionAsset: string;
	/** USD price of the quote asset at the fill time. 1 for USD quotes. */
	quoteUsd?: number;
	/** USD price of a third-asset fee at the fill time. */
	feeUsd?: number;
};

type Leg = { time: number; order: string; buy: boolean; qty: number; usd: number };

export type SpotHolding = ReturnType<typeof spotHoldings>[number];

const isUsd = (asset: string) => USD_QUOTES.includes(asset);

export function spotHoldings(
	fills: SpotFill[],
	balances: Record<string, number>,
	marks: Record<string, number>,
	rewards: Record<string, number> = {}
) {
	const mark = (asset: string) => (isUsd(asset) ? 1 : marks[asset]);
	const legs = new Map<string, Leg[]>();
	const shown = new Map<string, SpotFill[]>();
	const estimated = new Set<string>();
	const unpriced = new Set<string>();
	const fees = new Map<string, number>();
	const track = (asset: string) => {
		if (!isUsd(asset) && !legs.has(asset)) {
			legs.set(asset, []);
			shown.set(asset, []);
		}
		return legs.get(asset);
	};
	for (const [asset, balance] of Object.entries(balances)) if (balance > 0) track(asset);
	for (const asset of Object.keys(rewards)) track(asset);

	for (const fill of fills) {
		const order = fill.time + ':' + fill.id.padStart(20, '0');
		const quoteUsd = isUsd(fill.quote) ? 1 : (fill.quoteUsd ?? mark(fill.quote));
		if (quoteUsd === undefined) unpriced.add(fill.base);
		const q = quoteUsd ?? 0;
		const feeAsset = fill.commissionAsset;
		const feeInBase = feeAsset === fill.base ? fill.commission : 0;
		const feeInQuote = feeAsset === fill.quote ? fill.commission : 0;
		let fee = feeInBase * fill.price * q + feeInQuote * q;
		if (!feeInBase && !feeInQuote && fill.commission > 0) {
			const price = isUsd(feeAsset) ? 1 : (fill.feeUsd ?? mark(feeAsset));
			if (fill.feeUsd === undefined && !isUsd(feeAsset)) estimated.add(fill.base);
			fee = fill.commission * (price ?? 0);
			track(feeAsset)?.push({ time: fill.time, order, buy: false, qty: fill.commission, usd: fee });
		}
		fees.set(fill.base, (fees.get(fill.base) ?? 0) + fee);
		const value = fill.quoteQty * q;
		const base = track(fill.base);
		const quote = track(fill.quote);
		if (base) shown.get(fill.base)!.push(fill);
		if (quote) shown.get(fill.quote)!.push(fill);
		if (fill.isBuyer) {
			base?.push({
				time: fill.time,
				order,
				buy: true,
				qty: fill.qty - feeInBase,
				usd: value + (feeInBase ? 0 : fee)
			});
			quote?.push({
				time: fill.time,
				order,
				buy: false,
				qty: fill.quoteQty + feeInQuote,
				usd: (fill.quoteQty + feeInQuote) * q
			});
		} else {
			base?.push({
				time: fill.time,
				order,
				buy: false,
				qty: fill.qty + feeInBase,
				usd: value - (feeInBase ? 0 : fee)
			});
			quote?.push({
				time: fill.time,
				order,
				buy: true,
				qty: fill.quoteQty - feeInQuote,
				usd: (fill.quoteQty - feeInQuote) * q
			});
		}
	}

	return [...legs]
		.map(([asset, rows]) => {
			rows.sort((a, b) => a.time - b.time || (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
			const reward = rewards[asset] ?? 0;
			if (reward > 0) rows.push({ time: Infinity, order: '', buy: true, qty: reward, usd: 0 });
			const price = mark(asset);
			let held = 0,
				cost = 0,
				realized = 0,
				bought = 0,
				sold = 0,
				soldWithoutBasis = 0;
			for (const leg of rows) {
				if (leg.buy) {
					if (leg.time !== Infinity) bought += leg.qty;
					held += leg.qty;
					cost += leg.usd;
				} else {
					const covered = Math.min(leg.qty, Math.max(held, 0));
					const average = held > 0 ? cost / held : 0;
					sold += leg.qty;
					soldWithoutBasis += leg.qty - covered;
					realized += leg.usd * (covered / leg.qty) - average * covered;
					cost -= average * covered;
					held -= covered;
				}
			}

			const balance = balances[asset] ?? 0;
			const dust = (qty: number) =>
				Math.abs(qty) < 1e-8 || (price !== undefined && Math.abs(qty) * price < 0.01);
			const diff = balance - held;
			const unknownBasisQty = diff > 0 && !dust(diff) ? diff : 0;
			const transferredOutQty = diff < 0 && !dust(diff) ? -diff : 0;
			if (diff < 0) {
				cost -= cost * (-diff / held);
				held = balance;
			}
			const withBasis = Math.max(held, 0);
			const fills = shown
				.get(asset)!
				.sort((a, b) => a.time - b.time || Number(a.id) - Number(b.id));
			return {
				asset,
				balance,
				mark: price ?? null,
				value: price === undefined ? null : balance * price,
				heldWithBasis: withBasis,
				averageCost: withBasis > 0 ? cost / withBasis : null,
				costBasis: withBasis > 0 ? cost : 0,
				unrealized: price === undefined || withBasis <= 0 ? null : withBasis * price - cost,
				realized,
				reward,
				bought,
				sold,
				fees: fees.get(asset) ?? 0,
				unknownBasisQty,
				soldWithoutBasisQty: dust(soldWithoutBasis) ? 0 : soldWithoutBasis,
				transferredOutQty,
				feeEstimated: estimated.has(asset),
				quoteUnpriced: unpriced.has(asset),
				firstTrade: fills[0]?.time ?? null,
				lastTrade: fills.at(-1)?.time ?? null,
				fills
			};
		})
		.sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.realized - a.realized);
}
