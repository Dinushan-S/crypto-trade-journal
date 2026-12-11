<script lang="ts">
	import { resolve } from '$app/paths';
	import { type ViewTz } from '$lib/utils/sessions';
	import EquityCurve from '$lib/components/dashboard/EquityCurve.svelte';
	import PnlCalendar from '$lib/components/dashboard/PnlCalendar.svelte';
	import ChartsRow from '$lib/components/dashboard/ChartsRow.svelte';
	import DepositsWithdrawals from '$lib/components/dashboard/DepositsWithdrawals.svelte';
	import SimpleView from '$lib/components/dashboard/SimpleView.svelte';
	import {
		usd,
		signed,
		pnlClass,
		price,
		lkr,
		shortDate,
		ymOf,
		type DayStat
	} from '$lib/components/dashboard/format';

	let { data } = $props();
	const stats = $derived(data.stats);
	const chartData = $derived(data.chartData);
	const equity = $derived(stats.totalDeposited - stats.totalWithdrawn + stats.netPnl);

	// ---- view switch (cookie so the server renders the right view first) ----
	// svelte-ignore state_referenced_locally
	let view = $state<'simple' | 'detailed'>(data.dashView);
	function setView(v: 'simple' | 'detailed') {
		view = v;
		document.cookie = `dashView=${v}; path=/; max-age=31536000; samesite=lax`;
		if (v === 'detailed') scrollTo({ top: 0 });
	}

	const RANGES = ['1M', '3M', 'YTD', 'All'] as const;
	let range = $state<(typeof RANGES)[number]>('3M');

	// ---- calendar: stored dates/times are Colombo (UTC+05:30); the UTC view re-buckets them ----
	// svelte-ignore state_referenced_locally
	let dayTz = $state<ViewTz>(data.calendarTz === 'utc' ? 'utc' : 'colombo');
	let calMonth = $state(ymOf(new Date()));
	let selectedDay = $state<string | null>(null);

	function utcDateFromColombo(dateStr: string, timeStr: string | null): string {
		if (!timeStr) return dateStr;
		const d = new Date(`${dateStr}T${timeStr}+05:30`);
		return Number.isNaN(d.getTime()) ? dateStr : d.toISOString().slice(0, 10);
	}
	function utcClockFromColombo(timeStr: string | null): string | null {
		if (!timeStr) return null;
		const p = timeStr.split(':').map(Number);
		if (p.length < 2 || Number.isNaN(p[0]) || Number.isNaN(p[1])) return timeStr;
		const m = (p[0] * 60 + p[1] - 330 + 1440) % 1440;
		const hh = String(Math.floor(m / 60)).padStart(2, '0');
		const mm = String(m % 60).padStart(2, '0');
		const ss = p[2] != null && !Number.isNaN(p[2]) ? `:${String(p[2]).padStart(2, '0')}` : '';
		return `${hh}:${mm}${ss}`;
	}
	const dailyStatsView = $derived.by((): Record<string, DayStat> => {
		const dailyStats = chartData.dailyStats as Record<string, DayStat>;
		if (dayTz !== 'utc') return dailyStats;
		const out: Record<string, DayStat> = {};
		for (const [day, stat] of Object.entries(dailyStats)) {
			for (const tr of stat.trades ?? []) {
				const uDay = utcDateFromColombo(tr.date_closed ?? tr.date_opened ?? day, tr.time);
				if (!out[uDay]) out[uDay] = { netPnl: 0, tradeCount: 0, trades: [] };
				out[uDay].netPnl += tr.pnl ?? 0;
				if (!out[uDay].trades.some((t) => t.id === tr.id)) out[uDay].tradeCount += 1;
				out[uDay].trades.push({ ...tr, time: utcClockFromColombo(tr.time) });
			}
		}
		return out;
	});
	const selectedStat = $derived(selectedDay ? (dailyStatsView[selectedDay] ?? null) : null);
	const selectedLabel = $derived.by(() => {
		if (!selectedDay) return '';
		const [y, m, d] = selectedDay.split('-').map(Number);
		return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
			weekday: 'long',
			day: 'numeric',
			month: 'long'
		});
	});

	const strip = $derived([
		{ k: 'Total trades', v: String(stats.totalTrades) },
		{ k: 'Win rate', v: `${stats.winRate.toFixed(1)}%` },
		{ k: 'Net PnL', v: signed(stats.netPnl), c: pnlClass(stats.netPnl) },
		{ k: 'Avg PnL / trade', v: signed(stats.avgPnl), c: pnlClass(stats.avgPnl) },
		{ k: 'Deposited', v: usd(stats.totalDeposited) },
		{ k: 'Withdrawn', v: usd(stats.totalWithdrawn) },
		{ k: 'Net contribution', v: lkr(stats.netContributionLkr) }
	]);

	type LedgerRow = (typeof data.recentLedger)[number];
	const ledgerAmount = (e: LedgerRow) =>
		e.type === 'deposit' ? (e.usd_received ?? 0) : (e.usd_quantity ?? 0);
	const ledgerLkr = (e: LedgerRow) => (e.type === 'deposit' ? e.fiat_sent : e.fiat_amount);
</script>

<svelte:head><title>Dashboard — Qulem-Trade</title></svelte:head>

<div class="dash">
	<header>
		<h1>Dashboard</h1>
		{#if stats.totalTrades > 0}
			<div class="tools">
				{#if view === 'detailed'}
					<div class="seg" role="group" aria-label="Equity range">
						{#each RANGES as r (r)}
							<button
								type="button"
								class:cur={range === r}
								aria-pressed={range === r}
								onclick={() => (range = r)}>{r}</button
							>
						{/each}
					</div>
				{/if}
				<div class="seg view" role="group" aria-label="Dashboard view">
					<button
						type="button"
						class:cur={view === 'simple'}
						aria-pressed={view === 'simple'}
						onclick={() => setView('simple')}>Simple</button
					>
					<button
						type="button"
						class:cur={view === 'detailed'}
						aria-pressed={view === 'detailed'}
						onclick={() => setView('detailed')}>Detailed</button
					>
				</div>
			</div>
		{/if}
	</header>

	{#if stats.totalTrades === 0}
		<div class="empty-state">
			<h2>No trades yet</h2>
			<p>Start by importing your Binance history or adding a trade manually.</p>
			<div class="actions">
				<a class="btn-primary" href={resolve('/trades/import')}>Import CSV</a>
				<a class="btn-ghost" href="{resolve('/trades')}?add">Add Trade</a>
			</div>
		</div>
	{:else if view === 'simple'}
		<SimpleView
			{equity}
			netPnl={stats.netPnl}
			stats={dailyStatsView}
			latest={data.recentTrades}
			onDetailed={() => setView('detailed')}
		/>
	{:else}
		<section class="equity">
			<div class="big num">{usd(equity)}</div>
			<p class="sub">Account equity · deposits − withdrawals + net PnL</p>
			<EquityCurve series={data.equitySeries} {range} />
		</section>

		<dl class="strip">
			{#each strip as s (s.k)}
				<div>
					<dt>{s.k}</dt>
					<dd class="num"><span class={s.c}>{s.v}</span></dd>
				</div>
			{/each}
		</dl>

		<div class="cols">
			<div>
				<PnlCalendar
					stats={dailyStatsView}
					bind:month={calMonth}
					bind:selected={selectedDay}
					bind:tz={dayTz}
				/>
			</div>
			<div>
				<h2>Recent trades <a class="link" href={resolve('/trades')}>View all</a></h2>
				<table>
					<thead
						><tr
							><th>Coin</th><th>Side</th><th class="r">Entry</th><th class="r">PnL</th><th class="r"
								>Date</th
							></tr
						></thead
					>
					<tbody>
						{#each data.recentTrades as t (t.id)}
							<tr>
								<td><a href={resolve(`/trades/${t.id}`)}>{t.coin.replace(/USDT$/, '')}</a></td>
								<td class="side">{t.position}</td>
								<td class="r mono num">{price(t.entry_price)}</td>
								<td class="r mono num {pnlClass(t.pnl)}">{t.pnl == null ? '—' : signed(t.pnl)}</td>
								<td class="r muted">{shortDate(t.date)}</td>
							</tr>
						{/each}
					</tbody>
				</table>

				<h2 class="gap">Recent ledger <a class="link" href={resolve('/ledger')}>View all</a></h2>
				{#if data.recentLedger.length === 0}
					<p class="muted small">No entries yet</p>
				{:else}
					<table>
						<thead
							><tr
								><th>Type</th><th class="r">Amount</th><th class="r">LKR</th><th class="r">Date</th
								></tr
							></thead
						>
						<tbody>
							{#each data.recentLedger as e (e.id)}
								<tr>
									<td class={e.type === 'deposit' ? 'win' : 'loss'}
										>{e.type === 'deposit' ? 'Deposit' : 'Withdrawal'}</td
									>
									<td class="r mono num">{usd(ledgerAmount(e))}</td>
									<td class="r muted">{ledgerLkr(e) ? lkr(ledgerLkr(e) ?? 0) : '—'}</td>
									<td class="r muted">{shortDate(e.date)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</div>
		</div>

		{#if selectedDay && selectedStat}
			<section class="day">
				<h2>
					{selectedLabel}
					<span>
						{selectedStat.tradeCount} trade{selectedStat.tradeCount === 1 ? '' : 's'} ·
						<b class={pnlClass(selectedStat.netPnl)}>{signed(selectedStat.netPnl)}</b>
						<button
							type="button"
							class="ib"
							aria-label="Close day"
							onclick={() => (selectedDay = null)}
						>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
								><path d="M6 6l12 12M18 6L6 18" /></svg
							>
						</button>
					</span>
				</h2>
				<div class="scroll-x">
					<table>
						<thead
							><tr
								><th>Time ({dayTz === 'utc' ? 'UTC' : 'LKR'})</th><th>Coin</th><th>Side</th><th
									class="r">Entry</th
								><th class="r">Exit</th><th class="r">PnL</th></tr
							></thead
						>
						<tbody>
							{#each selectedStat.trades as t, i (`${t.id}-${i}`)}
								<tr>
									<td class="mono muted">{t.time?.slice(0, 5) ?? '—'}</td>
									<td>{t.coin.replace(/USDT$/, '')}</td>
									<td class="side">{t.position || '—'}</td>
									<td class="r mono num">{price(t.entry_price)}</td>
									<td class="r mono num">{price(t.exit_price)}</td>
									<td class="r mono num {pnlClass(t.pnl)}">{signed(t.pnl)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}

		<ChartsRow
			monthly={chartData.monthlyPnl}
			coins={chartData.coinPnl}
			wins={chartData.winCount}
			losses={chartData.lossCount}
			be={chartData.beCount}
		/>

		<DepositsWithdrawals months={data.monthlyLedger} />
	{/if}
</div>

<style>
	.dash {
		padding: 28px 40px 96px;
		width: 100%;
		max-width: 1680px;
		margin-inline: auto;
	}
	header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 24px;
		flex-wrap: wrap;
	}
	h1 {
		font-size: 15px;
		font-weight: 500;
		color: var(--text-muted);
	}
	.tools {
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.view button {
		padding: 5px 12px;
	}

	.equity {
		padding: 4px 0 20px;
		border-bottom: 1px solid var(--border);
	}
	.big {
		font:
			600 44px/1 'Geist Mono',
			monospace;
		letter-spacing: -0.03em;
	}
	.sub {
		color: var(--text-muted);
		font-size: 14px;
		margin-top: 8px;
	}

	.strip {
		grid-template-columns: repeat(7, 1fr);
		border-bottom: 1px solid var(--border);
	}

	.cols {
		display: grid;
		grid-template-columns: 1.35fr 1fr;
		gap: 36px;
		margin-top: 28px;
	}
	.gap {
		margin-top: 28px;
	}
	.side {
		color: var(--text-muted);
	}
	.small {
		font-size: 13px;
	}
	td a {
		color: inherit;
		text-decoration: none;
	}
	td a:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.day {
		margin-top: 28px;
		border-top: 1px solid var(--border);
		padding-top: 20px;
	}
	.day h2 b {
		font-weight: 500;
	}
	.day h2 .ib {
		display: inline-grid;
		vertical-align: middle;
	}

	.empty-state {
		border-top: 1px solid var(--border);
		padding: 48px 0;
		text-align: center;
	}
	.empty-state p {
		color: var(--text-muted);
		font-size: 14px;
		margin: 8px 0 20px;
	}
	.empty-state .actions {
		display: flex;
		gap: 12px;
		justify-content: center;
	}
	.empty-state a {
		text-decoration: none;
	}

	/* Shared by the dashboard components */
	.dash :global(h2) {
		font-size: 14px;
		font-weight: 600;
		margin-bottom: 12px;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
	}
	.dash :global(h2 > span) {
		color: var(--text-muted);
		font-weight: 400;
	}
	.dash :global(.win) {
		color: var(--win);
	}
	.dash :global(.loss) {
		color: var(--loss);
	}
	.dash :global(.muted) {
		color: var(--text-muted);
	}
	.dash :global(.mono) {
		font-family: 'Geist Mono', monospace;
	}
	.dash :global(.link) {
		color: var(--text-muted);
		font-weight: 400;
		font-size: 14px;
		text-decoration: none;
	}
	.dash :global(.link:hover) {
		color: var(--text-primary);
	}
	.dash :global(table) {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}
	.dash :global(th) {
		text-align: left;
		font-weight: 500;
		color: var(--text-muted);
		font-size: 12px;
		padding: 0 0 8px;
	}
	.dash :global(td) {
		padding: 9px 0;
		border-top: 1px solid var(--border);
	}
	.dash :global(td.r),
	.dash :global(th.r) {
		text-align: right;
	}
	.dash :global(.seg) {
		display: flex;
		gap: 2px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 2px;
	}
	.dash :global(.seg button) {
		border: 0;
		background: none;
		color: var(--text-muted);
		font:
			500 12px Geist,
			sans-serif;
		padding: 5px 10px;
		border-radius: 6px;
		cursor: pointer;
	}
	.dash :global(.seg button.cur) {
		background: var(--border);
		color: var(--text-primary);
	}
	.dash :global(.ib) {
		border: 0;
		background: none;
		color: var(--text-muted);
		width: 28px;
		height: 28px;
		border-radius: 6px;
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.dash :global(.ib:hover) {
		background: var(--surface);
		color: var(--text-primary);
	}
	.dash :global(.ib:disabled) {
		opacity: 0.35;
		cursor: default;
		background: none;
	}
	.dash :global(.ib svg) {
		width: 14px;
		height: 14px;
	}
	.dash :global(.strip) {
		display: grid;
	}
	.dash :global(.strip > div) {
		padding: 16px 0;
	}
	.dash :global(.strip > div + div) {
		padding-left: 20px;
		border-left: 1px solid var(--border);
	}
	.dash :global(.strip dt) {
		font-size: 12px;
		color: var(--text-muted);
		margin-bottom: 4px;
	}
	.dash :global(.strip dd) {
		font:
			500 18px 'Geist Mono',
			monospace;
	}
	.dash :global(.strip dd small) {
		display: block;
		font:
			400 12px Geist,
			sans-serif;
		color: var(--text-muted);
		margin-top: 3px;
	}

	@media (max-width: 900px) {
		.dash {
			padding: 20px 16px 96px;
		}
		.cols {
			grid-template-columns: 1fr;
		}
		.big {
			font-size: 36px;
		}
		.view button {
			padding: 9px 12px;
		}
		.dash :global(.seg button) {
			padding: 9px 12px;
		}
		.dash :global(.ib) {
			width: 40px;
			height: 40px;
		}
		.dash :global(.strip) {
			grid-template-columns: repeat(2, 1fr);
		}
		.dash :global(.strip > div:nth-child(odd)) {
			padding-left: 0;
			border-left: 0;
		}
		.dash :global(.strip > div:not(:last-child)) {
			border-bottom: 1px solid var(--border);
		}
	}
</style>
