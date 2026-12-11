export const MISTAKE_CATEGORIES = [
	'FOMO',
	'Over-leveraging',
	'Moved Stop Loss',
	'Early Exit',
	'Revenge Trade',
	'Execution Error',
	'No Plan',
	'Chasing Price',
	'Ignored Bias',
	'Other'
];

export const SEVERITIES = [
	{ value: 'low', label: 'Low', color: 'var(--accent)' },
	{ value: 'medium', label: 'Medium', color: 'var(--warn)' },
	{ value: 'high', label: 'High', color: 'var(--severe)' },
	{ value: 'critical', label: 'Critical', color: 'var(--loss)' }
];

export const severityColor = (value: string) =>
	SEVERITIES.find((s) => s.value === value)?.color ?? 'var(--text-muted)';
