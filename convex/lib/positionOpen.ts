// Rebuilds positions from fills to find when each closing order's position was opened.
// No Convex imports: the CSV parser in src/ uses this too.

export type PositionFill = {
	orderId: string;
	symbol: string;
	time: number; // ms; any fixed timezone, as long as every fill uses the same one
	side: 'BUY' | 'SELL';
	positionSide?: string; // 'BOTH' (one-way), 'LONG' or 'SHORT' (hedge mode)
	quantity: number;
	price: number;
	realized: number; // gross realized PnL of this fill
};

type Position = { dir: number; size: number; avg: number; openedAt: number; valid: boolean };

/**
 * Returns `symbol::orderId` -> { openedAt, closedAt } for orders that closed part of a position
 * whose opening fills are all in `fills`. Positions opened before the first fill are left out:
 * each close's realized PnL must match the average entry built from the fills seen.
 */
export function positionTimes(fills: PositionFill[]) {
	const sorted = [...fills].sort((a, b) => a.time - b.time); // stable: same-ms fills keep input order
	const positions = new Map<string, Position>();
	const orders = new Map<string, { openedAt: number; closedAt: number; valid: boolean }>();
	const flat = (): Position => ({ dir: 0, size: 0, avg: 0, openedAt: 0, valid: false });

	for (const fill of sorted) {
		const hedge = fill.positionSide === 'LONG' || fill.positionSide === 'SHORT';
		const key = fill.symbol + '|' + (hedge ? fill.positionSide : 'BOTH');
		const pos = positions.get(key) ?? flat();
		positions.set(key, pos);
		const fillDir = fill.side === 'BUY' ? 1 : -1;
		const sideDir = fill.positionSide === 'LONG' ? 1 : fill.positionSide === 'SHORT' ? -1 : 0;
		const closes = hedge ? fillDir !== sideDir : pos.dir !== 0 && fillDir !== pos.dir;
		const orderKey = fill.symbol + '::' + fill.orderId;

		if (!closes) {
			if (Math.abs(fill.realized) > 1e-9) {
				// Binance says this fill closed something we never saw open: history starts mid-position.
				markOrder(orders, orderKey, fill.time, 0, false);
				Object.assign(pos, flat());
				continue;
			}
			if (pos.dir === 0)
				Object.assign(pos, {
					dir: hedge ? sideDir : fillDir,
					size: 0,
					avg: 0,
					openedAt: fill.time,
					valid: true
				});
			pos.avg = (pos.avg * pos.size + fill.price * fill.quantity) / (pos.size + fill.quantity);
			pos.size += fill.quantity;
			continue;
		}

		const closing = Math.min(fill.quantity, pos.size);
		const overshoot = fill.quantity > pos.size * (1 + 1e-9) + 1e-12;
		// Realized PnL covers only the closed part, so a reversal divides by `closing`.
		const implied = fill.price - (pos.dir * fill.realized) / closing;
		const matches =
			closing > 0 &&
			!(hedge && overshoot) &&
			Math.abs(implied - pos.avg) <= pos.avg * 1e-5 + 2e-8 / closing;
		markOrder(orders, orderKey, fill.time, pos.openedAt, pos.valid && matches);
		const remaining = fill.quantity - closing;
		pos.size -= closing;
		if (pos.size <= Math.max(1e-12, closing * 1e-9)) Object.assign(pos, flat());
		if (remaining > 1e-12 && !hedge) {
			// One-way reversal: the rest of the fill opens a new position in the other direction.
			Object.assign(pos, {
				dir: fillDir,
				size: remaining,
				avg: fill.price,
				openedAt: fill.time,
				valid: matches
			});
		}
	}

	const result = new Map<string, { openedAt: number; closedAt: number }>();
	for (const [key, order] of orders)
		if (order.valid) result.set(key, { openedAt: order.openedAt, closedAt: order.closedAt });
	return result;
}

function markOrder(
	orders: Map<string, { openedAt: number; closedAt: number; valid: boolean }>,
	key: string,
	time: number,
	openedAt: number,
	valid: boolean
) {
	const order = orders.get(key);
	if (!order) orders.set(key, { openedAt, closedAt: time, valid });
	else {
		order.closedAt = Math.max(order.closedAt, time);
		order.openedAt = Math.min(order.openedAt, openedAt);
		order.valid &&= valid;
	}
}

export function formatDuration(ms: number) {
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 1) return Math.max(0, Math.round(ms / 1000)) + 's';
	const parts = [
		[Math.floor(minutes / 1440), 'd'],
		[Math.floor(minutes / 60) % 24, 'h'],
		[minutes % 60, 'm']
	] as const;
	return parts
		.filter(([n]) => n > 0)
		.map(([n, unit]) => n + unit)
		.join(' ');
}
