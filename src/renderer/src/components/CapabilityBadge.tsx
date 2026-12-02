interface CapabilityBadgeProps {
  capability: string
  compact?: boolean
}

interface CapabilityMeta {
  label: string
  classes: string
}

const CAPABILITY_META: Record<string, CapabilityMeta> = {
  vision: {
    label: 'Vision',
    classes: 'bg-yellow-500/15 border-yellow-500/45 text-yellow-400'
  },
  'tool-use': {
    label: 'Tool Use',
    classes: 'bg-blue-500/15 border-blue-500/45 text-blue-400'
  },
  reasoning: {
    label: 'Reasoning',
    classes: 'bg-green-500/15 border-green-500/45 text-green-400'
  },
  code: {
    label: 'Code',
    classes: 'bg-purple-500/15 border-purple-500/45 text-purple-400'
  },
  math: {
    label: 'Math',
    classes: 'bg-rose-500/15 border-rose-500/45 text-rose-400'
  },
  multilingual: {
    label: 'Multilingual',
    classes: 'bg-cyan-500/15 border-cyan-500/45 text-cyan-400'
  },
  conversational: {
    label: 'Chat',
    classes: 'bg-teal-500/15 border-teal-500/45 text-teal-400'
  }
}

function CapabilityIcon({ capability }: { capability: string }): React.JSX.Element {
  switch (capability) {
    case 'vision':
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      )
    case 'tool-use':
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      )
    case 'reasoning':
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z" />
          <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z" />
        </svg>
      )
    case 'code':
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
        </svg>
      )
    case 'math':
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M18 4H6l6 8-6 8h12" />
        </svg>
      )
    case 'multilingual':
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="12" cy="12" r="10" />
          <path d="M2 12h20" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      )
  }
}

export function CapabilityBadge({ capability, compact = false }: CapabilityBadgeProps): React.JSX.Element {
  const key = capability.toLowerCase()
  const meta = CAPABILITY_META[key] ?? {
    label: capability,
    classes: 'bg-teal-500/15 border-teal-500/45 text-teal-400'
  }

  return (
    <span
      className={`inline-flex items-center border font-semibold ${meta.classes} ${
        compact ? 'w-5 h-5 justify-center rounded-full p-0.5' : 'gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px]'
      }`}
      title={meta.label}
    >
      <CapabilityIcon capability={key} />
      {!compact && <span>{meta.label}</span>}
    </span>
  )
}
