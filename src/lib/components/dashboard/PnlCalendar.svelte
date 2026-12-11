<script lang="ts">
	import type { ViewTz } from '$lib/utils/sessions';
	import { signed, pnlClass, monthName, summarize, type DayStat } from './format';

	let {
		stats,
		month = $bindable(),
		selected = $bindable(),
		tz = $bindable()
	}: {
		stats: Record<string, DayStat>;
		month: string;
		selected: string | null;
		tz: ViewTz;
	} = $props();

	const DOWS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

	function shift(by: number) {
		const [y, m] = month.split('-').map(Number);
		const d = new Date(y, m - 1 + by, 1);
		month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
		selected = null;
	}

	const days = $derived.by(() => {
		const [y, m] = month.split('-').map(Number);
		const n = new Date(y, m, 0).getDate();
		return Array.from({ length: n }, (_, i) => {
			const date = `${month}-${String(i + 1).padStart(2, '0')}`;
			return { date, num: i + 1, stat: stats[date] ?? null };
		});
	});
	const lead = $derived.by(() => {
		const [y, m] = month.split('-').map(Number);
		return (new Date(y, m - 1, 1).getDay() + 6) % 7; // Mon-first
	});
	const maxAbs = $derived(Math.max(0, ...days.map((d) => Math.abs(d.stat?.netPnl ?? 0))));
	const sum = $derived(summarize(days.map((d) => d.stat)));
	const monthLabel = $derived(monthName(month, { month: 'long' }));

	const tint = (pnl: number) => {
		const a = (0.14 + (0.3 * Math.abs(pnl)) / (maxAbs || 1)).toFixed(2);
		return `color-mix(in srgb, var(${pnl >= 0 ? '--win' : '--loss'}) ${Math.round(+a * 100)}%, transparent)`;
	};
	const short = (n: number) => (n >= 0 ? '+' : '−') + Math.round(Math.abs(n));

	// Live clock in the chosen zone.
	let now = $state(new Date());
	$effect(() => {
		const id = setInterval(() => (now = new Date()), 30000);
		return () => clearInterval(id);
	});
	const clock = $derived.by(() => {
		const u = now.getUTCHours() * 60 + now.getUTCMinutes();
		const m = tz === 'utc' ? u : (u + 330) % 1440;
		return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')} ${tz === 'utc' ? 'UTC' : 'LKR'}`;
	});
</script>

<div class="calbar">
	<h2 class="mnav">
		<button type="button" class="ib" aria-label="Previous month" onclick={() => shift(-1)}>
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
				><path d="M15 6l-6 6 6 6" /></svg
			>
		</button>
		{monthName(month)}
		<button type="button" class="ib" aria-label="Next month" onclick={() => shift(1)}>
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
				><path d="M9 6l6 6-6 6" /></svg
			>
		</button>
	</h2>
	<div class="tz">
		<span class="num">{clock}</span>
		<div class="seg" role="group" aria-label="Day times">
			<button
				type="button"
				class:cur={tz === 'utc'}
				aria-pressed={tz === 'utc'}
				onclick={() => (tz = 'utc')}>UTC</button
			>
			<button
				type="button"
				class:cur={tz === 'colombo'}
				aria-pressed={tz === 'colombo'}
				onclick={() => (tz = 'colombo')}>LKR</button
			>
		</div>
	</div>
</div>

<dl class="msum">
	<div>
		<dt>Net PnL</dt>
		<dd class="num {pnlClass(sum.netPnl)}">{signed(sum.netPnl)}</dd>
	</div>
	<div>
		<dt>Trades</dt>
		<dd class="num">{sum.trades}</dd>
	</div>
	<div>
		<dt>Win rate</dt>
		<dd class="num">{sum.winRate.toFixed(1)}%</dd>
	</div>
</dl>

<div class="cal">
	{#each DOWS as d (d)}<div class="dow">{d}</div>{/each}
	{#each { length: lead }, i (i)}<div></div>{/each}
	{#each days as d (d.date)}
		{#if d.stat}
			<button
				type="button"
				class="d"
				style:background={tint(d.stat.netPnl)}
				aria-pressed={selected === d.date}
				aria-label="{monthLabel} {d.num}, {signed(d.stat.netPnl)}, {d.stat.tradeCount} trade{d.stat
					.tradeCount === 1
					? ''
					: 's'}"
				onclick={() => (selected = selected === d.date ? null : d.date)}
			>
				{d.num}
				<b
					><span class="full">{signed(d.stat.netPnl)}</span><span class="short"
						>{short(d.stat.netPnl)}</span
					></b
				>
			</button>
		{:else}
			<div class="d" aria-label="{monthLabel} {d.num}, no trades">{d.num}</div>
		{/if}
	{/each}
</div>
<p class="note">Days are grouped by {tz === 'utc' ? 'UTC' : 'Colombo time (LKR, UTC+05:30)'}.</p>

<style>
	.calbar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		margin-bottom: 10px;
		flex-wrap: wrap;
	}
	.mnav {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 14px;
		font-weight: 600;
		margin: 0;
	}
	.tz {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		color: var(--text-muted);
	}
	.msum {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		margin-bottom: 12px;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}
	.msum div {
		padding: 8px 0;
	}
	.msum div + div {
		padding-left: 12px;
		border-left: 1px solid var(--border);
	}
	.msum dt {
		font-size: 11px;
		color: var(--text-muted);
	}
	.msum dd {
		font:
			500 14px 'Geist Mono',
			monospace;
		margin-top: 1px;
	}
	.cal {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 3px;
	}
	.dow {
		font-size: 11px;
		color: var(--text-muted);
		padding-bottom: 4px;
	}
	.d {
		height: 56px;
		border-radius: 6px;
		padding: 6px 7px;
		font-size: 12px;
		color: var(--cell-text);
		background: var(--cell);
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		border: 0;
		text-align: left;
		align-items: stretch;
	}
	.d b {
		font:
			600 12px 'Geist Mono',
			monospace;
		color: var(--text-primary);
		white-space: nowrap;
	}
	.d .short {
		display: none;
	}
	button.d {
		cursor: pointer;
	}
	button.d:hover {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 25%, transparent);
	}
	.d[aria-pressed='true'] {
		box-shadow: inset 0 0 0 2px var(--accent);
	}
	.note {
		font-size: 12px;
		color: var(--text-muted);
		margin-top: 8px;
	}
	@media (max-width: 900px) {
		.d {
			height: 52px;
			padding: 4px 5px;
			font-size: 11px;
		}
		.d .full {
			display: none;
		}
		.d .short {
			display: inline;
		}
	}
</style>
