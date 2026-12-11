<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { formatCurrency } from '$lib/utils';
	import { pnlColor, price, qty, usd, utc } from '$lib/utils/portfolio';
	let { data, form } = $props();
	const spot = $derived(data.spot);
	type SpotHolding = Extract<
		NonNullable<typeof data.spot>,
		{ holdings: unknown }
	>['holdings'][number];

	$effect(() => {
		if (!data.sync?.running) return;
		const timer = setInterval(invalidateAll, 15_000);
		return () => clearInterval(timer);
	});

	const sum = (rows: SpotHolding[], pick: (row: SpotHolding) => number | null) =>
		rows.reduce((total, row) => total + (pick(row) ?? 0), 0);

	function notes(row: SpotHolding) {
		const out: string[] = [];
		if (row.mark === null) out.push('No USD market; value unknown.');
		if (row.unknownBasisQty)
			out.push(
				`${qty(row.unknownBasisQty)} ${row.asset} has no cost basis (deposit, transfer, Convert or a delisted pair).`
			);
		if (row.soldWithoutBasisQty)
			out.push(
				`${qty(row.soldWithoutBasisQty)} ${row.asset} was sold or spent without a cost basis and is left out of realized PnL.`
			);
		if (row.transferredOutQty)
			out.push(
				`${qty(row.transferredOutQty)} ${row.asset} left Spot and Earn without a sale and was removed at average cost.`
			);
		if (row.feeEstimated) out.push('Some third-asset fees use the current price.');
		if (row.quoteUnpriced)
			out.push('Some coin-to-coin fills have no USD price for the quote coin.');
		return out;
	}
</script>

<svelte:head><title>Spot Portfolio — Qulem-Trade</title></svelte:head>

{#if data.sync}
	<div
		class="card"
		style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1rem;padding:0.875rem 1.25rem;"
	>
		<div class="muted-sm">
			{#if data.sync.running}
				Reading the Spot fill history from Binance. This page refreshes while it runs; a full scan
				can take about 20 minutes.
			{:else}
				Spot history last synced {utc(data.sync.lastSuccessAt)}; last full scan of every pair {utc(
					data.sync.lastFullScanAt
				)}.
			{/if}
			{#if data.sync.error}<div style="color:var(--loss);margin-top:0.25rem;">
					{data.sync.error}
				</div>{/if}
			{#if form?.syncError}<div style="color:var(--loss);margin-top:0.25rem;">
					{form.syncError}
				</div>{/if}
		</div>
		<form method="POST" action="?/sync" use:enhance>
			<button
				disabled={data.sync.running}
				style="padding:0.5rem 0.875rem;background:var(--accent);border:none;border-radius:0.5rem;color:var(--on-accent);font-size:0.8125rem;cursor:pointer;opacity:{data
					.sync.running
					? 0.6
					: 1};"
			>
				{data.sync.running ? 'Syncing…' : 'Full sync now'}
			</button>
		</form>
	</div>
{/if}

{#if !spot}
	<div class="card muted-sm">Binance is not connected for this journal account.</div>
{:else if 'error' in spot}
	<div class="card" style="color:var(--loss);font-size:0.875rem;">{spot.error}</div>
{:else}
	{@const cash = spot.cash.reduce((total, row) => total + row.balance, 0)}
	<p class="muted-xs" style="margin-bottom:1rem;">
		Balances taken {utc(spot.takenAt)} and include Spot plus Simple Earn. Cost basis is the weighted average
		cost in USD, with USDT, USDC and FDUSD at $1 and coin-to-coin fills valued at the quote coin's price
		at that minute. Earn rewards count as zero-cost income. Realized PnL comes from sales; unrealized
		PnL covers holdings with a known cost basis.
	</p>
	<div
		style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0.75rem;margin-bottom:1.5rem;"
	>
		<div class="card">
			<span class="field-label">Total value</span><span class="stat-value"
				>{usd(sum(spot.holdings, (row) => row.value) + cash + spot.dustValue)}</span
			>
		</div>
		<div class="card">
			<span class="field-label">Stablecoins</span><span class="stat-value">{usd(cash)}</span>
		</div>
		{#each [['Unrealized PnL', sum(spot.holdings, (row) => row.unrealized)], ['Realized PnL', sum(spot.holdings, (row) => row.realized)], ['Earn rewards (current value)', spot.rewardsUsd]] as [label, value] (label)}
			<div class="card">
				<span class="field-label">{label}</span>
				<span class="stat-value" style="color:{pnlColor(Number(value))};"
					>{formatCurrency(Number(value))}</span
				>
			</div>
		{/each}
	</div>

	{#if spot.cash.length}
		<span class="section-label">Stablecoins</span>
		<div class="card-flush" style="margin-bottom:1.5rem;">
			<table class="table">
				<thead
					><tr class="thead-row"
						>{#each ['Asset', 'Total', 'Spot', 'Earn', 'Earn rewards'] as col (col)}<th class="th"
								>{col}</th
							>{/each}</tr
					></thead
				>
				<tbody>
					{#each spot.cash as row (row.asset)}
						<tr class="row-divider">
							<td class="td" style="font-weight:600;">{row.asset}</td>
							<td class="td-mono">{qty(row.balance)}</td>
							<td class="td-mono">{qty(row.balance - row.earn)}</td>
							<td class="td-mono">{qty(row.earn)}</td>
							<td class="td-mono">{qty(row.reward)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	<span class="section-label">Coins held and traded</span>
	<div class="card-flush" style="margin-bottom:1.5rem;">
		{#if spot.holdings.length === 0}
			<div style="padding:2rem;text-align:center;color:var(--text-muted);font-size:0.875rem;">
				No Spot or Earn coins found yet. Run a full sync to read the history.
			</div>
		{:else}
			<div class="scroll-x">
				<table class="table">
					<thead>
						<tr class="thead-row">
							{#each ['Asset', 'Balance', 'Spot / Earn', 'Price', 'Value', 'Avg cost', 'Cost basis', 'Unrealized', 'Realized', 'Earn rewards', 'Fees', 'Bought / sold'] as col (col)}
								<th class="th">{col}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each spot.holdings as row (row.asset)}
							{@const flags = notes(row)}
							<tr class={flags.length ? '' : 'row-divider'}>
								<td class="td" style="font-weight:600;color:var(--text-primary);"
									>{row.asset}{#if flags.length}<span class="chip-warn">Check</span>{/if}</td
								>
								<td class="td-mono">{qty(row.balance)}</td>
								<td class="td-mono muted-xs">{qty(row.spot)} / {qty(row.earn)}</td>
								<td class="td-mono">{price(row.mark)}</td>
								<td class="td-mono">{usd(row.value)}</td>
								<td class="td-mono">{price(row.averageCost)}</td>
								<td class="td-mono">{usd(row.costBasis)}</td>
								<td class="td-mono" style="color:{pnlColor(row.unrealized)};"
									>{formatCurrency(row.unrealized)}</td
								>
								<td class="td-mono" style="color:{pnlColor(row.realized)};"
									>{formatCurrency(row.realized)}</td
								>
								<td class="td-mono">{row.reward ? qty(row.reward) : '—'}</td>
								<td class="td-mono">{usd(row.fees)}</td>
								<td class="td-mono muted-xs">{qty(row.bought)} / {qty(row.sold)}</td>
							</tr>
							{#if flags.length}
								<tr class="row-divider"
									><td colspan="12" class="td muted-xs" style="color:var(--accent);padding-top:0;"
										>{flags.join(' ')}</td
									></tr
								>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>

	<span class="section-label">Fill history</span>
	{#each spot.holdings.filter((row) => row.fillCount) as row (row.asset)}
		<details class="card-flush" style="margin-bottom:0.5rem;">
			<summary style="padding:0.75rem 1rem;cursor:pointer;font-size:0.875rem;">
				<strong>{row.asset}</strong>
				<span class="muted-xs"
					>· {row.fillCount} fills · {utc(row.firstTrade)} to {utc(row.lastTrade)}{row.fillCount >
					row.fills.length
						? ` · newest ${row.fills.length} shown`
						: ''}</span
				>
			</summary>
			<div class="scroll-x">
				<table class="table">
					<thead
						><tr class="thead-row"
							>{#each ['Time', 'Pair', 'Side', 'Quantity', 'Price', 'Total', 'Fee', 'Fill ID'] as col (col)}<th
									class="th">{col}</th
								>{/each}</tr
						></thead
					>
					<tbody>
						{#each row.fills as fill (fill.symbol + fill.id)}
							<tr class="row-divider">
								<td class="td-mono muted-xs">{utc(fill.time)}</td>
								<td class="td">{fill.base}/{fill.quote}</td>
								<td
									class="td"
									style="color:{fill.isBuyer ? 'var(--win)' : 'var(--loss)'};font-weight:600;"
									>{fill.isBuyer ? 'Buy' : 'Sell'} {fill.base}</td
								>
								<td class="td-mono">{qty(fill.qty)}</td>
								<td class="td-mono">{qty(fill.price)} {fill.quote}</td>
								<td class="td-mono">{qty(fill.quoteQty)} {fill.quote}</td>
								<td class="td-mono">{qty(fill.commission)} {fill.commissionAsset}</td>
								<td class="td-mono muted-xs">{fill.id}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>
	{:else}
		<p class="muted-sm">No Spot fills stored yet.</p>
	{/each}

	<p class="muted-xs" style="margin-top:1rem;">
		Pairs with fills: {spot.pairs.join(', ') || 'none yet'}.
		{#if spot.dust.length}{spot.dust.length} coins worth under $1 with no fills ({usd(
				spot.dustValue
			)} in total) are not listed: {spot.dust.join(', ')}.{/if}
		Hourly syncs read pairs with stored fills and the USD pairs of coins you hold; a weekly full scan
		reads every listed pair. Delisted pairs can no longer be read from Binance. Earn rewards cover current
		Earn positions.
	</p>
{/if}
