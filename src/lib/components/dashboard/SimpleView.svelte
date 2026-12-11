<script lang="ts">
	import {
		usd,
		signed,
		pnlClass,
		shortDate,
		monthName,
		ymOf,
		summarize,
		type DayStat
	} from './format';

	let {
		equity,
		netPnl,
		stats,
		latest,
		onDetailed
	}: {
		equity: number;
		netPnl: number;
		stats: Record<string, DayStat>;
		latest: { id: string; coin: string; position: string; pnl: number; date: string }[];
		onDetailed: () => void;
	} = $props();

	const today = new Date();
	const ym = ymOf(today);
	const todayNum = today.getDate();
	const n = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
	const mShort = monthName(ym, { month: 'short' });
	const mLong = monthName(ym, { month: 'long' });

	const days = $derived(
		Array.from({ length: n }, (_, i) => stats[`${ym}-${String(i + 1).padStart(2, '0')}`] ?? null)
	);
	const month = $derived(summarize(days));
	const maxAbs = $derived(Math.max(1e-9, ...days.map((d) => Math.abs(d?.netPnl ?? 0))));
	const greens = $derived(days.filter((d) => d && d.netPnl >= 0).length);
	const reds = $derived(days.filter((d) => d && d.netPnl < 0).length);
	const pnls = $derived(days.filter(Boolean).map((d) => d!.netPnl));

	const W = 1000,
		BASE = 110,
		TOP = 100;
	const bw = W / n;
	const ticks = [1, 8, 15, 22, 29].filter((d) => d <= n);
	const strip = (pnl: number) =>
		`color-mix(in srgb, var(${pnl >= 0 ? '--win' : '--loss'}) ${Math.round((0.25 + (0.6 * Math.abs(pnl)) / maxAbs) * 100)}%, transparent)`;
</script>

<div class="minimal">
	<div>
		<div class="lbl">Account equity</div>
		<div class="eq num">{usd(equity)}</div>
		<p class="say">
			You're <b class={pnlClass(netPnl)}>{signed(netPnl)}</b> all time. {mLong} is
			<b class={pnlClass(month.netPnl)}>{signed(month.netPnl)}</b> so far, with {month.wins} of {month.completed}
			trades won.
		</p>
	</div>

	<div class="days" role="img" aria-label="{mLong} by day: {greens} green days, {reds} red days">
		{#each days as d, i (i)}
			<i
				class:today={i + 1 === todayNum}
				style:background={d ? strip(d.netPnl) : null}
				title="{i + 1} {mShort}{d ? ' ' + signed(d.netPnl) : ', no trades'}"
			></i>
		{/each}
	</div>
	<div class="axis"><span>1 {mShort}</span><span>{n} {mShort}</span></div>

	<ul aria-label="Latest trades">
		{#each latest.slice(0, 3) as t (t.id)}
			<li>
				<span class="c">{t.coin.replace(/USDT$/, '')}</span>
				<span class="sd">{t.position}</span>
				<span class="p num {pnlClass(t.pnl)}">{signed(t.pnl ?? 0)}</span>
				<span class="dt">{shortDate(t.date)}</span>
			</li>
		{/each}
	</ul>

	<div class="chart">
		<div class="ttl">
			<span>{mLong}, day by day</span><span
				><span class={pnlClass(month.netPnl)}>{signed(month.netPnl)}</span> this month</span
			>
		</div>
		<svg
			viewBox="0 0 {W} 220"
			preserveAspectRatio="none"
			role="img"
			aria-label={pnls.length
				? `${mLong} daily PnL: best ${signed(Math.max(...pnls))}, worst ${signed(Math.min(...pnls))}`
				: `${mLong}: no trades yet`}
		>
			<line x1="0" x2={W} y1={BASE} y2={BASE} stroke="var(--border)" />
			{#each days as d, i (i)}
				{@const x = i * bw + bw * 0.18}
				{#if !d}
					<rect {x} width={bw * 0.64} y={BASE - 1} height="2" rx="1" fill="var(--border)" />
				{:else}
					{@const h = Math.max(3, (Math.abs(d.netPnl) / maxAbs) * TOP)}
					<rect
						{x}
						width={bw * 0.64}
						rx="3"
						y={d.netPnl >= 0 ? BASE - h : BASE}
						height={h}
						fill={d.netPnl >= 0 ? 'var(--win)' : 'var(--loss)'}
						stroke={i + 1 === todayNum ? 'var(--accent)' : null}
						stroke-width={i + 1 === todayNum ? 2 : null}
					>
						<title>{i + 1} {mShort} {signed(d.netPnl)}</title>
					</rect>
				{/if}
			{/each}
		</svg>
		<div class="ticks" aria-hidden="true">
			{#each ticks as d (d)}<span style:left="{((d - 0.5) / n) * 100}%">{d} {mShort}</span>{/each}
		</div>
	</div>

	<button type="button" class="open" onclick={onDetailed}>See the full breakdown</button>
</div>

<style>
	.minimal {
		padding: 56px 0 40px;
		text-align: center;
	}
	.lbl {
		color: var(--text-muted);
		font-size: 13px;
	}
	.eq {
		font:
			600 64px/1 'Geist Mono',
			monospace;
		letter-spacing: -0.04em;
		margin-top: 10px;
	}
	.say {
		color: var(--text-muted);
		font-size: 16px;
		line-height: 1.6;
		margin: 18px auto 0;
		max-width: 44ch;
	}
	.say b {
		font-weight: 500;
	}
	.days {
		display: flex;
		gap: 4px;
		margin: 48px 0 10px;
	}
	.days i {
		flex: 1;
		height: 36px;
		border-radius: 4px;
		background: var(--cell);
	}
	.days i.today {
		box-shadow: 0 0 0 2px var(--accent);
	}
	.axis {
		display: flex;
		justify-content: space-between;
		font-size: 12px;
		color: var(--text-muted);
	}
	ul {
		list-style: none;
		padding: 0;
		margin: 48px 0 0;
		text-align: left;
	}
	li {
		display: flex;
		align-items: baseline;
		gap: 12px;
		padding: 14px 0;
		border-top: 1px solid var(--border);
		font-size: 15px;
	}
	.c {
		font-weight: 600;
		width: 52px;
	}
	.sd {
		color: var(--text-muted);
	}
	.p {
		margin-left: auto;
		font-family: 'Geist Mono', monospace;
	}
	.dt {
		color: var(--text-muted);
		font-size: 13px;
		width: 52px;
		text-align: right;
	}
	.open {
		display: inline-block;
		margin-top: 40px;
		color: var(--text-muted);
		font-size: 14px;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.open:hover {
		color: var(--text-primary);
		text-decoration: underline;
		text-underline-offset: 4px;
	}
	.chart {
		display: none;
	}
	@media (min-width: 901px) {
		.minimal {
			display: grid;
			grid-template-columns: 1fr minmax(360px, 440px);
			gap: 24px 64px;
			text-align: left;
			padding: 48px 0 0;
			align-items: start;
		}
		.eq {
			font-size: 88px;
		}
		.say {
			margin: 20px 0 0;
			font-size: 18px;
		}
		ul {
			margin: 0;
			grid-row: 1 / span 1;
			grid-column: 2;
			align-self: end;
		}
		ul::before {
			content: 'Latest trades';
			display: block;
			color: var(--text-muted);
			font-size: 13px;
			padding-bottom: 10px;
		}
		.days,
		.axis {
			display: none;
		}
		.chart {
			display: block;
			grid-column: 1 / -1;
			margin-top: 48px;
		}
		.ttl {
			display: flex;
			justify-content: space-between;
			color: var(--text-muted);
			font-size: 13px;
			margin-bottom: 12px;
		}
		.chart svg {
			width: 100%;
			height: 220px;
			display: block;
		}
		.ticks {
			position: relative;
			height: 18px;
			font-size: 12px;
			color: var(--text-muted);
		}
		.ticks span {
			position: absolute;
			transform: translateX(-50%);
		}
		.open {
			grid-column: 1 / -1;
			justify-self: center;
			margin-top: 24px;
		}
	}
	@media (max-width: 900px) {
		.minimal {
			padding-top: 32px;
		}
		.eq {
			font-size: 44px;
		}
		.days {
			gap: 2px;
		}
		.days i {
			height: 28px;
			border-radius: 3px;
		}
	}
</style>
