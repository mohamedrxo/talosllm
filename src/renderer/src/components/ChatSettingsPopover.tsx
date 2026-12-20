import { useEffect, useState } from 'react'

interface ChatSettingsPopoverProps {
  temperature: number
  systemPrompt: string
  defaultTemperature: number
  defaultSystemPrompt: string
  disabled?: boolean
  onChangeTemperature: (value: number) => void
  onChangeSystemPrompt: (value: string) => void
  onResetDefaults: () => void
}

const TEMPERATURE_PRESETS = [
  { label: 'Precise', value: 0 },
  { label: 'Balanced', value: 0.7 },
  { label: 'Creative', value: 1.5 }
] as const

export function ChatSettingsPopover({
  temperature,
  systemPrompt,
  defaultTemperature,
  defaultSystemPrompt,
  disabled = false,
  onChangeTemperature,
  onChangeSystemPrompt,
  onResetDefaults
}: ChatSettingsPopoverProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false)

  const isModified =
    Math.abs(temperature - defaultTemperature) > 0.001 ||
    systemPrompt.trim() !== defaultSystemPrompt.trim()

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        disabled={disabled}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
          isOpen
            ? 'bg-[#222730] border-[#3e4656] text-[#eceef2]'
            : 'bg-[#1c2027] border-[#2e3440] text-[#b4bcc8] hover:bg-[#222730] hover:text-[#eceef2] hover:border-[#3e4656]'
        }`}
        title="System prompt & temperature"
        aria-label="System prompt and temperature settings"
        aria-expanded={isOpen}
      >
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0 text-[#8a93a2]"
        >
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </svg>
        <span className="font-mono text-[11.5px] tabular-nums">{temperature.toFixed(2)}</span>
        {isModified && <span className="w-1.5 h-1.5 rounded-full bg-[#a855f7] shrink-0" />}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] bg-black/60 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false)
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Chat parameters"
        >
          <div className="w-[560px] max-w-[92vw] rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl overflow-hidden flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#272c35]">
              <span className="text-[14px] font-medium text-[#eceef2]">Chat Parameters</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-7 h-7 rounded-md bg-[#1c2027] hover:bg-[#222730] text-[#8a93a2] hover:text-[#eceef2] inline-flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Close chat parameters"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Subheader: Temperature + Presets */}
            <div className="flex items-center justify-between gap-3 px-4 py-2 bg-[#1a1e25] border-b border-[#272c35]">
              <span className="text-xs font-medium text-[#b4bcc8]">Temperature</span>

              <div className="inline-flex items-center rounded-lg bg-[#0f1114] border border-[#272c35] p-0.5">
                {TEMPERATURE_PRESETS.map((preset) => {
                  const isActive = Math.abs(temperature - preset.value) < 0.001
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onChangeTemperature(preset.value)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white'
                          : 'text-[#8a93a2] hover:text-[#eceef2]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Body */}
            <div className="p-4 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <input
                  id="chat-temperature-slider"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={temperature}
                  onChange={(e) => onChangeTemperature(Number.parseFloat(e.target.value))}
                  aria-label="Temperature"
                  className="flex-1 h-1.5 rounded-lg bg-[#272c35] accent-[#a855f7] cursor-pointer"
                />
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.05}
                  value={temperature}
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value)
                    if (!Number.isNaN(parsed)) {
                      onChangeTemperature(Math.min(2, Math.max(0, parsed)))
                    }
                  }}
                  aria-label="Temperature value"
                  className="w-16 px-2 py-1 rounded-md bg-[#0f1114] border border-[#272c35] focus:border-[#3e4656] text-right text-xs font-mono tabular-nums text-[#eceef2] outline-none"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="chat-system-prompt"
                    className="text-xs font-medium text-[#b4bcc8]"
                  >
                    System Prompt
                  </label>
                  <span className="text-[11px] font-mono text-[#7d8694] tabular-nums">
                    {systemPrompt.length} chars
                  </span>
                </div>
                <textarea
                  id="chat-system-prompt"
                  rows={5}
                  value={systemPrompt}
                  onChange={(e) => onChangeSystemPrompt(e.target.value)}
                  placeholder="Optional instructions for how the assistant should behave..."
                  className="w-full px-3 py-2.5 rounded-lg bg-[#0f1114] border border-[#272c35] focus:border-[#3e4656] text-[13px] text-[#eceef2] leading-relaxed placeholder:text-[#68717f] outline-none resize-y min-h-[110px] max-h-[280px]"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-[#272c35] bg-[#15181d]">
              <span className="text-[11px] text-[#7d8694] hidden sm:inline min-w-0 truncate">
                Esc to close
              </span>
              <div className="flex items-center gap-2 ml-auto shrink-0">
                <button
                  type="button"
                  onClick={onResetDefaults}
                  disabled={!isModified}
                  className="h-8 px-3 inline-flex items-center justify-center whitespace-nowrap rounded-md border border-[#2e3440] bg-[#1c2027] text-[#b4bcc8] text-xs font-medium cursor-pointer hover:bg-[#222730] hover:text-[#eceef2] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="h-8 px-4 inline-flex items-center justify-center whitespace-nowrap rounded-md bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-xs font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
