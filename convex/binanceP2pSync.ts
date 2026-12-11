'use node';

import { createHmac } from 'node:crypto';
import { v, type Infer } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction } from './_generated/server';
import { DAY, isJournalCurrency, p2pJobArgs } from './lib/binanceRecords';
import type { ledgerImportEntry } from './ledger';

type LedgerEntry = Infer<typeof ledgerImportEntry>;
const LIMIT = 100;
class P2pError extends Error {}

function decimal(value: unknown, allowZero = false) {
	if (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value))
		throw new P2pError('Invalid Binance P2P amount.');
	const number = Number(value);
	if (!Number.isFinite(number) || (!allowZero && number <= 0))
		throw new P2pError('Invalid Binance P2P amount.');
	return number;
}

export function toLedgerEntry(row: Record<string, unknown>): LedgerEntry | undefined {
	if (
		row.orderStatus !== 'COMPLETED' ||
		row.fiat !== 'LKR' ||
		typeof row.asset !== 'string' ||
		!isJournalCurrency(row.asset)
	)
		return;
	const { orderNumber, createTime, tradeType, counterPartNickName } = row;
	if (
		typeof orderNumber !== 'string' ||
		!/^\d+$/.test(orderNumber) ||
		typeof createTime !== 'number' ||
		!Number.isSafeInteger(createTime) ||
		createTime <= 0 ||
		createTime > 8.64e15 ||
		(tradeType !== 'BUY' && tradeType !== 'SELL')
	)
		throw new P2pError('Invalid Binance P2P order.');
	const quantity = decimal(row.amount);
	const fiat = decimal(row.totalPrice);
	const fee = decimal(
		row.commission ?? (row.advertisementRole === 'TAKER' ? row.takerCommission : undefined),
		true
	);
	if (fee >= quantity) throw new P2pError('Invalid Binance P2P commission.');
	const dateTime = new Date(createTime).toISOString();
	return {
		order_number: orderNumber,
		date: dateTime.slice(0, 10),
		time: dateTime.slice(11, 19),
		usd_rate: decimal(row.unitPrice),
		...(typeof counterPartNickName === 'string' && counterPartNickName
			? { counterparty: counterPartNickName }
			: {}),
		source: 'c2c_import',
		...(tradeType === 'BUY'
			? { type: 'deposit', fiat_sent: fiat, usd_received: quantity - fee }
			: { type: 'withdrawal', fiat_amount: fiat, usd_quantity: quantity + fee, fee })
	};
}

export async function* fetchP2pPages(key: string, secret: string, start: number, end: number) {
	for (let from = start; from < end;) {
		const to = Math.min(from + 29 * DAY, end);
		for (const tradeType of ['BUY', 'SELL']) {
			const seen = new Set<string>();
			for (let page = 1; ; page++) {
				const params = new URLSearchParams({
					tradeType,
					startTimestamp: String(from),
					endTimestamp: String(to - 1),
					page: String(page),
					rows: String(LIMIT),
					timestamp: String(Date.now())
				});
				params.set(
					'signature',
					createHmac('sha256', secret).update(params.toString()).digest('hex')
				);
				const response = await fetch(
					'https://api.binance.com/sapi/v1/c2c/orderMatch/listUserOrderHistory?' + params,
					{
						headers: { 'X-MBX-APIKEY': key },
						redirect: 'error',
						signal: AbortSignal.timeout(12_000)
					}
				);
				if (!response.ok)
					throw new P2pError('Binance returned HTTP ' + response.status + ' for P2P history.');
				const body = await response.json();
				if (
					body?.code !== '000000' ||
					body.success !== true ||
					!Array.isArray(body.data) ||
					body.data.length > LIMIT
				) {
					throw new P2pError('Binance returned an unexpected P2P history response.');
				}
				const entries: LedgerEntry[] = [];
				for (const row of body.data) {
					if (
						!row ||
						typeof row !== 'object' ||
						row.tradeType !== tradeType ||
						typeof row.orderNumber !== 'string' ||
						seen.has(row.orderNumber) ||
						typeof row.createTime !== 'number' ||
						row.createTime < from ||
						row.createTime >= to
					) {
						throw new P2pError('Binance returned inconsistent P2P history pagination.');
					}
					seen.add(row.orderNumber);
					const entry = toLedgerEntry(row);
					if (entry) entries.push(entry);
				}
				if (entries.length) yield entries;
				if (body.data.length < LIMIT) break;
			}
		}
		from = to;
	}
}

export const run = internalAction({
	args: { ...p2pJobArgs, lastSuccessAt: v.optional(v.number()) },
	handler: async (ctx, { lastSuccessAt, ...job }): Promise<void> => {
		const end = Date.now();
		try {
			const key = process.env.BINANCE_API_KEY;
			const secret = process.env.BINANCE_API_SECRET;
			if (!key || !secret) throw new P2pError('Binance credentials are missing.');
			const earliest = end - 89 * DAY;
			const start = lastSuccessAt ? Math.max(earliest, lastSuccessAt - 7 * DAY) : earliest;
			for await (const entries of fetchP2pPages(key, secret, start, end)) {
				const saved: boolean = await ctx.runMutation(internal.binanceP2pState.saveBatch, {
					...job,
					entries
				});
				if (!saved) return;
			}
			await ctx.runMutation(internal.binanceP2pState.finish, { ...job, end });
		} catch (error) {
			const message =
				error instanceof P2pError ? error.message : 'Could not read or save Binance P2P history.';
			await ctx.runMutation(internal.binanceP2pState.finish, { ...job, end, error: message });
		}
	}
});
