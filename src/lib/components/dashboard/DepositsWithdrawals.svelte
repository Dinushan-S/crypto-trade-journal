<script lang="ts">
	import { resolve } from '$app/paths';
	import { usd, signed, pnlClass, lkr, monthName } from './format';

	type Month = {
		month: string;
		depositedUsd: number;
		withdrawnUsd: number;
		depositedLkr: number;
		withdrawnLkr: number;
		netUsd: number;
	};
	let { months }: { months: Month[] } = $props();

	let page = $state(0);
	const pages = $derived(Math.max(1, Math.ceil(months.length / 6)));
	const shown = $derived(months.slice(page * 6, page * 6 + 6));

	const t = $derived({
		dep: months.reduce((s, m) => s + m.depositedUsd, 0),
		wd: months.reduce((s, m) => s + m.withdrawnUsd, 0),
		depLkr: months.reduce((s, m) => s + m.depositedLkr, 0),
		wdLkr: months.reduce((s, m) => s + m.withdrawnLkr, 0)
	});
</script>

<section class="ledger">
	<h2>
		Deposits &amp; withdrawals
		{#if pages > 1}
			<span class="pager">
				<button
					type="button"
					class="ib"
					aria-label="Newer months"
					disabled={page === 0}
					onclick={() => (page = Math.max(0, page - 1))}
				>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
						><path d="M15 6l-6 6 6 6" /></svg
					>
				</button>
				<span>{page + 1} / {pages}</span>
				<button
					type="button"
					class="ib"
					aria-label="Older months"
					disabled={page === pages - 1}
					onclick={() => (page = Math.min(pages - 1, page + 1))}
				>
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
						><path d="M9 6l6 6-6 6" /></svg
					>
				</button>
			</span>
		{/if}
	</h2>

	{#if months.length === 0}
		<p class="empty">No ledger entries yet. <a href="{resolve('/ledger')}?add">Add a deposit</a></p>
	{:else}
		<dl class="strip flow">
			<div>
				<dt>Total deposited</dt>
				<dd class="num">{usd(t.dep)}<small>{lkr(t.depLkr)}</small></dd>
			</div>
			<div>
				<dt>Total withdrawn</dt>
				<dd class="num">{usd(t.wd)}<small>{lkr(t.wdLkr)}</small></dd>
			</div>
			<div>
				<dt>Net flow</dt>
				<dd class="num">
					<span class={pnlClass(t.dep - t.wd)}>{signed(t.dep - t.wd)}</span><small
						>{lkr(t.depLkr - t.wdLkr)}</small
					>
				</dd>
			</div>
			<div>
				<dt>Months</dt>
				<dd class="num">{months.length}</dd>
			</div>
		</dl>
		<div class="months">
			{#each shown as m (m.month)}
				<div>
					<div class="mn">{monthName(m.month, { month: 'short', year: '2-digit' })}</div>
					<div class="row"><span>Deposited</span><span>{usd(m.depositedUsd)}</span></div>
					<div class="row"><span>Withdrawn</span><span>{usd(m.withdrawnUsd)}</span></div>
					<div class="net num {pnlClass(m.netUsd)}">{signed(m.netUsd)}</div>
				</div>
			{/each}
		</div>
	{/if}
</section>

<style>
	.ledger {
		margin-top: 36px;
		padding-top: 28px;
		border-top: 1px solid var(--border);
	}
	.pager {
		display: flex;
		align-items: center;
		gap: 2px;
		font-size: 12px;
		font-weight: 400;
		color: var(--text-muted);
	}
	.flow {
		grid-template-columns: repeat(4, 1fr);
		border-top: 1px solid var(--border);
	}
	.flow dd small {
		display: inline;
		margin-left: 6px;
	}
	.months {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
	}
	.months > div {
		padding: 12px 16px 4px 0;
	}
	.months > div + div {
		padding-left: 16px;
		border-left: 1px solid var(--border);
	}
	.mn {
		font-size: 12px;
		color: var(--text-muted);
		margin-bottom: 6px;
	}
	.row {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		font-size: 12px;
		color: var(--text-muted);
		padding: 2px 0;
	}
	.row span:last-child {
		font-family: 'Geist Mono', monospace;
		color: var(--text-primary);
	}
	.net {
		font:
			500 16px 'Geist Mono',
			monospace;
		margin-top: 6px;
	}
	.empty {
		color: var(--text-muted);
		font-size: 13px;
	}
	.empty a {
		color: var(--accent);
	}
	@media (max-width: 900px) {
		.flow {
			grid-template-columns: repeat(2, 1fr);
		}
		.flow dd small {
			display: block;
			margin: 2px 0 0;
		}
		.months {
			grid-template-columns: repeat(2, 1fr);
		}
		.months > div {
			padding-left: 0 !important;
			border-left: 0 !important;
		}
	}
</style>
