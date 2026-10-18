<script lang="ts">
  import { dayLabel } from '../lib/format.ts';

  /** Events per UTC day, oldest first. `firstDay` is the UTC day number of the first bar. */
  let {
    series,
    firstDay,
    height = 30,
    axis = false,
    label = 'events per day',
  }: { series: number[]; firstDay: number; height?: number; axis?: boolean; label?: string } = $props();

  let max = $derived(Math.max(1, ...series));
  let total = $derived(series.reduce((a, b) => a + b, 0));
  let width = $derived(100 / Math.max(1, series.length));
</script>

<figure class="chart" class:axis>
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" style:height="{height}px" role="img" aria-label="{total} {label}, last {series.length} days">
    {#each series as value, i (i)}
      {@const h = value === 0 ? 2 : Math.max(8, Math.round((value / max) * 100))}
      <rect x={i * width + width * 0.14} y={100 - h} width={width * 0.72} height={h} rx="1" class:zero={value === 0}>
        <title>{dayLabel(firstDay + i)}: {value} {value === 1 ? 'event' : 'events'}</title>
      </rect>
    {/each}
  </svg>
  {#if axis}
    <figcaption><span>{dayLabel(firstDay)}</span><span>today</span></figcaption>
  {/if}
</figure>

<style lang="scss">
  .chart {
    margin: 0;
    width: 100%;
  }

  svg {
    display: block;
    width: 100%;
  }

  rect {
    fill: var(--cobalt);

    &.zero {
      fill: var(--line);
    }
  }

  figcaption {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--muted);
    margin-top: 4px;
  }
</style>
