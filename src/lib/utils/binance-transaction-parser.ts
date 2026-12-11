import Papa from 'papaparse';

const types = ['REALIZED_PNL', 'COMMISSION', 'FUNDING_FEE', 'INSURANCE_CLEAR', 'TRANSFER'] as const;
export type BinanceTransaction = {
	transaction_id: string;
	type: (typeof types)[number];
	asset: string;
	symbol: string;
	amount: number;
	time: string;
	time_utc: string;
	order_id?: string;
};

export function isTransactionCSV(csv: string) {
	const { meta } = Papa.parse(csv.replace(/^\uFEFF/, ''), {
		header: true,
		preview: 1,
		transformHeader: (h) => h.trim()
	});
	return ['Transaction ID', 'Type', 'Asset'].every((h) => meta.fields?.includes(h));
}

export function parseTransactionCSV(csv: string, offsetHours: number): BinanceTransaction[] {
	if (
		!Number.isFinite(offsetHours) ||
		offsetHours < -12 ||
		offsetHours > 14 ||
		!Number.isInteger(offsetHours * 60)
	)
		throw new Error('Enter the export timezone offset, such as 5 or 5.5.');
	const result = Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ''), {
		header: true,
		skipEmptyLines: 'greedy',
		transformHeader: (h) => h.trim()
	});
	if (result.errors.length) throw new Error('Invalid CSV: ' + result.errors[0].message);
	if (
		!['Time', 'Type', 'Amount', 'Asset', 'Symbol', 'Transaction ID'].every((h) =>
			result.meta.fields?.includes(h)
		)
	)
		throw new Error('Not a Binance Transaction History CSV.');
	if (!result.data.length) throw new Error('The CSV is empty.');
	return result.data.map((row, index) => {
		const type = (row.Type ?? '').trim() as BinanceTransaction['type'];
		const asset = (row.Asset ?? '').trim();
		const time = (row.Time ?? '').trim();
		const amount = Number(row.Amount);
		const transaction_id = (row['Transaction ID'] ?? '').trim();
		const orderId = (row['Order ID'] ?? '').trim();
		const symbol = (row.Symbol ?? '').trim();
		const local = Date.parse(time.replace(' ', 'T') + 'Z');
		if (!types.includes(type))
			throw new Error(`Row ${index + 2}: unsupported transaction type ${type}.`);
		if (orderId && (!/^\d+$/.test(orderId) || !symbol))
			throw new Error(`Row ${index + 2}: invalid order ID or symbol.`);
		if (!['USDT', 'USDC'].includes(asset))
			throw new Error(
				`Row ${index + 2}: ${asset} needs currency conversion; only USDT/USDC are supported.`
			);
		if (
			!(row.Amount ?? '').trim() ||
			!Number.isFinite(amount) ||
			!/^\d+$/.test(transaction_id) ||
			!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time) ||
			!Number.isFinite(local) ||
			new Date(local).toISOString().slice(0, 19).replace('T', ' ') !== time
		)
			throw new Error(`Row ${index + 2}: invalid amount, ID or timestamp.`);
		return {
			transaction_id,
			type,
			asset,
			symbol,
			amount,
			time,
			time_utc: new Date(local - offsetHours * 3600000).toISOString(),
			...(orderId ? { order_id: `${symbol}::${orderId}` } : {})
		};
	});
}
