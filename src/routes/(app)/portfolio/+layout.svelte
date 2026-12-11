<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/stores';
	let { children } = $props();
	const tabs = [
		{ href: '/portfolio', label: 'Futures' },
		{ href: '/portfolio/spot', label: 'Spot' }
	] as const;
	const isActive = (href: (typeof tabs)[number]['href']) =>
		$page.url.pathname.replace(/\/$/, '') === resolve(href);
</script>

<div class="page" style="max-width:1100px;">
	<div class="page-header">
		<h1 class="page-title">Portfolio</h1>
		<nav
			style="display:flex;gap:0.25rem;background:var(--bg);border:1px solid var(--border);border-radius:0.5rem;padding:0.2rem;"
		>
			{#each tabs as tab (tab.href)}
				{@const active = isActive(tab.href)}
				<a
					href={resolve(tab.href)}
					aria-current={active ? 'page' : undefined}
					style="padding:0.375rem 0.875rem;border-radius:0.375rem;font-size:0.8125rem;text-decoration:none;
            background:{active ? 'var(--surface)' : 'transparent'};color:{active
						? 'var(--text-primary)'
						: 'var(--text-muted)'};font-weight:{active ? 600 : 400};"
				>
					{tab.label}
				</a>
			{/each}
		</nav>
	</div>
	{@render children()}
</div>
