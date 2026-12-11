// Number formatting shared by the dashboard (matches the approved Night desk mockup).

export const usd = (n: number, d = 2) =>
	'$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Signed money: +$12.30 / −$4.10 (true minus sign). */
export const signed = (n: number, d = 2) => (n >= 0 ? '+' : '−') + usd(n, d);

export const pnlClass = (n: number | null | undefined) =>
	n == null ? '' : n >= 0 ? 'win' : 'loss';

/** Prices: ≥1000 → 1 decimal, ≥10 → 2, otherwise 4. */
export const price = (n: number | null | undefined) => {
	if (n == null) return '—';
	const d = n >= 1000 ? 1 : n >= 10 ? 2 : 4;
	return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};

export const lkr = (n: number) => {
	const a = Math.abs(n),
		s = n < 0 ? '−' : '';
	if (a >= 1e6) return `${s}LKR ${(a / 1e6).toFixed(2)}M`;
	if (a >= 1000) return `${s}LKR ${Math.round(a / 1000)}k`;
	return `${s}LKR ${Math.round(a)}`;
};

/** "2026-11-13" → "13 Nov" */
export const shortDate = (iso: string | null | undefined) => {
	if (!iso) return '—';
	const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

export const monthName = (
	ym: string,
	opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }
) => {
	const [y, m] = ym.split('-').map(Number);
	return new Date(y, m - 1, 1).toLocaleDateString('en-GB', opts);
};

export const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export type DayTrade = {
	id: string;
	coin: string;
	position: string;
	date_opened: string | null;
	date_closed: string | null;
	time: string | null;
	entry_price: number | null;
	exit_price: number | null;
	pnl: number;
	completed: boolean;
	outcome_win: boolean;
};
export type DayStat = { netPnl: number; tradeCount: number; trades: DayTrade[] };

/** Net PnL, distinct trades, and wins among completed trades for the given days. */
export function summarize(stats: (DayStat | null | undefined)[]) {
	const days = stats.filter(Boolean) as DayStat[];
	const all = days.flatMap((d) => d.trades ?? []);
	const completed = all.filter((t) => t.completed);
	const wins = completed.filter((t) => t.outcome_win).length;
	return {
		netPnl: days.reduce((s, d) => s + d.netPnl, 0),
		trades: new Set(all.map((t) => t.id)).size,
		completed: completed.length,
		wins,
		winRate: completed.length ? (wins / completed.length) * 100 : 0
	};
}
