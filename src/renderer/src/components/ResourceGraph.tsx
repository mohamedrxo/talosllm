interface ResourceGraphProps {
  label: string
  valueText: string
  history: number[]
  color: string
  title?: string
  highThreshold?: number
}

export function ResourceGraph({
  label,
  valueText,
  history,
  color,
  title,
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
    <div
      className="flex flex-col gap-1.5 px-2.5 py-2 rounded-lg bg-[#0f1114] border border-[#272c35]"
      title={title}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-medium text-[#7d8694]">{label}</span>
        <span
          className={`text-[11px] font-mono font-medium tabular-nums ${
            latest >= highThreshold ? 'text-amber-400' : 'text-[#eceef2]'
          }`}
        >
          {valueText}
        </span>
      </div>
      <svg
        className="w-full h-9 block"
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
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="#222631"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  )
}

interface ResourceCircleProps {
  label: string
  percent: number
  color: string
  title?: string
  highThreshold?: number
  size?: number
  strokeWidth?: number
}

export function ResourceCircle({
  label,
  percent,
  color,
  title,
  highThreshold = 85,
  size = 40,
  strokeWidth = 3.2
}: ResourceCircleProps): React.JSX.Element {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)))
  const strokeColor = clamped >= highThreshold ? '#f59e0b' : color
  const center = size / 2
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clamped / 100)

  return (
    <div
      className="flex flex-col items-center gap-1"
      title={title ?? `${label} ${clamped}%`}
      aria-label={title ?? `${label} ${clamped}%`}
    >
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          className="-rotate-90 block"
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#222631"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
          />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center text-[10px] font-mono font-semibold tabular-nums leading-none ${
            clamped >= highThreshold ? 'text-amber-400' : 'text-[#eceef2]'
          }`}
        >
          {clamped}%
        </span>
      </div>
      <span className="text-[9px] font-medium tracking-wider uppercase leading-none text-[#7d8694]">
        {label}
      </span>
    </div>
  )
}
