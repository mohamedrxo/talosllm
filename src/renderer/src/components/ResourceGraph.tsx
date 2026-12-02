interface ResourceGraphProps {
  label: string
  valueText: string
  history: number[]
  color: string
  highThreshold?: number
}

export function ResourceGraph({
  label,
  valueText,
  history,
  color,
  highThreshold = 85
}: ResourceGraphProps): React.JSX.Element {
  const width = 180
  const height = 38
  const maxPoints = 30
  const latest = history.length > 0 ? history[history.length - 1] : 0
  const strokeColor = latest >= highThreshold ? '#f59e0b' : color

  // Pad left with first value (or 0) if fewer than 2 points so the line renders cleanly
  const pointsData = history.length >= 2 ? history : [latest, latest]
  const stepX = width / Math.max(1, maxPoints - 1)

  const coords = pointsData.map((val, idx) => {
    const clamped = Math.min(100, Math.max(0, val))
    const x = idx * stepX
    const y = height - (clamped / 100) * (height - 4) - 2
    return { x, y }
  })

  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ')

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`
      : ''

  const gradientId = `grad-${label.toLowerCase().replace(/[^a-z0-9]/g, '')}`

  return (
    <div className="resource-graph-card">
      <div className="resource-graph-header">
        <span className="resource-graph-label">{label}</span>
        <span className={`resource-graph-value ${latest >= highThreshold ? 'high' : ''}`}>
          {valueText}
        </span>
      </div>
      <svg
        className="resource-graph-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        aria-label={`${label} usage over time`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} className="resource-grid-line" />
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
        {linePath && (
          <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="1.75" strokeLinejoin="round" />
        )}
      </svg>
    </div>
  )
}

