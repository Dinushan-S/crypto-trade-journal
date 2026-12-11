<script lang="ts">
	import { signed, pnlClass, monthName } from './format';

	let {
		monthly,
		coins,
		wins,
		losses,
		be
	}: {
		monthly: { month: string; monthly: number }[];
		coins: [string, number][];
		wins: number;
		losses: number;
		be: number;
	} = $props();

	const months = $derived(monthly.slice(-12));
	const mMax = $derived(Math.max(1e-9, ...months.map((m) => Math.abs(m.monthly))));
	const bw = $derived(600 / Math.max(months.length, 1));
	const ZERO = 115;

	const cMax = $derived(Math.max(1e-9, ...coins.map((c) => Math.abs(c[1]))));

	const total = $derived(wins + losses + be);
	const C = 2 * Math.PI * 46;
	const ring = $derived.by(() => {
		let off = 0;
		return [
			['Wins', wins, 'var(--win)'],
			['Losses', losses, 'var(--loss)'],
			['Breakeven', be, 'var(--neutral)']
		].map(([label, n, color]) => {
			const len = total ? ((n as number) / total) * C : 0;
			const seg = { label: label as string, n: n as number, color: color as string, len, off };
			off += len;
			return seg;
		});
	});
</script>

<div class="charts">
	<div>
		<h2>Monthly PnL</h2>
		{#if months.length}
			<svg viewBox="0 0 600 180" width="100%" height="180" role="img" aria-label="Monthly PnL">
				<line x1="0" x2="600" y1={ZERO} y2={ZERO} stroke="var(--border)" />
				{#each months as m, i (m.month)}
					{@const h = (Math.abs(m.monthly) / mMax) * 100}
					<rect
						x={i * bw + bw * 0.16}
						width={bw * 0.68}
						rx="3"
						y={m.monthly >= 0 ? ZERO - h : ZERO}
						height={h}
						fill={m.monthly >= 0 ? 'var(--win)' : 'var(--loss)'}
					>
						<title
							>{monthName(m.month, { month: 'short', year: 'numeric' })}: {signed(m.monthly)}</title
						>
					</rect>
					<text
						x={i * bw + bw / 2}
						y="176"
						fill="var(--text-muted)"
						font-size="11"
						text-anchor="middle"
						font-family="Geist, sans-serif">{monthName(m.month, { month: 'short' })}</text
					>
				{/each}
			</svg>
		{:else}
			<p class="empty">No data yet</p>
		{/if}
	</div>

	<div>
		<h2>PnL by coin</h2>
		{#if coins.length}
			<div class="coins">
				{#each coins as [coin, v] (coin)}
					<div>
						<span>{coin.replace(/USD[TC]$/, '')}</span>
						<i
							style:width="{Math.max(4, (Math.abs(v) / cMax) * 100)}%"
							style:background={v >= 0 ? 'var(--win)' : 'var(--loss)'}
						></i>
						<span class="r num {pnlClass(v)}">{signed(v, 0)}</span>
					</div>
				{/each}
			</div>
		{:else}
			<p class="empty">No data yet</p>
		{/if}
	</div>

	<div>
		<h2>Win / loss / BE</h2>
		{#if total}
			<div class="wlb">
				<svg
					viewBox="0 0 120 120"
					role="img"
					aria-label="{wins} wins, {losses} losses, {be} breakeven"
				>
					{#each ring as s (s.label)}
						{#if s.len > 0}
							<circle
								cx="60"
								cy="60"
								r="46"
								fill="none"
								stroke={s.color}
								stroke-width="12"
								stroke-dasharray="{Math.max(s.len - 2, 0.5)} {C}"
								stroke-dashoffset={-s.off}
								transform="rotate(-90 60 60)"
							/>
						{/if}
					{/each}
					<text
						x="60"
						y="66"
						text-anchor="middle"
						fill="var(--text-primary)"
						font-family="Geist Mono"
						font-size="18"
						font-weight="600">{total}</text
					>
				</svg>
				<ul>
					{#each ring as s (s.label)}
						<li><i style:background={s.color}></i>{s.label}<b>{s.n}</b></li>
					{/each}
				</ul>
			</div>
		{:else}
			<p class="empty">No data yet</p>
		{/if}
	</div>
</div>

<style>
	.charts {
		display: grid;
		grid-template-columns: 1.6fr 1fr 1fr;
		gap: 36px;
		margin-top: 36px;
		padding-top: 28px;
		border-top: 1px solid var(--border);
	}
	/* One grid for all rows so the label column fits the longest coin name. */
	.coins {
		display: grid;
		grid-template-columns: max-content 1fr 64px;
		gap: 10px;
		align-items: center;
		padding: 5px 0;
		font-size: 13px;
	}
	.coins div {
		display: contents;
	}
	.coins i {
		display: block;
		height: 6px;
		border-radius: 3px;
	}
	.coins .r {
		text-align: right;
		font-family: 'Geist Mono', monospace;
	}
	.wlb {
		display: flex;
		align-items: center;
		gap: 18px;
	}
	.wlb svg {
		width: 112px;
		height: 112px;
		flex: none;
	}
	.wlb ul {
		list-style: none;
		padding: 0;
		display: grid;
		gap: 8px;
		font-size: 13px;
		flex: 1;
	}
	.wlb li {
		display: flex;
		gap: 8px;
		align-items: center;
		color: var(--text-muted);
	}
	.wlb li i {
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.wlb li b {
		margin-left: auto;
		color: var(--text-primary);
		font:
			500 13px 'Geist Mono',
			monospace;
	}
	.empty {
		color: var(--text-muted);
		font-size: 13px;
		padding: 24px 0;
	}
	@media (max-width: 900px) {
		.charts {
			grid-template-columns: 1fr;
		}
	}
</style>
