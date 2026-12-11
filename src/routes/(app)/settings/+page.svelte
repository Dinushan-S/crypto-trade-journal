<script lang="ts">
	import { enhance } from '$app/forms';
	import { theme } from '$lib/stores/theme';
	import { invalidateAll } from '$app/navigation';

	let { data, form } = $props();

	let requestingSync = $state(false);
	let requestingP2p = $state(false);

	$effect(() => {
		if (!data.binance?.running && !data.binanceP2p?.running) return;
		const refresh = setInterval(() => {
			void invalidateAll().catch(() => {});
		}, 4000);
		return () => clearInterval(refresh);
	});

	let saving = $state(false);
	let saved = $state(false);

	$effect(() => {
		if (form?.success) {
			saved = true;
			setTimeout(() => {
				saved = false;
			}, 2500);
		}
	});
</script>

<svelte:head><title>Settings — Qulem-Trade</title></svelte:head>

<div class="page settings">
	<div class="page-header">
		<div>
			<h1 class="page-title">Settings</h1>
			<p class="subtitle">Account, sync and display preferences</p>
		</div>
	</div>

	<section class="card section">
		<h2 class="section-label">Appearance &amp; account</h2>
		<dl class="rows">
			<div>
				<dt>Email</dt>
				<dd>{data.user?.email ?? '—'}</dd>
			</div>
			<div>
				<dt>Theme</dt>
				<dd>
					<div class="seg">
						{#each ['dark', 'light'] as const as t (t)}
							<button
								type="button"
								class="seg-btn"
								aria-pressed={$theme === t}
								onclick={() => theme.set(t)}
							>
								{t === 'dark' ? 'Dark' : 'Light'}
							</button>
						{/each}
					</div>
				</dd>
			</div>
		</dl>
		<form method="POST" action="/logout" class="signout">
			<button type="submit" class="btn-ghost">Sign out</button>
		</form>
	</section>

	{#if data.binance}
		<section class="card section">
			<h2 class="section-label">Binance USDⓈ-M Futures</h2>
			<div aria-live="polite" class="muted-sm sync-status">
				{#if data.binance.lastSuccessAt}
					<p>
						Last synced {new Date(data.binance.lastSuccessAt)
							.toISOString()
							.replace('T', ' ')
							.slice(0, 16)} UTC
					</p>
				{:else}
					<p>Not synced yet.</p>
				{/if}
				{#if data.binance.running}<p>Sync in progress…</p>{/if}
				{#if data.binance.error}<p class="text-loss">
						{data.binance.running ? 'Previous sync error: ' : ''}{data.binance.error}
					</p>{/if}
				{#if form?.binanceError}<p class="text-loss">{form.binanceError}</p>{/if}
			</div>
			<form
				method="POST"
				action="?/syncBinance"
				use:enhance={() => {
					requestingSync = true;
					return async ({ update }) => {
						try {
							await update();
						} finally {
							requestingSync = false;
						}
					};
				}}
			>
				<button type="submit" class="btn-primary" disabled={requestingSync || data.binance.running}>
					{requestingSync || data.binance.running ? 'Syncing…' : 'Sync now'}
				</button>
			</form>
		</section>
	{:else}
		<section class="card section">
			<h2 class="section-label">Binance USDⓈ-M Futures</h2>
			<p class="muted-sm">Binance sync isn't configured for this account.</p>
			{#if form?.binanceError}<p class="form-error" role="alert">{form.binanceError}</p>{/if}
		</section>
	{/if}

	{#if data.binanceP2p}
		<section class="card section">
			<h2 class="section-label">Binance P2P Ledger</h2>
			<div aria-live="polite" class="muted-sm sync-status">
				{#if data.binanceP2p.lastSuccessAt}
					<p>
						Last synced {new Date(data.binanceP2p.lastSuccessAt)
							.toISOString()
							.replace('T', ' ')
							.slice(0, 16)} UTC
					</p>
				{:else}
					<p>Not synced yet.</p>
				{/if}
				{#if data.binanceP2p.running}<p>Sync in progress…</p>{/if}
				{#if data.binanceP2p.error}<p class="text-loss">{data.binanceP2p.error}</p>{/if}
				{#if form?.binanceP2pError}<p class="text-loss">{form.binanceP2pError}</p>{/if}
			</div>
			<form
				method="POST"
				action="?/syncBinanceP2p"
				use:enhance={() => {
					requestingP2p = true;
					return async ({ update }) => {
						try {
							await update();
						} finally {
							requestingP2p = false;
						}
					};
				}}
			>
				<button
					type="submit"
					class="btn-primary"
					disabled={requestingP2p || data.binanceP2p.running}
				>
					{requestingP2p || data.binanceP2p.running ? 'Syncing…' : 'Sync P2P now'}
				</button>
			</form>
		</section>
	{/if}

	<section class="card section">
		<h2 class="section-label">Change password</h2>
		{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
		{#if saved}<p class="form-ok" role="status">Password updated.</p>{/if}
		<form
			method="POST"
			action="?/updatePassword"
			class="stack"
			use:enhance={() => {
				saving = true;
				return async ({ update }) => {
					await update();
					saving = false;
				};
			}}
		>
			<div>
				<label for="pw" class="form-label">New password</label>
				<input
					id="pw"
					type="password"
					name="password"
					class="input"
					autocomplete="new-password"
					placeholder="At least 6 characters"
				/>
			</div>
			<div>
				<label for="pw2" class="form-label">Confirm password</label>
				<input id="pw2" type="password" name="confirm" class="input" autocomplete="new-password" />
			</div>
			<button type="submit" class="btn-primary" disabled={saving}
				>{saving ? 'Updating…' : 'Update password'}</button
			>
		</form>
	</section>

	<section class="card section">
		<h2 class="section-label">My session (Sri Lanka)</h2>
		<p class="muted-sm hint">
			Only changes how sessions are grouped; trade data is never edited. Times are UTC: the default
			04:30–12:30 UTC is 10:00–18:00 in Colombo.
		</p>
		<form
			method="POST"
			action="?/saveMySession"
			class="inline-form"
			use:enhance={() => {
				saving = true;
				return async ({ update }) => {
					await update();
					saving = false;
				};
			}}
		>
			<div>
				<label for="my_start" class="form-label">Start (UTC)</label>
				<input
					id="my_start"
					name="my_start"
					class="input time"
					value={(data as any).mySession?.start ?? '04:30'}
					pattern="\d{2}:\d{2}"
					placeholder="04:30"
				/>
			</div>
			<div>
				<label for="my_end" class="form-label">End (UTC)</label>
				<input
					id="my_end"
					name="my_end"
					class="input time"
					value={(data as any).mySession?.end ?? '12:30'}
					pattern="\d{2}:\d{2}"
					placeholder="12:30"
				/>
			</div>
			<div>
				<label for="view_tz" class="form-label">Show times in</label>
				<select id="view_tz" name="view_tz" class="input">
					<option value="utc" selected={(data as any).mySession?.tz === 'utc'}>UTC</option>
					<option value="colombo" selected={(data as any).mySession?.tz === 'colombo'}
						>Colombo (+05:30)</option
					>
				</select>
			</div>
			<button type="submit" class="btn-primary" disabled={saving}
				>{saving ? 'Saving…' : 'Save session'}</button
			>
		</form>
		{#if (form as any)?.mySessionSaved}<p class="form-ok" role="status">Session saved.</p>{/if}
	</section>

	<section class="card section">
		<h2 class="section-label">Calendar timezone</h2>
		<p class="muted-sm hint">
			How trade dates are grouped on the dashboard calendar. Binance's own calendar uses UTC.
		</p>
		<div class="seg">
			{#each [['local', 'Local (UTC+5:30)'], ['utc', 'UTC, matches Binance']] as [tz, label] (tz)}
				<form method="POST" action="?/setTimezone">
					<input type="hidden" name="tz" value={tz} />
					<button type="submit" class="seg-btn" aria-pressed={(data as any).calendarTz === tz}
						>{label}</button
					>
				</form>
			{/each}
		</div>
		{#if (form as any)?.tzUpdated}<p class="form-ok" role="status">Timezone updated.</p>{/if}
	</section>

	<p class="muted-xs about">
		Qulem-Trade 1.0.0 · SvelteKit + Convex · User ID <span class="num">{data.user?.id ?? '—'}</span>
	</p>
</div>

<style>
	.settings {
		max-width: 640px;
	}
	.section {
		margin-bottom: 1rem;
	}
	.rows {
		display: grid;
		gap: 0.75rem;
		margin-bottom: 1rem;
	}
	.rows > div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		font-size: 0.875rem;
	}
	.rows dt {
		color: var(--text-muted);
	}
	.rows dd {
		margin: 0;
		color: var(--text-primary);
		overflow-wrap: anywhere;
		text-align: right;
	}
	.signout {
		padding-top: 1rem;
		border-top: 1px solid var(--border);
	}
	.sync-status {
		display: grid;
		gap: 0.25rem;
		margin-bottom: 0.875rem;
	}
	.text-loss {
		color: var(--loss);
	}
	.hint {
		margin: -0.375rem 0 1rem;
	}
	.stack {
		display: grid;
		gap: 0.875rem;
		justify-items: start;
	}
	.stack > div {
		width: 100%;
	}
	.inline-form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.75rem;
	}
	.time {
		width: 7rem;
	}
	.seg form {
		display: contents;
	}
	.about {
		margin-top: 1.5rem;
	}
</style>
