<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	// Seeded once from the last action result.
	let mode = $state<'login' | 'signup'>(
		untrack(() => (form?.flow === 'signUp' ? 'signup' : 'login'))
	);
	let email = $state(untrack(() => form?.email ?? ''));
	let password = $state('');
	let loading = $state(false);
</script>

<svelte:head><title>Qulem-Trade — Login</title></svelte:head>

<main class="login">
	<div class="login-col">
		<div class="brand">
			<svg
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="var(--accent)"
				stroke-width="2.5"
				aria-hidden="true"
			>
				<polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
				<polyline points="16 7 22 7 22 13" />
			</svg>
			<h1 class="page-title">Qulem-Trade</h1>
		</div>
		<p class="subtitle brand-sub">Your trading journal</p>

		<form
			method="POST"
			class="card-lg"
			use:enhance={() => {
				loading = true;
				return async ({ update }) => {
					await update({ reset: false });
					loading = false;
				};
			}}
		>
			<input type="hidden" name="flow" value={mode} />

			<div class="seg mode">
				{#each [['login', 'Sign in'], ['signup', 'Sign up']] as [key, label] (key)}
					<button
						type="button"
						class="seg-btn"
						aria-pressed={mode === key}
						onclick={() => (mode = key as 'login' | 'signup')}
					>
						{label}
					</button>
				{/each}
			</div>

			{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

			<div class="field">
				<label for="email" class="form-label">Email</label>
				<input
					id="email"
					name="email"
					type="email"
					autocomplete="email"
					class="input"
					bind:value={email}
					placeholder="you@example.com"
				/>
			</div>

			<div class="field">
				<label for="password" class="form-label">Password</label>
				<input
					id="password"
					name="password"
					type="password"
					class="input"
					autocomplete={mode === 'signup' ? 'new-password' : 'current-password'}
					bind:value={password}
					placeholder={mode === 'signup' ? 'At least 8 characters' : ''}
				/>
			</div>

			<button type="submit" class="btn-primary submit" disabled={loading || !email || !password}>
				{#if loading}
					{mode === 'signup' ? 'Creating account…' : 'Signing in…'}
				{:else}
					{mode === 'signup' ? 'Create account' : 'Sign in'}
				{/if}
			</button>
		</form>
	</div>
</main>

<style>
	.login {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: 1rem;
	}
	.login-col {
		width: min(400px, 100%);
	}
	.brand {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}
	.brand-sub {
		text-align: center;
		margin-bottom: 1.75rem;
	}
	.mode {
		display: flex;
		margin-bottom: 1.5rem;
	}
	.mode .seg-btn {
		flex: 1;
	}
	.field {
		margin-bottom: 1rem;
	}
	.field:last-of-type {
		margin-bottom: 1.5rem;
	}
	.submit {
		width: 100%;
		padding: 0.75rem;
	}
</style>
