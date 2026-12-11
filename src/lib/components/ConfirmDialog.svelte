<script lang="ts">
	import { enhance } from '$app/forms';
	import Modal from './Modal.svelte';

	let {
		title,
		message,
		action,
		fields = {},
		confirmLabel = 'Delete',
		onclose
	}: {
		title: string;
		message: string;
		action: string;
		fields?: Record<string, string>;
		confirmLabel?: string;
		onclose: () => void;
	} = $props();

	let busy = $state(false);
	let error = $state('');
</script>

<Modal {onclose} label={title}>
	<h2 class="dialog-title">{title}</h2>
	<p class="dialog-body">{message}</p>
	{#if error}<p class="form-error" role="alert">{error}</p>{/if}
	<form
		method="POST"
		{action}
		class="dialog-actions"
		use:enhance={() => {
			busy = true;
			return async ({ result, update }) => {
				busy = false;
				if (result.type === 'failure') {
					error = String(result.data?.error ?? 'Could not delete. Try again.');
					return;
				}
				onclose();
				await update();
			};
		}}
	>
		{#each Object.entries(fields) as [name, value] (name)}
			<input type="hidden" {name} {value} />
		{/each}
		<button type="button" class="btn-ghost" onclick={onclose} disabled={busy} data-autofocus
			>Cancel</button
		>
		<button type="submit" class="btn-danger" disabled={busy}
			>{busy ? 'Deleting…' : confirmLabel}</button
		>
	</form>
</Modal>
