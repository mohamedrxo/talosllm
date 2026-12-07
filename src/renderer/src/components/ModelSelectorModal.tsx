import { useEffect, useMemo, useRef, useState } from 'react'

type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]
type SortKey = 'recency' | 'size' | 'downloaded'

interface ModelSelectorModalProps {
  isOpen: boolean
  models: DownloadedModelInfo[]
  loadedModelName: string | null
  recentMap: Record<string, number>
  onClose: () => void
  onSelectModel: (modelPath: string) => void
  onOpenLibrary: () => void
  onOpenSearch: () => void
  onSelectLocalFile: () => void
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const mb = bytes / (1024 * 1024)
  if (mb < 1024) return `${mb.toFixed(2)} MB`
  const gb = mb / 1024
  return `${gb.toFixed(2)} GB`
}

export function ModelSelectorModal({
  isOpen,
  models,
  loadedModelName,
  recentMap,
  onClose,
  onSelectModel,
  onOpenLibrary,
  onOpenSearch,
  onSelectLocalFile
}: ModelSelectorModalProps): React.JSX.Element | null {
  const [filter, setFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('recency')
  const [sortDesc, setSortDesc] = useState(true)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [isOpen])

  const filteredAndSorted = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const filtered = q
      ? models.filter((m) => {
          return (
            m.displayName.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            m.publisher.toLowerCase().includes(q) ||
            m.arch.toLowerCase().includes(q) ||
            (m.quantization?.toLowerCase().includes(q) ?? false)
          )
        })
      : models

    const sorted = [...filtered].sort((a, b) => {
      let diff: number
      if (sortBy === 'recency') {
        const ra = recentMap[a.path] ?? 0
        const rb = recentMap[b.path] ?? 0
        diff = ra !== rb ? ra - rb : new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime()
      } else if (sortBy === 'size') {
        diff = a.sizeBytes - b.sizeBytes
      } else {
        diff = new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime()
      }
      return sortDesc ? -diff : diff
    })

    return sorted
  }, [models, filter, sortBy, sortDesc, recentMap])

  const safeHighlightIndex =
    filteredAndSorted.length === 0 ? -1 : Math.min(highlightedIndex, filteredAndSorted.length - 1)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedIndex((prev) =>
          filteredAndSorted.length === 0 ? 0 : (prev + 1) % filteredAndSorted.length
        )
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedIndex((prev) =>
          filteredAndSorted.length === 0
            ? 0
            : (prev - 1 + filteredAndSorted.length) % filteredAndSorted.length
        )
      } else if (e.key === 'Enter' && safeHighlightIndex >= 0) {
        e.preventDefault()
        const target = filteredAndSorted[safeHighlightIndex]
        if (target) onSelectModel(target.path)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, filteredAndSorted, safeHighlightIndex, onClose, onSelectModel])

  if (!isOpen) return null

  const handleSortClick = (key: SortKey): void => {
    if (sortBy === key) {
      setSortDesc((prev) => !prev)
    } else {
      setSortBy(key)
      setSortDesc(true)
    }
    setHighlightedIndex(0)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] bg-black/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Select a model"
    >
      <div className="w-[680px] max-w-[92vw] rounded-xl bg-[#1f2229] border border-[#343844] shadow-2xl overflow-hidden flex flex-col">
        {/* Top Filter Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#2b2f39]">
          <input
            ref={inputRef}
            type="text"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setHighlightedIndex(0)
            }}
            placeholder="Type to filter models..."
            className="flex-1 bg-transparent text-[14px] text-gray-100 placeholder:text-gray-500 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md bg-[#2a2e38] hover:bg-[#343946] text-gray-300 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
            aria-label="Close model selector"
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

        {/* Subheader: Your Models + Sort Pills */}
        <div className="flex items-center justify-between gap-3 px-4 py-2 bg-[#1a1d24] border-b border-[#2b2f39]">
          <span className="text-xs font-medium text-gray-300">Your Models</span>

          <div className="inline-flex items-center rounded-lg bg-[#14161b] border border-[#2a2e38] p-0.5">
            {(
              [
                ['recency', 'Recency'],
                ['size', 'Size'],
                ['downloaded', 'Downloaded']
              ] as const
            ).map(([key, label]) => {
              const active = sortBy === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSortClick(key)}
                  className={`px-2.5 py-0.5 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                    active ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-200'
                  }`}
                >
                  {label}
                  {active ? (sortDesc ? ' ↓' : ' ↑') : ''}
                </button>
              )
            })}
          </div>
        </div>

        {/* Models List */}
        <div className="max-h-[340px] overflow-y-auto divide-y divide-[#262a34]">
          {filteredAndSorted.length === 0 ? (
            <div className="py-10 px-4 text-center text-[13px] text-gray-400">
              {models.length === 0
                ? 'No downloaded models in your Library yet.'
                : 'No models match your filter.'}
            </div>
          ) : (
            filteredAndSorted.map((model, index) => {
              const isLoaded = loadedModelName === model.name
              const isHighlighted = index === safeHighlightIndex
              return (
                <button
                  key={model.path}
                  type="button"
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onClick={() => onSelectModel(model.path)}
                  className={`w-full grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'bg-[#2a2f3d]'
                      : isLoaded
                        ? 'bg-[#232836]'
                        : 'hover:bg-[#252934]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isLoaded && (
                      <span
                        className="w-2 h-2 rounded-full bg-green-500 shrink-0"
                        title="Currently loaded"
                      />
                    )}
                    <span className="text-[13.5px] font-medium text-gray-100 truncate" title={model.name}>
                      {model.displayName}
                    </span>
                    {model.quantization && (
                      <span className="px-1.5 py-0.5 rounded bg-[#262932] border border-[#383c47] text-gray-300 text-[10.5px] font-mono shrink-0">
                        {model.quantization}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-gray-400 font-mono truncate text-center">
                    {model.publisher}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded bg-[#22252e] border border-[#383c47] text-gray-300 text-[10.5px] font-mono">
                      {model.arch}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#4f46e5] text-white text-[10.5px] font-bold tracking-wide">
                      GGUF
                    </span>
                    <span className="text-xs text-gray-300 font-mono tabular-nums w-[74px] text-right">
                      {formatSize(model.sizeBytes)}
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-[#2b2f39] bg-[#191c22]">
          <span className="text-[11px] text-gray-500 hidden sm:inline">
            ↑↓ to navigate · Enter to load · Esc to close
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onSelectLocalFile}
              className="px-2.5 py-1 rounded-md border border-[#2e3442] bg-[#212631] text-gray-300 text-xs font-medium cursor-pointer hover:bg-[#2a303e] hover:text-white transition-colors"
            >
              Browse File...
            </button>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="px-2.5 py-1 rounded-md border border-[#2e3442] bg-[#212631] text-gray-300 text-xs font-medium cursor-pointer hover:bg-[#2a303e] hover:text-white transition-colors"
            >
              Open Library
            </button>
            <button
              type="button"
              onClick={onOpenSearch}
              className="px-2.5 py-1 rounded-md bg-blue-600 text-white text-xs font-medium cursor-pointer hover:bg-blue-700 transition-colors"
            >
              Download Models
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
