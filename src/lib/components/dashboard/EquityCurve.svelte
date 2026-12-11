<script lang="ts">
	type Point = { date: string; equity: number };
	let { series, range }: { series: Point[]; range: '1M' | '3M' | 'YTD' | 'All' } = $props();

	const iso = (d: Date) =>
		`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

	// Points inside the range, anchored by the equity carried in from before it.
	const pts = $derived.by(() => {
		if (range === 'All' || series.length === 0) return series;
		const now = new Date();
		const from =
			range === 'YTD'
				? new Date(now.getFullYear(), 0, 1)
				: new Date(now.getFullYear(), now.getMonth() - (range === '1M' ? 1 : 3), now.getDate());
		const cut = iso(from);
		const inside = series.filter((p) => p.date >= cut);
		const before = series.filter((p) => p.date < cut).at(-1);
		return before ? [{ date: cut, equity: before.equity }, ...inside] : inside;
	});

	const path = $derived.by(() => {
		if (pts.length === 0) return '';
		const list = pts.length === 1 ? [pts[0], { ...pts[0], date: iso(new Date()) }] : pts;
		const t = list.map((p) => new Date(p.date).getTime());
		const t0 = t[0],
			span = t.at(-1)! - t0 || 1;
		const vals = list.map((p) => p.equity);
		const lo = Math.min(...vals),
			hi = Math.max(...vals),
			h = hi - lo || 1;
		return (
			'M' +
			list
				.map(
					(p, i) =>
						`${(((t[i] - t0) / span) * 1000).toFixed(1)},${(190 - ((p.equity - lo) / h) * 170).toFixed(1)}`
				)
				.join('L')
		);
	});
</script>

<svg
	viewBox="0 0 1000 200"
	preserveAspectRatio="none"
	role="img"
	aria-label="Equity curve, {range}"
>
	<defs>
		<linearGradient id="eq-fill" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="var(--accent)" stop-opacity=".22" />
			<stop offset="1" stop-color="var(--accent)" stop-opacity="0" />
		</linearGradient>
	</defs>
	{#if path}
		<path d="{path}L1000,200L0,200Z" fill="url(#eq-fill)" />
		<path
			d={path}
			fill="none"
			stroke="var(--accent)"
			stroke-width="2"
			vector-effect="non-scaling-stroke"
		/>
	{/if}
</svg>

<style>
	svg {
		width: 100%;
		height: 200px;
		margin-top: 18px;
		display: block;
	}
	@media (max-width: 900px) {
		svg {
			height: 140px;
		}
	}
</style>
