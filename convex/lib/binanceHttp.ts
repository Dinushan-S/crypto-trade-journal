export class BinanceError extends Error {
	constructor(
		message: string,
		readonly status?: number,
		readonly code?: number
	) {
		super(message);
	}
}

export type Row = Record<string, unknown>;

export function invalid(): never {
	throw new BinanceError('Binance returned an unexpected response.');
}

export function num(value: unknown): number {
	if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value)) invalid();
	return Number(value);
}

export function int(value: unknown): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) invalid();
	return value;
}

// Exchange symbols can contain non-Latin characters, so display-only symbols are checked loosely.
export function label(value: unknown): string {
	if (typeof value !== 'string' || !value || value.length > 60) invalid();
	return value;
}

export function rows(value: unknown): Row[] {
	if (!Array.isArray(value) || value.some((row) => !row || typeof row !== 'object')) invalid();
	return value;
}

export function object(value: unknown): Row {
	if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
	return value as Row;
}

async function sign(secret: string, payload: string) {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
	return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
		''
	);
}

/** Signed when `secret` is given. Returns the parsed body and Binance's used request weight for the minute. */
export async function binanceGet(
	key: string,
	secret: string | null,
	url: string,
	params: Record<string, string | number> = {}
) {
	const query = new URLSearchParams(
		Object.entries(params).map(([name, value]) => [name, String(value)])
	);
	if (secret) {
		query.set('timestamp', String(Date.now()));
		query.set('signature', await sign(secret, query.toString()));
	}
	let response: Response;
	try {
		response = await fetch(url + '?' + query, {
			method: 'GET',
			headers: secret ? { 'X-MBX-APIKEY': key } : {},
			redirect: 'error',
			signal: AbortSignal.timeout(15_000)
		});
	} catch {
		throw new BinanceError('Could not reach Binance.');
	}
	const weight = Number(response.headers.get('x-mbx-used-weight-1m') ?? 0);
	if (response.status === 429 || response.status === 418) {
		throw new BinanceError(
			'Binance rate-limited the request. Try again in a few minutes.',
			response.status
		);
	}
	if (response.status === 401 || response.status === 403) {
		throw new BinanceError(
			'Binance denied access. Check the read-only API key permissions and IP restrictions.',
			response.status
		);
	}
	if (!response.ok) {
		// Only the numeric Binance error code is kept, never the message body.
		const code = await response.json().then(
			(body) => (typeof body?.code === 'number' ? body.code : undefined),
			() => undefined
		);
		throw new BinanceError('Binance returned HTTP ' + response.status + '.', response.status, code);
	}
	try {
		return { body: (await response.json()) as unknown, weight };
	} catch {
		return invalid();
	}
}
