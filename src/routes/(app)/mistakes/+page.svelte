<script lang="ts">
	import { resolve } from '$app/paths';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { formatDate } from '$lib/utils';
	import { MISTAKE_CATEGORIES, severityColor } from '$lib/mistakes';

	let { data } = $props();

	let searchQuery = $state('');
	let selectedCategory = $state('All');
	let deleteTarget = $state<(typeof data.mistakes)[number] | null>(null);

	const categories = ['All', ...MISTAKE_CATEGORIES];

	let filteredMistakes = $derived(
		data.mistakes.filter((m) => {
			const matchesCategory = selectedCategory === 'All' || m.category === selectedCategory;
			const q = searchQuery.toLowerCase().trim();
			const matchesSearch =
				!q ||
				(m.coin && m.coin.toLowerCase().includes(q)) ||
				(m.why_took_trade && m.why_took_trade.toLowerCase().includes(q)) ||
				(m.mistake_details && m.mistake_details.toLowerCase().includes(q)) ||
				(m.lesson_learned && m.lesson_learned.toLowerCase().includes(q));
			return matchesCategory && matchesSearch;
		})
	);
</script>

<svelte:head>
	<title>Mistakes Journal — Qulem-Trade</title>
</svelte:head>

<div style="padding:1.5rem;max-width:1100px;margin:0 auto;">
	<!-- Header -->
	<div
		style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1.5rem;flex-wrap:wrap;gap:1rem;"
	>
		<div>
			<h1 class="page-title">Mistakes Journal</h1>
			<p style="color:var(--text-muted);font-size:0.875rem;margin-top:0.25rem;">
				Track mistakes, analyze behavioral patterns, and review lessons learned.
			</p>
		</div>
		<a
			href={resolve('/mistakes/new')}
			style="padding:0.625rem 1.25rem;background:var(--accent);border:none;border-radius:0.5rem;color:var(--on-accent);text-decoration:none;font-size:0.875rem;font-weight:600;display:inline-flex;align-items:center;gap:0.5rem;"
		>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.5"
			>
				<line x1="12" y1="5" x2="12" y2="19" />
				<line x1="5" y1="12" x2="19" y2="12" />
			</svg>
			Log Mistake
		</a>
	</div>

	<!-- Summary Cards Bar -->
	<div
		style="display:grid;grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));gap:1rem;margin-bottom:1.5rem;"
	>
		<!-- Total Mistakes -->
		<div class="card">
			<div class="muted-xs" style="text-transform:uppercase;letter-spacing:0.05em;font-weight:600;">
				Total Mistakes Logged
			</div>
			<div
				class="tabular-nums"
				style="font-size:1.75rem;font-weight:700;color:var(--text-primary);margin-top:0.375rem;"
			>
				{data.totalMistakes}
			</div>
		</div>

		<!-- Top Category -->
		<div class="card">
			<div class="muted-xs" style="text-transform:uppercase;letter-spacing:0.05em;font-weight:600;">
				Top Mistake Trigger
			</div>
			<div style="display:flex;align-items:baseline;gap:0.5rem;margin-top:0.375rem;">
				<span
					class="tabular-nums"
					style="font-size:1.375rem;font-weight:700;color:var(--text-primary);"
				>
					{data.topCategory}
				</span>
				{#if data.topCategoryCount > 0}
					<span style="font-size:0.8125rem;color:var(--text-muted);">
						({data.topCategoryCount} times)
					</span>
				{/if}
			</div>
		</div>

		<!-- Lessons Learned -->
		<div class="card">
			<div class="muted-xs" style="text-transform:uppercase;letter-spacing:0.05em;font-weight:600;">
				Actionable Lessons Recorded
			</div>
			<div
				class="tabular-nums"
				style="font-size:1.75rem;font-weight:700;color:var(--win);margin-top:0.375rem;"
			>
				{data.lessonsCount}
			</div>
		</div>
	</div>

	<!-- Search & Category Filter Bar -->
	<div style="display:flex;gap:0.75rem;margin-bottom:1.5rem;flex-wrap:wrap;align-items:center;">
		<div style="flex:1;min-width:240px;position:relative;">
			<input
				type="text"
				placeholder="Search mistakes, trade reasons, or lessons..."
				bind:value={searchQuery}
				style="width:100%;padding:0.625rem 0.875rem 0.625rem 2.25rem;background:var(--surface);border:1px solid var(--border);border-radius:0.5rem;color:var(--text-primary);font-size:0.875rem;"
			/>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="var(--text-muted)"
				stroke-width="2"
				style="position:absolute;left:0.75rem;top:50%;transform:translateY(-50%);"
			>
				<circle cx="11" cy="11" r="8" />
				<line x1="21" y1="21" x2="16.65" y2="16.65" />
			</svg>
		</div>

		<div style="display:flex;align-items:center;gap:0.5rem;">
			<span style="font-size:0.8125rem;color:var(--text-muted);">Category:</span>
			<select
				bind:value={selectedCategory}
				style="padding:0.625rem 0.875rem;background:var(--surface);border:1px solid var(--border);border-radius:0.5rem;color:var(--text-primary);font-size:0.875rem;cursor:pointer;"
			>
				{#each categories as cat (cat)}
					<option value={cat}>{cat}</option>
				{/each}
			</select>
		</div>
	</div>

	<!-- Mistakes Cards Grid -->
	{#if filteredMistakes.length === 0}
		<div class="empty-state">
			<p style="color:var(--text-muted);font-size:0.9375rem;">
				{#if data.mistakes.length === 0}
					No mistakes recorded yet. Keeping track of mistakes helps build trading discipline.
				{:else}
					No mistakes matched your search criteria.
				{/if}
			</p>
			{#if data.mistakes.length === 0}
				<a
					href={resolve('/mistakes/new')}
					style="display:inline-block;margin-top:1rem;padding:0.5rem 1rem;background:var(--accent);color:var(--on-accent);border-radius:0.5rem;text-decoration:none;font-size:0.875rem;font-weight:600;"
				>
					Log Your First Mistake
				</a>
			{/if}
		</div>
	{:else}
		<div style="display:flex;flex-direction:column;gap:1.25rem;">
			{#each filteredMistakes as mistake (mistake.id)}
				{@const sev = severityColor(mistake.severity ?? '')}
				<div class="card" style="display:flex;flex-direction:column;gap:1rem;">
					<!-- Card Header -->
					<div
						style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;border-bottom:1px solid var(--border);padding-bottom:0.75rem;"
					>
						<div style="display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
							<span
								class="tabular-nums"
								style="font-size:0.875rem;color:var(--text-muted);font-weight:500;"
							>
								{formatDate(mistake.trade_date)}
								{#if mistake.trade_time}at {mistake.trade_time.slice(0, 5)}{/if}
							</span>

							{#if mistake.coin}
								<span
									style="padding:0.125rem 0.5rem;background:color-mix(in srgb, var(--accent) 15%, transparent);color:var(--accent);border-radius:0.25rem;font-size:0.75rem;font-weight:700;font-family:'Geist Mono',monospace;"
								>
									{mistake.coin}
								</span>
							{/if}

							<span
								style="padding:0.125rem 0.625rem;background:color-mix(in srgb, var(--text-primary) 8%, transparent);color:var(--text-primary);border-radius:0.25rem;font-size:0.75rem;font-weight:600;"
							>
								{mistake.category}
							</span>

							<span
								style="padding:0.125rem 0.5rem;background:color-mix(in srgb, {sev} 15%, transparent);color:{sev};border-radius:0.25rem;font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;"
							>
								{mistake.severity}
							</span>
						</div>

						<!-- Card Actions & Linked Trade -->
						<div style="display:flex;align-items:center;gap:0.75rem;">
							{#if mistake.trade_id}
								<a
									href={resolve('/(app)/trades/[id]', { id: mistake.trade_id })}
									style="font-size:0.8125rem;color:var(--accent);text-decoration:none;display:inline-flex;align-items:center;gap:0.25rem;"
								>
									<svg
										width="14"
										height="14"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
										<polyline points="15 3 21 3 21 9" />
										<line x1="10" y1="14" x2="21" y2="3" />
									</svg>
									View Trade
								</a>
							{/if}

							<a
								href={resolve('/(app)/mistakes/[id]', { id: mistake.id })}
								style="font-size:0.8125rem;color:var(--text-muted);text-decoration:none;padding:0.25rem 0.5rem;border-radius:0.25rem;border:1px solid var(--border);"
							>
								Edit
							</a>

							<button
								type="button"
								onclick={() => (deleteTarget = mistake)}
								style="background:none;border:none;color:var(--loss);font-size:0.8125rem;cursor:pointer;padding:0.25rem 0.5rem;"
							>
								Delete
							</button>
						</div>
					</div>

					<!-- Section: Why Trade Was Taken -->
					<div>
						<div
							class="muted-xs"
							style="text-transform:uppercase;letter-spacing:0.05em;font-weight:600;margin-bottom:0.25rem;"
						>
							Why I took the trade:
						</div>
						<p
							style="font-size:0.9375rem;color:var(--text-primary);line-height:1.5;white-space:pre-wrap;"
						>
							{mistake.why_took_trade}
						</p>
					</div>

					<!-- Section: What Mistake Was Made -->
					<div
						style="background:color-mix(in srgb, var(--loss) 6%, transparent);border:1px solid color-mix(in srgb, var(--loss) 30%, transparent);padding:0.75rem 1rem;border-radius:0.375rem;"
					>
						<div
							style="font-size:0.75rem;color:var(--loss);text-transform:uppercase;letter-spacing:0.05em;font-weight:700;margin-bottom:0.25rem;"
						>
							Mistake Details:
						</div>
						<p
							style="font-size:0.9375rem;color:var(--text-primary);line-height:1.5;white-space:pre-wrap;"
						>
							{mistake.mistake_details}
						</p>
					</div>

					<!-- Section: Lesson Learned -->
					<div
						style="background:color-mix(in srgb, var(--win) 8%, transparent);border:1px solid color-mix(in srgb, var(--win) 30%, transparent);padding:0.75rem 1rem;border-radius:0.375rem;"
					>
						<div
							style="font-size:0.75rem;color:var(--win);text-transform:uppercase;letter-spacing:0.05em;font-weight:700;margin-bottom:0.25rem;"
						>
							Lesson Learned / Rule to Follow:
						</div>
						<p
							style="font-size:0.9375rem;color:var(--text-primary);line-height:1.5;white-space:pre-wrap;font-weight:500;"
						>
							{mistake.lesson_learned}
						</p>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if deleteTarget}
	<ConfirmDialog
		title="Delete this mistake entry?"
		message={`The ${deleteTarget.category} entry from ${deleteTarget.trade_date} will be permanently deleted. This can't be undone.`}
		action="?/delete"
		fields={{ id: deleteTarget.id }}
		onclose={() => (deleteTarget = null)}
	/>
{/if}
