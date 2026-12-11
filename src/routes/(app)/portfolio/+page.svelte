<script lang="ts">
	import { formatCurrency } from '$lib/utils';
	import { pnlColor, price, qty, usd, utc } from '$lib/utils/portfolio';
	let { data } = $props();
	const futures = $derived(data.futures);
</script>

<svelte:head><title>Futures Portfolio — Qulem-Trade</title></svelte:head>

{#if !futures}
	<div class="card muted-sm">Binance is not connected for this journal account.</div>
{:else if 'error' in futures}
	<div class="card" style="color:var(--loss);font-size:0.875rem;">{futures.error}</div>
{:else}
	<p class="muted-xs" style="margin-bottom:1rem;">
		USDⓈ-M Futures snapshot taken {utc(futures.takenAt)}. Reload the page to refresh it.
	</p>
	<div
		style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0.75rem;margin-bottom:1.5rem;"
	>
		{#each [['Wallet balance', usd(futures.walletBalance)], ['Available balance', usd(futures.availableBalance)], ['Margin balance', usd(futures.marginBalance)]] as [label, value] (label)}
			<div class="card">
				<span class="field-label">{label}</span><span class="stat-value">{value}</span>
			</div>
		{/each}
		<div class="card">
			<span class="field-label">Unrealized PnL</span>
			<span class="stat-value" style="color:{pnlColor(futures.unrealizedPnl)};"
				>{formatCurrency(futures.unrealizedPnl)}</span
			>
		</div>
	</div>

	<span class="section-label">Open positions</span>
	<div class="card-flush" style="margin-bottom:1.5rem;">
		{#if futures.positions.length === 0}
			<div style="padding:2rem;text-align:center;color:var(--text-muted);font-size:0.875rem;">
				No open Futures positions.
			</div>
		{:else}
			<div class="scroll-x">
				<table class="table">
					<thead>
						<tr class="thead-row">
							{#each ['Symbol', 'Side', 'Size', 'Notional', 'Entry', 'Break-even', 'Mark', 'Liquidation', 'Unrealized PnL', 'Updated'] as col (col)}
								<th class="th">{col}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each futures.positions as position (position.symbol + position.positionSide)}
							<tr class="row-divider">
								<td class="td" style="font-weight:600;color:var(--text-primary);"
									>{position.symbol}</td
								>
								<td
									class="td"
									style="color:{position.side === 'Long'
										? 'var(--win)'
										: 'var(--loss)'};font-weight:600;"
								>
									{position.side}{position.positionSide === 'BOTH' ? '' : ' (hedge)'}
								</td>
								<td class="td-mono">{qty(position.size)}</td>
								<td class="td-mono">{usd(position.notional)}</td>
								<td class="td-mono">{price(position.entryPrice)}</td>
								<td class="td-mono">{price(position.breakEvenPrice)}</td>
								<td class="td-mono">{price(position.markPrice)}</td>
								<td class="td-mono"
									>{position.liquidationPrice ? price(position.liquidationPrice) : '—'}</td
								>
								<td
									class="td-mono"
									style="color:{pnlColor(position.unrealizedPnl)};font-weight:600;"
									>{formatCurrency(position.unrealizedPnl)}</td
								>
								<td class="td-mono muted-xs">{utc(position.updatedAt)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>

	{#if futures.assets.length}
		<span class="section-label">Margin assets</span>
		<div class="card-flush">
			<table class="table">
				<thead
					><tr class="thead-row"
						>{#each ['Asset', 'Wallet', 'Available', 'Unrealized PnL'] as col (col)}<th class="th"
								>{col}</th
							>{/each}</tr
					></thead
				>
				<tbody>
					{#each futures.assets as asset (asset.asset)}
						<tr class="row-divider">
							<td class="td" style="font-weight:600;">{asset.asset}</td>
							<td class="td-mono">{qty(asset.walletBalance)}</td>
							<td class="td-mono">{qty(asset.availableBalance)}</td>
							<td class="td-mono" style="color:{pnlColor(asset.unrealizedPnl)};"
								>{qty(asset.unrealizedPnl)}</td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
{/if}
