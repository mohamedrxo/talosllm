interface ModelIconProps {
  modelId: string
  size?: number
}

type VendorKey =
  | 'google'
  | 'meta'
  | 'qwen'
  | 'microsoft'
  | 'mistral'
  | 'deepseek'
  | 'openai'
  | 'generic'

function detectVendor(modelId: string): VendorKey {
  const lower = modelId.toLowerCase()
  if (lower.includes('gemma') || lower.includes('google')) return 'google'
  if (lower.includes('llama') || lower.includes('meta')) return 'meta'
  if (lower.includes('qwen')) return 'qwen'
  if (lower.includes('phi') || lower.includes('microsoft')) return 'microsoft'
  if (lower.includes('mistral') || lower.includes('mixtral') || lower.includes('codestral')) {
    return 'mistral'
  }
  if (lower.includes('deepseek')) return 'deepseek'
  if (lower.includes('openai') || lower.includes('gpt-oss')) return 'openai'
  return 'generic'
}

export function ModelIcon({ modelId, size = 40 }: ModelIconProps): React.JSX.Element {
  const vendor = detectVendor(modelId)

  return (
    <div
      className="inline-flex items-center justify-center rounded-lg bg-[#111318] border border-[#2a303d] shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {vendor === 'google' && (
        <svg viewBox="0 0 24 24" width={size * 0.74} height={size * 0.74}>
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
      )}

      {vendor === 'meta' && (
        <svg viewBox="0 0 24 24" width={size * 0.76} height={size * 0.76} fill="none">
          <path
            d="M6.8 6.5c-2.6 0-4.3 2.5-4.3 5.7 0 2.9 1.4 4.8 3.5 4.8 1.9 0 3.2-1.7 5.1-5.2 1.9 3.5 3.2 5.2 5.1 5.2 2.1 0 3.5-1.9 3.5-4.8 0-3.2-1.7-5.7-4.3-5.7-1.8 0-3.1 1.3-4.3 3.3-1.2-2-2.5-3.3-4.3-3.3z"
            stroke="#0082FB"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {vendor === 'qwen' && (
        <svg viewBox="0 0 24 24" width={size * 0.74} height={size * 0.74} fill="none">
          <path
            d="M12 2.5L19.8 7v10L12 21.5 4.2 17V7L12 2.5z"
            stroke="#8B5CF6"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M12 7l4.2 2.5v5L12 17l-4.2-2.5v-5L12 7z"
            fill="#8B5CF6"
            fillOpacity="0.35"
            stroke="#A78BFA"
            strokeWidth="1.4"
          />
        </svg>
      )}

      {vendor === 'microsoft' && (
        <svg viewBox="0 0 24 24" width={size * 0.68} height={size * 0.68}>
          <rect x="2" y="2" width="9" height="9" fill="#F25022" />
          <rect x="13" y="2" width="9" height="9" fill="#7FBA00" />
          <rect x="2" y="13" width="9" height="9" fill="#00A4EF" />
          <rect x="13" y="13" width="9" height="9" fill="#FFB900" />
        </svg>
      )}

      {vendor === 'mistral' && (
        <svg viewBox="0 0 24 24" width={size * 0.72} height={size * 0.72}>
          <rect x="3" y="4" width="4" height="4" fill="#F7D046" />
          <rect x="17" y="4" width="4" height="4" fill="#F7D046" />
          <rect x="3" y="8" width="8" height="4" fill="#F2A73B" />
          <rect x="13" y="8" width="8" height="4" fill="#F2A73B" />
          <rect x="3" y="12" width="18" height="4" fill="#EE792F" />
          <rect x="3" y="16" width="4" height="4" fill="#EB5829" />
          <rect x="10" y="16" width="4" height="4" fill="#EB5829" />
          <rect x="17" y="16" width="4" height="4" fill="#EB5829" />
        </svg>
      )}

      {vendor === 'deepseek' && (
        <svg viewBox="0 0 24 24" width={size * 0.74} height={size * 0.74} fill="none">
          <path
            d="M4 13c0-4.4 3.6-8 8-8 3.6 0 6.6 2.4 7.6 5.7-.9-.4-1.9-.7-3.1-.7-3.3 0-5.5 2-6.5 4.2-1 2.2-2.7 3.3-4.5 3.3-.6 0-1.1-.1-1.5-.3V13z"
            fill="#4D6BFE"
          />
          <circle cx="14.5" cy="9.5" r="1.3" fill="#ffffff" />
        </svg>
      )}

      {vendor === 'openai' && (
        <svg viewBox="0 0 24 24" width={size * 0.72} height={size * 0.72} fill="none">
          <circle cx="12" cy="12" r="8" stroke="#10A37F" strokeWidth="2" strokeDasharray="6 3" />
          <circle cx="12" cy="12" r="3" fill="#10A37F" />
        </svg>
      )}

      {vendor === 'generic' && (
        <svg viewBox="0 0 24 24" width={size * 0.72} height={size * 0.72} fill="none">
          <path
            d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3z"
            stroke="#9CA3AF"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  )
}

