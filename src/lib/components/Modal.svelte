<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		onclose,
		label,
		width = '400px',
		style = '',
		children
	}: {
		onclose: () => void;
		label: string;
		width?: string;
		style?: string;
		children: Snippet;
	} = $props();

	// Move focus into the dialog, keep Tab inside it, give it back on close.
	function trap(panel: HTMLElement) {
		const opener = document.activeElement as HTMLElement | null;
		const focusables = () => [
			...panel.querySelectorAll<HTMLElement>(
				'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])'
			)
		];
		(panel.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0] ?? panel).focus();
		const onkey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') return onclose();
			if (e.key !== 'Tab') return;
			const f = focusables();
			if (!f.length) return;
			const [first, last] = [f[0], f[f.length - 1]];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		};
		window.addEventListener('keydown', onkey);
		return { destroy: () => (window.removeEventListener('keydown', onkey), opener?.focus()) };
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && onclose()}>
	<div
		class="panel"
		role="dialog"
		aria-modal="true"
		aria-label={label}
		tabindex="-1"
		use:trap
		style:width="min({width}, 100%)"
		{style}
	>
		{@render children()}
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 100;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background: var(--overlay);
	}
	.panel {
		max-height: 90vh;
		overflow-y: auto;
		padding: 1.5rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 0.75rem;
	}
	.panel:focus {
		outline: none;
	}
</style>
