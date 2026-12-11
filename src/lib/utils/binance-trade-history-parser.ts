import Papa from 'papaparse';
import { parseBinanceDate as parseTHDate, type FuturesTrade } from './binance-parser';
import { formatDuration, positionTimes } from '../../../convex/lib/positionOpen';

export interface TradeHistoryTrade extends FuturesTrade {
	fee: number;
	duration?: string;
}

function liquidationFlag(row: Record<string, string>): boolean | undefined {
	const columns = new Map(
		Object.entries(row).map(([key, value]) => [
			key.trim().toLowerCase(),
			value.trim().toLowerCase()
		])
	);
	for (const key of ['liquidated', 'liquidation', 'is liquidated', 'is_liquidated']) {
		const value = columns.get(key);
		if (!value) continue;
		if (['true', 'yes', '1', 'liquidated', 'liquidation'].includes(value)) return true;
		if (['false', 'no', '0', 'not liquidated'].includes(value)) return false;
		throw new Error('Unrecognized liquidation value: ' + value);
	}
	for (const key of [
		'closed reason',
		'close reason',
		'order type',
		'type',
		'status',
		'execution type'
	]) {
		const value = columns.get(key)?.replace(/[_-]/g, ' ');
		if (value && ['liquidated', 'liquidation', 'forced liquidation'].includes(value)) return true;
	}
	return undefined;
}

function parseFee(feeStr: string): number {
	// "0.08825600USDT" → 0.088256
	return parseFloat(feeStr.replace(/[A-Za-z]+$/, '').trim()) || 0;
}

export function parseTradeHistoryCSV(csvText: string): TradeHistoryTrade[] {
	const cleaned = csvText.replace(/^\uFEFF/, '');

	const result = Papa.parse<Record<string, string>>(cleaned, {
		header: true,
		transformHeader: (header) => header.trim(),
		skipEmptyLines: true
	});

	const rows = result.data;
	if (rows.length === 0) throw new Error('The CSV file appears to be empty.');

	const headers = Object.keys(rows[0]).map((h) => h.trim());
	if (!headers.includes('Realized Profit') || !headers.includes('Order ID')) {
		throw new Error(`Not a Trade History CSV. Columns found: ${headers.join(', ')}`);
	}

	// Group fills by Order ID
	const orderMap = new Map<string, typeof rows>();
	for (const row of rows) {
		const orderId = row['Order ID']?.trim();
		if (!orderId) continue;
		const key = (row['Symbol']?.trim() ?? '') + '::' + orderId;
		if (!orderMap.has(key)) orderMap.set(key, []);
		orderMap.get(key)!.push(row);
	}

	// Opening rows (zero realized PnL) give each position's entry time. Times are read in the export's own timezone.
	const toMs = (raw: string) => {
		const { date, time } = parseTHDate(raw);
		return Date.parse(date + 'T' + time + 'Z');
	};
	const chronological =
		rows.length > 1 && (rows[0]['Time'] ?? '') > (rows[rows.length - 1]['Time'] ?? '')
			? [...rows].reverse()
			: rows;
	const times = positionTimes(
		chronological.flatMap((r) => {
			const orderId = r['Order ID']?.trim();
			const time = toMs(r['Time'] ?? '');
			if (!orderId || !Number.isFinite(time)) return [];
			return [
				{
					orderId,
					symbol: r['Symbol']?.trim() ?? '',
					time,
					side: r['Side']?.trim().toUpperCase() === 'BUY' ? ('BUY' as const) : ('SELL' as const),
					quantity: parseFloat(r['Quantity'] ?? '0') || 0,
					price: parseFloat(r['Price'] ?? '0') || 0,
					realized: parseFloat(r['Realized Profit'] ?? '0') || 0
				}
			];
		})
	);

	const trades: TradeHistoryTrade[] = [];

	for (const [orderId, fills] of orderMap) {
		const flags = fills.map(liquidationFlag);
		const liquidated = flags.includes(true) ? true : flags.includes(false) ? false : undefined;
		// Sum realized profit; skip opening orders (RP == 0)
		const totalRP = fills.reduce((s, r) => s + (parseFloat(r['Realized Profit'] ?? '0') || 0), 0);
		if (Math.abs(totalRP) < 0.000001) continue;

		const symbol = fills[0]['Symbol']?.trim() ?? '';
		const coin = symbol.endsWith('USDT')
			? symbol.slice(0, -4)
			: symbol.endsWith('BUSD')
				? symbol.slice(0, -4)
				: symbol;

		// Closing side determines position direction:
		// SELL to close → was Long; BUY to close → was Short
		const closingSide = fills[0]['Side']?.trim().toUpperCase();
		const position: 'Long' | 'Short' = closingSide === 'SELL' ? 'Long' : 'Short';

		// Weighted average exit price
		let totalQty = 0;
		let weightedPrice = 0;
		for (const f of fills) {
			const qty = parseFloat(f['Quantity'] ?? '0') || 0;
			const price = parseFloat(f['Price'] ?? '0') || 0;
			totalQty += qty;
			weightedPrice += price * qty;
		}
		const exit_price = totalQty > 0 ? weightedPrice / totalQty : null;

		// Total fees
		const fee = fills.reduce((s, r) => s + parseFee(r['Fee'] ?? '0'), 0);

		// Latest fill time = close date (CSV is sorted newest-first, but find max to be safe)
		const latestFill = fills.reduce(
			(latest, f) => ((f['Time'] ?? '') > (latest['Time'] ?? '') ? f : latest),
			fills[0]
		);
		const { date: date_closed, time } = parseTHDate(latestFill['Time'] ?? '');

		// Round to avoid floating-point noise
		const pnl = Math.round(totalRP * 1e8) / 1e8;
		const span = times.get(orderId);
		const opened = span ? new Date(span.openedAt).toISOString() : undefined;

		trades.push({
			coin,
			position,
			entry_price: null,
			exit_price,
			quantity: totalQty || null,
			pnl,
			...(liquidated === undefined ? {} : { liquidated }),
			date: opened ? opened.slice(0, 10) : date_closed,
			time: opened ? opened.slice(11, 19) : time,
			...(span ? { duration: formatDuration(span.closedAt - span.openedAt) } : {}),
			date_closed,
			time_closed: time,
			fee,
			win: pnl > 0,
			loss: pnl < 0,
			be: pnl === 0,
			order_id: orderId,
			source: 'futures_import'
		});
	}

	return trades;
}
