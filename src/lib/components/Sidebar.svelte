<script lang="ts">
	import { page } from '$app/stores';
	import { resolve } from '$app/paths';
	import ThemeToggle from './ThemeToggle.svelte';

	import { browser } from '$app/environment';

	// Icon rail by default; click the logo to show labels. Remembered per browser.
	let expanded = $state(browser && localStorage.getItem('sidebar') === 'expanded');
	$effect(() => localStorage.setItem('sidebar', expanded ? 'expanded' : 'rail'));

	// Phone tab bar shows the first PRIMARY items; the rest live under "More".
	const PRIMARY = 4;
	let more = $state<HTMLElement>();

	const S = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"';
	const navItems = [
		{
			href: '/',
			label: 'Dashboard',
			icon: `<svg ${S}><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`
		},
		{
			href: '/trades',
			label: 'Trades',
			icon: `<svg ${S}><path d="M3 17l6-6 4 4 8-8M15 7h6v6"/></svg>`
		},
		{
			href: '/ledger',
			label: 'Ledger',
			icon: `<svg ${S}><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14h2"/></svg>`
		},
		{
			href: '/portfolio',
			label: 'Portfolio',
			icon: `<svg ${S}><path d="M12 3v9l7 5A9 9 0 1 1 12 3z"/></svg>`
		},
		{
			href: '/liquidations',
			label: 'Liquidations',
			icon: `<svg ${S}><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/></svg>`
		},
		{
			href: '/sessions',
			label: 'Sessions',
			icon: `<svg ${S}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>`
		},
		{
			href: '/mistakes',
			label: 'Mistakes',
			icon: `<svg ${S}><path d="M12 3l9 16H3z M12 10v4M12 17h.01"/></svg>`
		},
		{
			href: '/settings',
			label: 'Settings',
			icon: `<svg ${S}><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>`
		}
	] as const;

	function isActive(href: string) {
		if (href === '/') return $page.url.pathname === '/';
		return $page.url.pathname.startsWith(href);
	}
</script>

<aside class:expanded>
	<button
		type="button"
		class="logo"
		onclick={() => (expanded = !expanded)}
		title={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
		aria-expanded={expanded}
	>
		<span class="mark">
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.5"
				><polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline
					points="16 7 22 7 22 13"
				/></svg
			>
		</span>
		{#if expanded}<span class="name">Qulem-Trade</span>{/if}
	</button>

	<nav aria-label="Main">
		{#each navItems as item, i (item.href)}
			<a
				href={resolve(item.href)}
				class:secondary={i >= PRIMARY}
				class:cur={isActive(item.href)}
				aria-current={isActive(item.href) ? 'page' : undefined}
				title={expanded ? undefined : item.label}
			>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				<span class="ico">{@html item.icon}</span>
				<span class="lbl">{item.label}</span>
			</a>
		{/each}
		<button
			type="button"
			class="more-btn"
			popovertarget="more-sheet"
			class:cur={navItems.slice(PRIMARY).some((i) => isActive(i.href))}
		>
			<span class="ico"
				><svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					aria-hidden="true"
					><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle
						cx="19"
						cy="12"
						r="1.2"
					/></svg
				></span
			>
			<span class="lbl">More</span>
		</button>
	</nav>

	<div id="more-sheet" popover bind:this={more} class="sheet">
		{#each navItems.slice(PRIMARY) as item (item.href)}
			<a
				href={resolve(item.href)}
				aria-current={isActive(item.href) ? 'page' : undefined}
				onclick={() => more?.hidePopover()}
			>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				<span class="ico">{@html item.icon}</span>{item.label}
			</a>
		{/each}
	</div>

	<div class="foot">
		<ThemeToggle />
		<form method="POST" action="/logout">
			<button type="submit" class="out" aria-label="Sign out" title="Sign out">
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline
						points="16 17 21 12 16 7"
					/><line x1="21" y1="12" x2="9" y2="12" /></svg
				>
				{#if expanded}<span>Sign out</span>{/if}
			</button>
		</form>
	</div>
</aside>

<style>
	aside {
		width: 64px;
		position: sticky;
		top: 0;
		height: 100vh;
		background: var(--bg);
		border-right: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 18px 0;
		gap: 6px;
		flex-shrink: 0;
		z-index: 5;
		transition: width 0.2s ease;
	}
	aside.expanded {
		width: 220px;
		align-items: stretch;
		padding: 18px 12px;
	}
	.logo {
		display: flex;
		align-items: center;
		gap: 10px;
		border: 0;
		background: none;
		cursor: pointer;
		padding: 0;
		margin-bottom: 12px;
		color: var(--text-primary);
	}
	.mark {
		width: 36px;
		height: 36px;
		border-radius: 10px;
		background: var(--accent);
		color: var(--on-accent);
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}
	.name {
		font:
			600 14px 'Geist Mono',
			monospace;
		white-space: nowrap;
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1;
		align-items: inherit;
	}
	nav a,
	.out {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 40px;
		height: 40px;
		padding: 0 10px;
		border-radius: 10px;
		color: var(--text-muted);
		text-decoration: none;
		font-size: 14px;
		white-space: nowrap;
		border: 0;
		background: none;
		cursor: pointer;
	}
	nav a:hover,
	.out:hover {
		color: var(--text-primary);
	}
	nav a.cur {
		background: var(--surface);
		color: var(--text-primary);
		box-shadow: inset 0 0 0 1px var(--border);
	}
	/* Collapsed rail: label stays as the link's accessible name, visually hidden. */
	.lbl {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	aside.expanded .lbl {
		position: static;
		width: auto;
		height: auto;
		clip-path: none;
	}
	.more-btn,
	.sheet {
		display: none;
	}
	.ico {
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}
	.ico :global(svg) {
		width: 20px;
		height: 20px;
	}
	.foot {
		display: flex;
		flex-direction: column;
		align-items: inherit;
		gap: 6px;
	}
	.foot form {
		margin: 0;
	}

	/* Phone: the rail becomes a bottom tab bar */
	@media (max-width: 900px) {
		aside,
		aside.expanded {
			position: fixed;
			top: auto;
			bottom: 0;
			left: 0;
			right: 0;
			width: auto;
			height: 60px;
			flex-direction: row;
			padding: 0 4px env(safe-area-inset-bottom);
			border-right: 0;
			border-top: 1px solid var(--border);
		}
		.logo,
		.foot {
			display: none;
		}
		nav {
			flex-direction: row;
			justify-content: space-around;
			align-items: center;
		}
		nav a.secondary {
			display: none;
		}
		nav a,
		.more-btn {
			display: flex;
			flex: 1;
			flex-direction: column;
			justify-content: center;
			gap: 2px;
			height: 52px;
			min-width: 0;
			padding: 0;
			font-size: 11px;
		}
		.more-btn {
			border: 0;
			border-radius: 10px;
			background: none;
			color: var(--text-muted);
			cursor: pointer;
		}
		.more-btn.cur {
			color: var(--text-primary);
		}
		.lbl,
		aside.expanded .lbl {
			position: static;
			width: auto;
			height: auto;
			clip-path: none;
		}
		.sheet:popover-open {
			display: grid;
			position: fixed;
			inset: auto 8px calc(68px + env(safe-area-inset-bottom)) auto;
			margin: 0;
			min-width: 200px;
			padding: 6px;
			gap: 2px;
			background: var(--surface);
			color: var(--text-primary);
			border: 1px solid var(--border);
			border-radius: 12px;
			box-shadow: 0 8px 24px rgb(0 0 0 / 0.25);
		}
		.sheet a {
			display: flex;
			align-items: center;
			gap: 12px;
			height: 44px;
			padding: 0 12px;
			border-radius: 8px;
			color: var(--text-primary);
			text-decoration: none;
			font-size: 14px;
		}
		.sheet a[aria-current='page'] {
			background: var(--bg);
		}
	}
</style>
