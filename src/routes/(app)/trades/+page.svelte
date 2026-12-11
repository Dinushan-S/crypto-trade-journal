<script lang="ts">
	import { resolve } from '$app/paths';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { SvelteSet } from 'svelte/reactivity';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import { goto } from '$app/navigation';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { formatPnl, formatDate, periodRange, type Period } from '$lib/utils';

	let { data, form } = $props();

	// Local filter state (mirrors URL params — seeded once from server data)
	let coin = $state(untrack(() => data.filters.coin));
	let position = $state(untrack(() => data.filters.position));
	let result = $state(untrack(() => data.filters.result));
	let strategy = $state(untrack(() => data.filters.strategy));
	let source = $state(untrack(() => data.filters.source));
	let dateFrom = $state(untrack(() => data.filters.dateFrom));
	let dateTo = $state(untrack(() => data.filters.dateTo));

	// LKR in the account PnL card and the table; the Trade PnL card always shows it.
	let showLkr = $state(true);
	$effect(() => {
		try {
			showLkr = localStorage.getItem('trades.showLkr') !== '0';
		} catch {
			/* ignore: fall back to defaults */
		}
	});
	const tableLkr = $derived(showLkr ? data.lkr?.rate : undefined);
	function toggleLkr() {
		showLkr = !showLkr;
		try {
			localStorage.setItem('trades.showLkr', showLkr ? '1' : '0');
		} catch {
			/* ignore: fall back to defaults */
		}
	}

	// Sort state (client-side)
	let sortCol = $state('date');
	let sortAsc = $state(false);

	// Selection mode state
	let selectionMode = $state(false);
	let expanded = $state<string | null>(null);
	let selectedSet = $state(new Set<string>());

	let sortedTrades = $derived(
		(() => {
			const t = [...data.trades];
			t.sort((a, b) => {
				const av = (a as Record<string, unknown>)[sortCol] ?? '';
				const bv = (b as Record<string, unknown>)[sortCol] ?? '';
				if (av < bv) return sortAsc ? -1 : 1;
				if (av > bv) return sortAsc ? 1 : -1;
				return 0;
			});
			return t;
		})()
	);

	function toggleSelectionMode() {
		selectionMode = !selectionMode;
		selectedSet = new Set();
	}

	function toggleSelectAll(checked: boolean) {
		if (checked) {
			selectedSet = new Set(sortedTrades.map((t) => t.id));
		} else {
			selectedSet = new Set();
		}
	}

	function toggleTradeSelect(tradeId: string, checked: boolean) {
		const next = new SvelteSet(selectedSet);
		if (checked) next.add(tradeId);
		else next.delete(tradeId);
		selectedSet = next;
	}

	const selectedCount = $derived(selectedSet.size);

	const selectedTrades = $derived(data.trades.filter((t) => selectedSet.has(t.id)));

	const selectedNetPnl = $derived(selectedTrades.reduce((s: number, t) => s + (t.pnl ?? 0), 0));

	const allSelected = $derived(
		selectedTrades.length > 0 && selectedSet.size === sortedTrades.length
	);

	const mixedFields = $derived({
		coins: new Set(selectedTrades.map((t) => t.coin)).size > 1 ? true : false,
		positions: new Set(selectedTrades.map((t) => t.position)).size > 1 ? true : false,
		strategies: selectedTrades.every((t) => t.strategy)
			? new Set(selectedTrades.map((t) => t.strategy)).size > 1
				? true
				: false
			: false
	});

	// Quick add / quick edit modal
	let addOpen = $state(false);
	type Trade = (typeof data.trades)[number];
	let editTrade = $state<Trade | null>(null);
	let modalMode = $state<'quick' | 'full'>('quick');

	const tfOptions = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W'];

	const closeModal = () => {
		addOpen = false;
		editTrade = null;
		modalMode = 'quick';
	};

	let saving = $state(false);
	const submitEnhance: SubmitFunction = () => {
		saving = true;
		return async ({ result, update }) => {
			saving = false;
			await update({ reset: false });
			if (result.type === 'success') closeModal();
		};
	};

	let deleteTarget = $state<Trade | null>(null);

	function openAdd() {
		addOpen = true;
		editTrade = null;
		tfSel = [];
		modalMode = 'full';
	}

	// /trades?add opens the add modal (replaces the old /trades/new page)
	$effect(() => {
		if (page.url.searchParams.has('add')) {
			openAdd();
			goto(resolve('/trades'), { replaceState: true, noScroll: true, keepFocus: true });
		}
	});
	function openEdit(t: Trade) {
		if (t.is_group) {
			goto(resolve(`/trades/${t.id}?edit`));
			return;
		}
		editTrade = t;
		tfSel = t.timeframes ?? [];
		addOpen = true;
		modalMode = 'quick';
	}

	let tfSel = $state<string[]>([]);
	function toggleTf(tf: string) {
		tfSel = tfSel.includes(tf) ? tfSel.filter((x) => x !== tf) : [...tfSel, tf];
	}

	// Summary stats for visible trades
	let totalPnl = $derived(data.trades.reduce((s: number, t) => s + (t.pnl ?? 0), 0));
	let wins = $derived(data.trades.filter((t) => t.win).length);
	let completedCount = $derived(
		data.trades.filter((t) => !t.is_group || t.status === 'Closed').length
	);
	let winRate = $derived(completedCount > 0 ? ((wins / completedCount) * 100).toFixed(1) : '0.0');

	function applyFilters() {
		selectedSet = new Set();
		const filters: Record<string, string> = {
			coin,
			position: position === 'all' ? '' : position,
			result: result === 'all' ? '' : result,
			strategy,
			source: source === 'all' ? '' : source,
			dateFrom,
			dateTo
		};
		const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
		goto(resolve(`/trades?${params}`));
	}

	// Quick date period presets — 'custom' just leaves the From/To inputs alone
	let period = $state<Period>('custom');
	function setPeriod(p: Period) {
		period = p;
		if (p === 'custom') return;
		({ from: dateFrom, to: dateTo } = periodRange(p));
		applyFilters();
	}

	function resetFilters() {
		selectedSet = new Set();
		coin = '';
		position = 'all';
		result = 'all';
		strategy = '';
		source = 'all';
		dateFrom = '';
		dateTo = '';
		period = 'custom';
		goto(resolve('/trades'));
	}

	function toggleSort(col: string) {
		if (sortCol === col) sortAsc = !sortAsc;
		else {
			sortCol = col;
			sortAsc = true;
		}
	}

	function sortIcon(col: string) {
		if (sortCol !== col) return '';
		return sortAsc ? '↑' : '↓';
	}

	function isIncomplete(trade: Trade) {
		return trade.source === 'futures_import' && (!trade.strategy || !trade.reason);
	}

	type ResultFlags = { win?: boolean | null; loss?: boolean | null; be?: boolean | null };
	const resultLabel = (t: ResultFlags) => (t.win ? 'Win' : t.loss ? 'Loss' : t.be ? 'BE' : '—');
	const resultColor = (t: ResultFlags) =>
		t.win ? 'var(--win)' : t.loss ? 'var(--loss)' : 'var(--text-muted)';

	function pnlColor(pnl: number | null | undefined): string {
		if (pnl == null) return 'var(--text-muted)';
		if (pnl > 0) return 'var(--win)';
		if (pnl < 0) return 'var(--loss)';
		return 'var(--text-muted)';
	}

	// [label, sort key, hide on phone]
	const columns: Array<[string, string, boolean?]> = [
		['Date', 'date'],
		['Coin', 'coin'],
		['Side', 'position'],
		['Entry', 'entry_price', true],
		['Exit', 'exit_price', true],
		['PnL', 'pnl'],
		['Status', '']
	];
	const colCount = $derived(columns.length + 1 + (selectionMode ? 1 : 0));

	const details = (t: Trade): Array<[string, string]> => [
		['Stop loss', t.stop_loss != null ? String(t.stop_loss) : '—'],
		['Strategy', t.strategy ?? '—'],
		['Timeframes', t.timeframes?.join(', ') || '—'],
		['Risk', t.risk_pct != null ? `${t.risk_pct}%` : '—'],
		['Range', t.range_pct != null ? `${t.range_pct}%` : '—'],
		['Confidence', t.confidence != null ? String(t.confidence) : '—'],
		['Duration', t.duration ?? '—'],
		['Closed', formatDate(t.date_closed)],
		['Reason', t.reason ?? '—']
	];
</script>

<svelte:head><title>Trades — Qulem-Trade</title></svelte:head>

<div style="padding:1.5rem;max-width:100%;">
	{#if form?.error && !addOpen}<p class="form-error" role="alert">{form.error}</p>{/if}
	{#if page.url.searchParams.has('notes')}<p style="margin-bottom:1rem;">
			Combination undone. <a
				href={resolve('/(app)/trades/[id]', { id: page.url.searchParams.get('notes') ?? '' })}
				>View retained shared journal notes</a
			>.
		</p>{/if}
	<!-- Header -->
	<div class="page-header">
		<div>
			<h1 class="page-title">Trade Log</h1>
			<p class="subtitle">{data.total} total trades</p>
		</div>
		<div class="toolbar">
			<button
				type="button"
				class="btn-ghost"
				aria-pressed={selectionMode}
				onclick={toggleSelectionMode}
			>
				{selectionMode ? 'Cancel selection' : 'Select'}
			</button>
			<a href={resolve('/trades/import')} class="btn-ghost">
				<svg
					width="14"
					height="14"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					aria-hidden="true"
				>
					<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
					<polyline points="17 8 12 3 7 8" />
					<line x1="12" y1="3" x2="12" y2="15" />
				</svg>
				Import CSV
			</a>
			<button type="button" class="btn-primary" onclick={openAdd}>New trade</button>
		</div>
	</div>

	<!-- Selection action bar -->
	{#if selectionMode}
		<div class="select-bar">
			<div class="select-bar-info">
				{#if selectedCount === 0}
					<span class="muted-sm">Tick trades to combine them or log a liquidation.</span>
				{:else}
					<span class="select-count">{selectedCount} selected</span>
					{#if mixedFields.coins}
						<span class="chip-loss">Mixed coins</span>
					{:else if selectedTrades[0]}
						<span class="muted-xs">{selectedTrades[0].coin}</span>
					{/if}
					{#if mixedFields.positions}
						<span class="chip-loss">Mixed sides</span>
					{:else if selectedTrades[0]?.position}
						<span class="muted-xs">{selectedTrades[0].position}</span>
					{/if}
					<span class="muted-xs" style:color={selectedNetPnl < 0 ? 'var(--loss)' : undefined}>
						Net {formatPnl(selectedNetPnl, tableLkr)}
					</span>
				{/if}
			</div>
			<div class="toolbar">
				<button
					type="button"
					class="btn-ghost"
					disabled={selectedCount < 2 || mixedFields.coins || mixedFields.positions}
					title={selectedCount < 2 ? 'Pick at least 2 trades of the same coin and side' : undefined}
					onclick={() =>
						goto(
							resolve(
								`/trades/combine?ids=${encodeURIComponent(Array.from(selectedSet).join(','))}`
							)
						)}>Combine{selectedCount >= 2 ? ` ${selectedCount}` : ''}</button
				>
				<button
					type="button"
					class="btn-danger"
					disabled={selectedCount === 0}
					onclick={() =>
						goto(
							resolve(
								`/liquidations/new?tradeIds=${encodeURIComponent(Array.from(selectedSet).join(','))}`
							)
						)}>Log liquidation</button
				>
			</div>
		</div>
	{/if}

	<!-- Filters -->
	<div
		class="card-sm"
		style="margin-bottom:1rem;display:flex;flex-wrap:wrap;gap:0.75rem;align-items:flex-end;"
	>
		<div style="display:flex;gap:0.25rem;align-self:flex-end;">
			{#each [['day', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['custom', 'Custom']] as [p, label] (p)}
				<button onclick={() => setPeriod(p as Period)} class="btn-sm" aria-pressed={period === p}
					>{label}</button
				>
			{/each}
		</div>
		<div>
			<label class="field-label">From</label>
			<input
				type="date"
				bind:value={dateFrom}
				oninput={() => (period = 'custom')}
				style="padding:0.375rem 0.5rem;background:var(--bg);border:1px solid var(--border);border-radius:0.375rem;color:var(--text-primary);font-size:0.8rem;width:130px;"
			/>
		</div>
		<div>
			<label class="field-label">To</label>
			<input
				type="date"
				bind:value={dateTo}
				oninput={() => (period = 'custom')}
				style="padding:0.375rem 0.5rem;background:var(--bg);border:1px solid var(--border);border-radius:0.375rem;color:var(--text-primary);font-size:0.8rem;width:130px;"
			/>
		</div>
		<div>
			<label class="field-label">Coin</label>
			<input
				type="text"
				bind:value={coin}
				placeholder="BTC, ETH…"
				class="input-sm"
				style="width:110px;"
			/>
		</div>
		<div>
			<label class="field-label">Position</label>
			<select bind:value={position} class="input-sm">
				<option value="all">All</option>
				<option value="Long">Long</option>
				<option value="Short">Short</option>
			</select>
		</div>
		<div>
			<label class="field-label">Result</label>
			<select bind:value={result} class="input-sm">
				<option value="all">All</option>
				<option value="win">Win</option>
				<option value="loss">Loss</option>
				<option value="be">BE</option>
			</select>
		</div>
		<div>
			<label class="field-label">Strategy</label>
			<input
				type="text"
				bind:value={strategy}
				placeholder="Search…"
				class="input-sm"
				style="width:110px;"
			/>
		</div>
		<div>
			<label class="field-label">Source</label>
			<select bind:value={source} class="input-sm">
				<option value="all">All</option>
				<option value="manual">Manual</option>
				<option value="imported">Imported</option>
			</select>
		</div>
		<div style="display:flex;gap:0.5rem;">
			<button
				onclick={applyFilters}
				style="padding:0.375rem 0.875rem;background:var(--accent);color:var(--on-accent);border:none;border-radius:0.375rem;font-size:0.8rem;font-weight:500;cursor:pointer;"
				>Apply</button
			>
			<button
				onclick={resetFilters}
				style="padding:0.375rem 0.75rem;background:transparent;color:var(--text-muted);border:1px solid var(--border);border-radius:0.375rem;font-size:0.8rem;cursor:pointer;"
				>Reset</button
			>
		</div>
	</div>

	{#if data.lkr}
		<div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.75rem;">
			<p class="muted-sm" style="margin:0;">
				Estimated LKR at the latest ledger rate of {data.lkr.rate.toLocaleString('en-LK')} LKR per USD
				from {formatDate(data.lkr.date)}.
			</p>
			<button type="button" class="btn-ghost" aria-pressed={showLkr} onclick={toggleLkr}
				>{showLkr ? 'Hide' : 'Show'} LKR in account PnL and table</button
			>
		</div>
	{:else}
		<p class="muted-sm" style="margin-bottom:0.75rem;">
			Add a USD/LKR rate to a Ledger entry to see LKR estimates.
		</p>
	{/if}

	{#if data.transactionSummary}
		<section class="card" style="padding:1rem;margin-bottom:1rem;">
			<h2>Binance account PnL (UTC)</h2>
			<p class="muted-sm" style="margin:0.5rem 0;">
				Imported transactions only · USDT/USDC at face value · UTC date filters apply; other trade
				filters do not. Charges without a verified order remain unmatched account costs. Imported
				coverage: {data.transactionSummary.from} to {data.transactionSummary.to}. Import every
				transaction for the period to compare with Binance.
			</p>
			{#if data.transactionSummary.unconverted}
				<p class="muted-sm">
					Excluded {data.transactionSummary.unconverted} income records in other assets from USDT/USDC
					totals.
				</p>
			{/if}
			<div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin-top:0.75rem;">
				{#each [['Trade PnL', data.transactionSummary.realized], ['Trading fees', data.transactionSummary.commission], ['Funding', data.transactionSummary.funding], ['Liquidation charges', data.transactionSummary.clearance], ['Net PnL', data.transactionSummary.net]] as [label, value] (label)}
					<div>
						<div class="field-label-tight">{label}</div>
						<strong style="color:{pnlColor(Number(value))}"
							>{formatPnl(Number(value), tableLkr)}</strong
						>
					</div>
				{/each}
			</div>
		</section>
	{/if}
	<!-- Summary for all trades matching the applied filters, across every page. -->
	<div
		style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:0.75rem;margin-bottom:1.5rem;"
	>
		{#each [['Total Trades', data.total.toLocaleString('en-US'), 'var(--text-primary)'], ['Trade PnL', formatPnl(data.summary.totalPnl, data.lkr?.rate), pnlColor(data.summary.totalPnl)], ['Win Rate', `${data.summary.winRate.toFixed(1)}%`, 'var(--accent)'], ['Winning Trades', data.summary.wins.toLocaleString('en-US'), 'var(--win)'], ['Losing Trades', data.summary.losses.toLocaleString('en-US'), 'var(--loss)'], ['Break-even Trades', data.summary.breakEven.toLocaleString('en-US'), 'var(--text-muted)']] satisfies [string, string, string][] as item (item[0])}
			<div class="card-sm">
				<div
					style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.5rem;"
				>
					{item[0]}
				</div>
				<div
					style="font-family:'Geist Mono',monospace;font-size:1.1rem;font-weight:700;color:{item[2]};"
				>
					{item[1]}
				</div>
			</div>
		{/each}
	</div>

	<!-- Table -->
	<div class="card-flush">
		<div class="scroll-x">
			<table class="table">
				<thead>
					<tr class="thead-row">
						{#if selectionMode}
							<th class="th" style="width:40px;text-align:center;">
								<input
									type="checkbox"
									aria-label="Select all trades on this page"
									checked={allSelected}
									onchange={(e) => toggleSelectAll((e.target as HTMLInputElement).checked)}
								/>
							</th>
						{/if}
						{#each columns as [label, col, hideSm] (label)}
							<th
								class="th"
								class:hide-sm={hideSm}
								class:num-col={label === 'PnL'}
								aria-sort={col && sortCol === col
									? sortAsc
										? 'ascending'
										: 'descending'
									: undefined}
							>
								{#if col}
									<button type="button" class="sort-btn" onclick={() => toggleSort(col)}>
										{label}<span aria-hidden="true">{sortIcon(col)}</span>
									</button>
								{:else}
									{label}
								{/if}
							</th>
						{/each}
						<th class="th" style="width:44px;"><span class="sr-only">Details</span></th>
					</tr>
				</thead>
				<tbody>
					{#if data.trades.length === 0}
						<tr>
							<td colspan={colCount} class="empty-cell">
								No trades found.
								<button type="button" class="link-btn" onclick={openAdd}
									>Add your first trade</button
								>
								or <a href={resolve('/trades/import')}>import a CSV</a>.
							</td>
						</tr>
					{:else}
						{#each sortedTrades as trade (trade.id)}
							{@const open = expanded === trade.id}
							{@const selected = selectedSet.has(trade.id)}
							<tr
								class="trade-row"
								class:selected
								class:open
								onclick={() =>
									selectionMode
										? toggleTradeSelect(trade.id, !selected)
										: goto(resolve('/(app)/trades/[id]', { id: trade.id }))}
							>
								{#if selectionMode}
									<td class="td" style="text-align:center;">
										<input
											type="checkbox"
											checked={selected}
											aria-label={`Select ${trade.coin} trade on ${trade.date}`}
											onclick={(e) => e.stopPropagation()}
											onchange={(e) =>
												toggleTradeSelect(trade.id, (e.target as HTMLInputElement).checked)}
										/>
									</td>
								{/if}
								<td class="td-mono nowrap">{formatDate(trade.date)}</td>
								<td class="td coin-cell">
									{trade.coin}
									{#if trade.is_group}<span class="muted-xs">
											· {trade.close_count} closes · {trade.status}</span
										>{/if}
									{#if isIncomplete(trade)}
										<span class="chip-warn" title="Some trade details are missing">Incomplete</span>
									{/if}
								</td>
								<td class="td">
									<span class={trade.position === 'Long' ? 'chip-win' : 'chip-loss'}
										>{trade.position}</span
									>
								</td>
								<td class="td-mono hide-sm">{trade.entry_price ?? '—'}</td>
								<td class="td-mono hide-sm">{trade.exit_price ?? '—'}</td>
								<td class="td-mono num-col" style="font-weight:600;color:{pnlColor(trade.pnl)};">
									{formatPnl(trade.pnl, tableLkr)}
								</td>
								<td class="td">
									<span style="font-size:0.75rem;font-weight:600;color:{resultColor(trade)};"
										>{resultLabel(trade)}</span
									>
								</td>
								<td class="td" style="text-align:right;">
									<button
										type="button"
										class="expand-btn"
										aria-expanded={open}
										aria-label={`${open ? 'Hide' : 'Show'} details for ${trade.coin} trade on ${trade.date}`}
										onclick={(e) => {
											e.stopPropagation();
											expanded = open ? null : trade.id;
										}}
									>
										<svg
											width="14"
											height="14"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
											aria-hidden="true"
										>
											<polyline points="6 9 12 15 18 9" />
										</svg>
									</button>
								</td>
							</tr>
							{#if open}
								<tr class="detail-row">
									<td colspan={colCount}>
										<dl class="detail-grid">
											<div class="show-sm">
												<dt class="field-label">Entry</dt>
												<dd>{trade.entry_price ?? '—'}</dd>
											</div>
											<div class="show-sm">
												<dt class="field-label">Exit</dt>
												<dd>{trade.exit_price ?? '—'}</dd>
											</div>
											{#each details(trade) as [k, v] (k)}
												<div>
													<dt class="field-label">{k}</dt>
													<dd>{v}</dd>
												</div>
											{/each}
										</dl>
										<div class="toolbar">
											<a class="btn-ghost" href={resolve('/(app)/trades/[id]', { id: trade.id })}
												>Open trade</a
											>
											<button type="button" class="btn-ghost" onclick={() => openEdit(trade)}
												>Edit</button
											>
											<button
												type="button"
												class="btn-ghost danger"
												onclick={() => (deleteTarget = trade)}>Delete</button
											>
										</div>
									</td>
								</tr>
							{/if}
						{/each}
					{/if}
				</tbody>
				{#if data.trades.length > 0}
					<tfoot>
						<tr class="foot-row">
							<td colspan={selectionMode ? 4 : 3} class="td muted-xs">
								{data.total} trades · Win rate <strong>{winRate}%</strong>
							</td>
							<td class="td hide-sm"></td>
							<td class="td hide-sm"></td>
							<td
								class="td-mono num-col"
								style="font-weight:700;color:{totalPnl >= 0 ? 'var(--win)' : 'var(--loss)'};"
							>
								{formatPnl(totalPnl, tableLkr)}
							</td>
							<td colspan="2"></td>
						</tr>
					</tfoot>
				{/if}
			</table>
		</div>

		<!-- Pagination -->
		{#if data.total > 50}
			<div
				style="padding:0.75rem 1rem;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;"
			>
				<span class="muted-sm">Page {data.page} of {Math.ceil(data.total / 50)}</span>
				<div style="display:flex;gap:0.5rem;">
					{#if data.page > 1}
						<a
							href="{resolve('/trades')}?{new URLSearchParams({
								...data.filters,
								page: String(data.page - 1)
							})}"
							style="padding:0.375rem 0.75rem;border:1px solid var(--border);border-radius:0.375rem;color:var(--text-muted);text-decoration:none;font-size:0.8rem;"
							>← Prev</a
						>
					{/if}
					{#if data.page * 50 < data.total}
						<a
							href="{resolve('/trades')}?{new URLSearchParams({
								...data.filters,
								page: String(data.page + 1)
							})}"
							style="padding:0.375rem 0.75rem;border:1px solid var(--border);border-radius:0.375rem;color:var(--text-muted);text-decoration:none;font-size:0.8rem;"
							>Next →</a
						>
					{/if}
				</div>
			</div>
		{/if}
	</div>

	<!-- Quick Add / Quick Edit Modal -->
	{#if addOpen}
		<Modal
			onclose={closeModal}
			label={editTrade ? `Edit ${editTrade.coin} trade` : 'Add trade'}
			width="720px"
		>
			<div
				style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.25rem;"
			>
				<h2
					class="tabular-nums"
					style="font-size:1.1rem;font-weight:600;color:var(--text-primary);"
				>
					{editTrade ? `Edit ${editTrade.coin}` : 'Add Trade'}
				</h2>
				<button
					type="button"
					onclick={closeModal}
					aria-label="Close"
					style="background:none;border:none;color:var(--text-muted);font-size:1.25rem;cursor:pointer;line-height:1;"
					>✕</button
				>
			</div>
			{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

			<!-- Mode toggle -->
			<div class="seg" style="margin-bottom:1.25rem;">
				{#each ['quick', 'full'] as const as m (m)}
					<button
						type="button"
						class="seg-btn"
						aria-pressed={modalMode === m}
						onclick={() => (modalMode = m)}
					>
						{m === 'quick' ? 'Quick' : 'Full'}
					</button>
				{/each}
			</div>

			<form
				method="POST"
				action={editTrade ? '?/quickUpdate' : '?/add'}
				use:enhance={submitEnhance}
			>
				<input type="hidden" name="liquidated_present" value="1" />
				<label style="display:flex;align-items:center;gap:0.5rem;margin-bottom:1rem;">
					<input type="checkbox" name="liquidated" checked={editTrade?.liquidated ?? false} />
					Liquidated
				</label>
				<p class="muted-sm" style="margin-bottom:1rem;">
					Uses the trade's negative PnL as the amount lost. Unchecking unlinks the trade; manually
					entered events remain in Liquidations.
				</p>
				{#if editTrade}
					<input type="hidden" name="id" value={editTrade.id} />
				{/if}
				{#if modalMode === 'quick'}
					<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.875rem;">
						<div>
							<label class="form-label">Coin</label>
							<input
								name="coin"
								required
								value={editTrade?.coin ?? ''}
								placeholder="BTC"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Position</label>
							<select name="position" class="input">
								{#each ['Long', 'Short'] as const as p (p)}
									<option value={p} selected={editTrade?.position === p}>{p}</option>
								{/each}
							</select>
						</div>
						<div>
							<label class="form-label">Date</label>
							<input
								type="date"
								name="date"
								value={editTrade?.date ?? new Date().toISOString().split('T')[0]}
								class="input"
								required
							/>
						</div>
						<div>
							<label class="form-label">Time</label>
							<input
								type="time"
								name="time"
								step="any"
								value={editTrade?.time ?? ''}
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Entry Price</label>
							<input
								type="number"
								name="entry_price"
								value={editTrade?.entry_price ?? ''}
								step="any"
								placeholder="0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">PnL ($)</label>
							<input
								type="number"
								name="pnl"
								value={editTrade?.pnl ?? ''}
								step="any"
								placeholder="+0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Strategy</label>
							<input
								name="strategy"
								value={editTrade?.strategy ?? ''}
								placeholder="Breakout, Retest…"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Reason</label>
							<input
								name="reason"
								value={editTrade?.reason ?? ''}
								placeholder="Setup notes…"
								class="input"
							/>
						</div>
					</div>
				{:else}
					<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.875rem;">
						<div>
							<label class="form-label">Coin</label>
							<input
								name="coin"
								required
								value={editTrade?.coin ?? ''}
								placeholder="BTC"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Position</label>
							<select name="position" class="input">
								{#each ['Long', 'Short'] as const as p (p)}
									<option value={p} selected={editTrade?.position === p}>{p}</option>
								{/each}
							</select>
						</div>
						<div>
							<label class="form-label">Date</label>
							<input
								type="date"
								name="date"
								value={editTrade?.date ?? new Date().toISOString().split('T')[0]}
								class="input"
								required
							/>
						</div>
						<div>
							<label class="form-label">Time</label>
							<input type="time" name="time" value={editTrade?.time ?? ''} class="input" />
						</div>
						<div>
							<label class="form-label">Entry Price</label>
							<input
								type="number"
								name="entry_price"
								value={editTrade?.entry_price ?? ''}
								step="any"
								placeholder="0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Exit Price</label>
							<input
								type="number"
								name="exit_price"
								value={editTrade?.exit_price ?? ''}
								step="any"
								placeholder="0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Stop Loss</label>
							<input
								type="number"
								name="stop_loss"
								value={editTrade?.stop_loss ?? ''}
								step="any"
								placeholder="0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Quantity</label>
							<input
								type="number"
								name="quantity"
								value={editTrade?.quantity ?? ''}
								step="any"
								placeholder="0"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">PnL ($)</label>
							<input
								type="number"
								name="pnl"
								value={editTrade?.pnl ?? ''}
								step="any"
								placeholder="+0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Fee ($)</label>
							<input
								type="number"
								name="fee"
								value={editTrade?.fee ?? ''}
								step="any"
								placeholder="0.00"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Strategy</label>
							<input
								name="strategy"
								value={editTrade?.strategy ?? ''}
								placeholder="e.g. Breakout, Retest"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Leverage</label>
							<input
								name="leverage"
								value={editTrade?.leverage ?? ''}
								placeholder="e.g. 10x"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Confidence (1-5)</label>
							<input
								type="number"
								name="confidence"
								min="1"
								max="5"
								value={editTrade?.confidence ?? ''}
								placeholder="3"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Risk %</label>
							<input
								type="number"
								name="risk_pct"
								value={editTrade?.risk_pct ?? ''}
								step="any"
								placeholder="1.0"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Range %</label>
							<input
								type="number"
								name="range_pct"
								value={editTrade?.range_pct ?? ''}
								step="any"
								placeholder="2.5"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Limit Type</label>
							<input
								name="limit_type"
								value={editTrade?.limit_type ?? ''}
								placeholder="Limit / Market / Stop"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Duration</label>
							<input
								name="duration"
								value={editTrade?.duration ?? ''}
								placeholder="e.g. 2h 30m"
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Date Closed</label>
							<input
								type="date"
								name="date_closed"
								value={editTrade?.date_closed ?? ''}
								class="input"
							/>
						</div>
						<div>
							<label class="form-label">Closed Reason</label>
							<input
								name="closed_reason"
								value={editTrade?.closed_reason ?? ''}
								placeholder="Why closed…"
								class="input"
							/>
						</div>

						<input type="hidden" name="timeframes_present" value="1" />
						<!-- Timeframes -->
						<div class="span-full">
							<label class="form-label">Timeframes</label>
							<div style="display:flex;flex-wrap:wrap;gap:0.375rem;margin-top:0.25rem;">
								{#each tfOptions as tf (tf)}
									{@const active = tfSel.includes(tf)}
									<label
										style="padding:0.25rem 0.625rem;border-radius:0.375rem;border:1px solid {active
											? 'var(--accent)'
											: 'var(--border)'};background:{active
											? 'color-mix(in srgb,var(--accent) 15%,transparent)'
											: 'transparent'};color:{active
											? 'var(--accent)'
											: 'var(--text-muted)'};font-size:0.75rem;font-family:'Geist Mono',monospace;cursor:pointer;"
									>
										<input
											type="checkbox"
											name="timeframes"
											value={tf}
											checked={active}
											onchange={() => toggleTf(tf)}
											style="display:none;"
										/>
										{tf}
									</label>
								{/each}
							</div>
						</div>

						<div class="span-full">
							<label class="form-label">Reason / Setup</label>
							<textarea
								name="reason"
								rows="3"
								placeholder="Why did you take this trade?"
								class="input"
								style="resize:vertical;font-family:inherit;">{editTrade?.reason ?? ''}</textarea
							>
						</div>
						<div class="span-full">
							<label class="form-label">Pre Notes</label>
							<textarea
								name="pre_notes"
								rows="3"
								placeholder="Before entry thoughts…"
								class="input"
								style="resize:vertical;font-family:inherit;">{editTrade?.pre_notes ?? ''}</textarea
							>
						</div>
						<div class="span-full">
							<label class="form-label">Post Notes</label>
							<textarea
								name="post_notes"
								rows="3"
								placeholder="After exit thoughts…"
								class="input"
								style="resize:vertical;font-family:inherit;">{editTrade?.post_notes ?? ''}</textarea
							>
						</div>
					</div>
				{/if}

				<div
					style="margin-top:1.25rem;padding-top:1.25rem;border-top:1px solid var(--border);display:flex;gap:0.75rem;justify-content:flex-end;"
				>
					<button
						type="button"
						onclick={closeModal}
						style="padding:0.5rem 1rem;border:1px solid var(--border);border-radius:0.5rem;background:transparent;color:var(--text-muted);font-size:0.875rem;cursor:pointer;"
						>Cancel</button
					>
					<button
						type="submit"
						disabled={saving}
						style="padding:0.5rem 1.25rem;background:var(--accent);color:var(--on-accent);border:none;border-radius:0.5rem;font-weight:600;font-size:0.875rem;cursor:pointer;"
						>{saving ? 'Saving...' : editTrade ? 'Save Changes' : '+ Add Trade'}</button
					>
				</div>
			</form>
		</Modal>
	{/if}
</div>

{#if deleteTarget}
	<ConfirmDialog
		title="Delete this trade?"
		message={`The ${deleteTarget.coin} trade on ${deleteTarget.date} will be permanently deleted. This can't be undone.`}
		action="?/delete"
		fields={{ id: deleteTarget.id }}
		onclose={() => (deleteTarget = null)}
	/>
{/if}

<style>
	.trade-row {
		border-bottom: 1px solid var(--border);
		cursor: pointer;
	}
	.trade-row:hover {
		background: color-mix(in srgb, var(--accent) 4%, transparent);
	}
	.trade-row.selected {
		background: color-mix(in srgb, var(--accent) 10%, transparent);
	}
	.trade-row.open {
		border-bottom-color: transparent;
	}
	.coin-cell {
		font-weight: 600;
		color: var(--text-primary);
		white-space: nowrap;
	}
	.nowrap {
		white-space: nowrap;
	}
	.num-col {
		text-align: right;
	}
	.sort-btn {
		all: unset;
		cursor: pointer;
		display: inline-flex;
		gap: 0.25rem;
	}
	.sort-btn:focus-visible,
	.expand-btn:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.expand-btn {
		display: inline-grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 1px solid transparent;
		border-radius: 0.375rem;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}
	.expand-btn:hover {
		border-color: var(--border);
	}
	.expand-btn svg {
		transition: transform 0.15s ease-out;
	}
	.expand-btn[aria-expanded='true'] svg {
		transform: rotate(180deg);
	}
	.detail-row {
		border-bottom: 1px solid var(--border);
		background: var(--bg);
	}
	.detail-row > td {
		padding: 0.875rem 0.75rem 1rem;
	}
	.detail-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: 0.75rem 1.25rem;
		margin-bottom: 0.875rem;
	}
	.detail-grid dd {
		margin: 0;
		color: var(--text-primary);
		overflow-wrap: anywhere;
	}
	.show-sm {
		display: none;
	}
	.foot-row {
		background: var(--bg);
		border-top: 2px solid var(--border);
	}
	.foot-row strong {
		color: var(--text-primary);
	}
	.danger {
		color: var(--loss);
		border-color: color-mix(in srgb, var(--loss) 45%, transparent);
	}
	.select-bar {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-bottom: 1rem;
		padding: 0.75rem 1rem;
		background: var(--surface);
		border: 1px solid var(--accent);
		border-radius: 0.75rem;
	}
	.select-bar-info {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
	.select-count {
		font-size: 0.875rem;
		font-weight: 600;
		color: var(--accent);
	}
	.link-btn {
		background: none;
		border: none;
		padding: 0;
		color: var(--accent);
		text-decoration: underline;
		cursor: pointer;
	}
	@media (max-width: 640px) {
		.hide-sm {
			display: none;
		}
		.show-sm {
			display: block;
		}
	}
</style>
