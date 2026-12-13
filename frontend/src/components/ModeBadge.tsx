export type DataMode =
  | 'live'
  | 'historical'
  | 'modeled'
  | 'published_aggregate'
  | 'context'
  | 'planned'
  | 'simulated'
  | 'simulated_benchmark'
  | 'research'
  | 'opt_in'
  | 'archive'
  | 'catalog_only'

const META: Record<string, { label: string; cls: string }> = {
  live: { label: 'LIVE', cls: 'mode-live' },
  historical: { label: 'HISTORICAL', cls: 'mode-historical' },
  modeled: { label: 'MODELED', cls: 'mode-modeled' },
  published_aggregate: { label: 'PUBLISHED AGGREGATE', cls: 'mode-aggregate' },
  context: { label: 'WILDFIRE CONTEXT', cls: 'mode-context' },
  planned: { label: 'PLANNED · HARDWARE PENDING', cls: 'mode-planned' },
  simulated: { label: 'SIMULATED', cls: 'mode-simulated' },
  simulated_benchmark: { label: 'SYNTHETIC BENCHMARK', cls: 'mode-simulated' },
  research: { label: 'RESEARCH PIPELINE', cls: 'mode-planned' },
  opt_in: { label: 'OPT-IN GATEWAY', cls: 'mode-planned' },
  archive: { label: 'EXTERNAL ARCHIVE', cls: 'mode-aggregate' },
  catalog_only: { label: 'CATALOG ONLY', cls: 'mode-aggregate' },
}

export function ModeBadge({
  mode,
  label,
}: {
  mode: DataMode | string
  label?: string
}) {
  const info = META[mode.toLowerCase()] || {
    label: mode.toUpperCase(),
    cls: 'mode-aggregate',
  }
  return <span className={`mode-badge ${info.cls}`}>{label || info.label}</span>
}
