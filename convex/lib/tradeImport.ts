type Financials = {
	order_id?: string;
	quantity?: number;
	pnl?: number;
	fee?: number;
	exit_price?: number;
};

export function validateReimportTotals(existing: Financials, incoming: Financials) {
	// Order aggregates cannot prove that a new export contains every original fill.
	for (const field of ['quantity', 'pnl', 'fee', 'exit_price'] as const) {
		const value = incoming[field];
		if (value === undefined) continue;
		const saved = existing[field];
		const tolerance = Number.EPSILON * 8 * Math.max(1, Math.abs(value), Math.abs(saved ?? 0));
		if (saved === undefined || Math.abs(saved - value) > tolerance) {
			throw new Error(
				`Order ${incoming.order_id ?? existing.order_id}: imported financial totals differ. The CSV may contain only some fills. Existing totals were kept; correct this trade manually before re-importing.`
			);
		}
	}
}

// Binance realized PnL is gross of fees: Long = (exit - entry) * qty, Short = (entry - exit) * qty.
// ponytail: assumes the order only closed; a one-way reversal order (close + open) skews it.
export function derivedEntryPrice(t: {
	position: string;
	exit_price?: number;
	quantity?: number;
	pnl?: number;
}) {
	if (!t.exit_price || !t.quantity || t.quantity <= 0 || t.pnl === undefined) return undefined;
	const sign = t.position === 'Long' ? 1 : t.position === 'Short' ? -1 : 0;
	if (!sign) return undefined;
	const entry = t.exit_price - (sign * t.pnl) / t.quantity;
	return entry > 0 && Number.isFinite(entry) ? Math.round(entry * 1e8) / 1e8 : undefined;
}
