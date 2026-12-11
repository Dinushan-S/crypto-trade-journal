import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { api } from '../../../../../convex/_generated/api';
import { parseTransactionCSV } from '$lib/utils/binance-transaction-parser';

export const POST: RequestHandler = async ({ request, locals: { convex } }) => {
	try {
		const body: unknown = await request.json();
		if (
			!body ||
			typeof body !== 'object' ||
			!('csv' in body) ||
			typeof body.csv !== 'string' ||
			!('offsetHours' in body) ||
			typeof body.offsetHours !== 'number'
		)
			return json({ message: 'CSV and export timezone are required.' }, { status: 400 });
		if (body.csv.length > 2_000_000)
			return json({ message: 'CSV is too large. Export a shorter period.' }, { status: 400 });
		const transactions = parseTransactionCSV(body.csv, body.offsetHours);
		const result = await convex.mutation(api.trades.importTransactions, { transactions });
		return json(result);
	} catch (e) {
		return json(
			{ message: e instanceof Error ? e.message : 'Transaction import failed.' },
			{ status: 400 }
		);
	}
};
