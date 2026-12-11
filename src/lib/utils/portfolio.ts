export const usd = (value: number | null | undefined) =>
	value == null
		? '—'
		: '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const qty = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 8 });

export const price = (value: number | null | undefined) =>
	value == null ? '—' : '$' + value.toLocaleString('en-US', { maximumSignificantDigits: 8 });

export const utc = (millis: number | null | undefined) =>
	millis ? new Date(millis).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—';

export const pnlColor = (value: number | null | undefined) =>
	!value ? 'var(--text-muted)' : value > 0 ? 'var(--win)' : 'var(--loss)';
