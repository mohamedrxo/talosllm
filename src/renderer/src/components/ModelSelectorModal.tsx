import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ModelIcon } from './ModelIcon'

type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]
type PublicCloudProvider = Awaited<ReturnType<typeof window.api.listCloudProviders>>[number]
type CloudModelInfo = Awaited<ReturnType<typeof window.api.fetchCloudModels>>[number]
type CloudProviderPreset = 'openrouter'
type SortKey = 'recency' | 'size' | 'downloaded'
type ModalTab = 'local' | 'cloud'

interface ModelSelectorModalProps {
  isOpen: boolean
  models: DownloadedModelInfo[]
  loadedModelName: string | null
  recentMap: Record<string, number>
  onClose: () => void
  onSelectModel: (modelPath: string) => void
  onSelectCloudModel: (providerId: string, modelId: string, modelName: string) => void
  onOpenLibrary: () => void
  onOpenSearch: () => void
  onSelectLocalFile: () => void
}

const OPENROUTER_KEY_PLACEHOLDER = 'sk-or-v1-...'

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const mb = bytes / (1024 * 1024)
  if (mb < 1024) return `${mb.toFixed(2)} MB`
  const gb = mb / 1024
  return `${gb.toFixed(2)} GB`
}

function formatContextLength(ctx?: number): string | null {
  if (!ctx || !Number.isFinite(ctx)) return null
  if (ctx >= 1000) return `${Math.round(ctx / 1000)}k ctx`
  return `${ctx} ctx`
}

export function ModelSelectorModal({
  isOpen,
  models,
  loadedModelName,
  recentMap,
  onClose,
  onSelectModel,
  onSelectCloudModel,
  onOpenLibrary,
  onOpenSearch,
  onSelectLocalFile
}: ModelSelectorModalProps): React.JSX.Element | null {
  const [activeTab, setActiveTab] = useState<ModalTab>('local')
  const [filter, setFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('recency')
  const [sortDesc, setSortDesc] = useState(true)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Cloud provider state
  const [providers, setProviders] = useState<PublicCloudProvider[]>([])
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null)
  const selectedProviderIdRef = useRef<string | null>(null)
  useEffect(() => {
    selectedProviderIdRef.current = selectedProviderId
  }, [selectedProviderId])
  const [cloudModels, setCloudModels] = useState<CloudModelInfo[]>([])
  const [isLoadingCloudModels, setIsLoadingCloudModels] = useState(false)
  const [cloudError, setCloudError] = useState<string | null>(null)

  // Add / Edit provider form state
  const [isEditingProvider, setIsEditingProvider] = useState(false)
  const [editingProviderId, setEditingProviderId] = useState<string | undefined>(undefined)
  const [formName, setFormName] = useState('OpenRouter')
  const [formApiKey, setFormApiKey] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [isSavingProvider, setIsSavingProvider] = useState(false)

  const loadModelsForProvider = useCallback(async (providerId: string): Promise<void> => {
    setIsLoadingCloudModels(true)
    setCloudError(null)
    try {
      const list = await window.api.fetchCloudModels(providerId)
      setCloudModels(list)
    } catch (err) {
      setCloudModels([])
      setCloudError(err instanceof Error ? err.message : 'Failed to fetch models.')
    } finally {
      setIsLoadingCloudModels(false)
    }
  }, [])

  const refreshProviders = useCallback(
    async (preferId?: string): Promise<void> => {
      try {
        const list = await window.api.listCloudProviders()
        setProviders(list)
        if (list.length === 0) {
          setSelectedProviderId(null)
          setCloudModels([])
          return
        }
        const currentSelected = selectedProviderIdRef.current
        const nextId =
          preferId && list.some((p) => p.id === preferId)
            ? preferId
            : currentSelected && list.some((p) => p.id === currentSelected)
              ? currentSelected
              : list[0].id
        setSelectedProviderId(nextId)
        await loadModelsForProvider(nextId)
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : 'Failed to load providers.')
      }
    },
    [loadModelsForProvider]
  )

  useEffect(() => {
    if (!isOpen) return
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [isOpen, activeTab])

  useEffect(() => {
    if (!isOpen || activeTab !== 'cloud') return
    let cancelled = false

    const loadInitial = async (): Promise<void> => {
      try {
        const list = await window.api.listCloudProviders()
        if (cancelled) return
        setProviders(list)
        if (list.length === 0) {
          setSelectedProviderId(null)
          setCloudModels([])
          return
        }
        const currentSelected = selectedProviderIdRef.current
        const nextId =
          currentSelected && list.some((p) => p.id === currentSelected)
            ? currentSelected
            : list[0].id
        setSelectedProviderId(nextId)
        setIsLoadingCloudModels(true)
        setCloudError(null)
        try {
          const modelsList = await window.api.fetchCloudModels(nextId)
          if (!cancelled) {
            setCloudModels(modelsList)
          }
        } catch (err) {
          if (!cancelled) {
            setCloudModels([])
            setCloudError(err instanceof Error ? err.message : 'Failed to fetch models.')
          }
        } finally {
          if (!cancelled) {
            setIsLoadingCloudModels(false)
          }
        }
      } catch (err) {
        if (!cancelled) {
          setCloudError(err instanceof Error ? err.message : 'Failed to load providers.')
        }
      }
    }

    void loadInitial()
    return () => {
      cancelled = true
    }
  }, [isOpen, activeTab])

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

  const isModelFree = useCallback((m: CloudModelInfo): boolean => {
    return (
      m.id.endsWith(':free') ||
      m.id === 'openrouter/free' ||
      /\(free\)/i.test(m.name)
    )
  }, [])

  const filteredCloudModels = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return cloudModels.filter((m) => {
      if (!isModelFree(m)) return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q)
      )
    })
  }, [cloudModels, filter, isModelFree])

  const activeListLength = activeTab === 'local' ? filteredAndSorted.length : filteredCloudModels.length
  const safeHighlightIndex =
    activeListLength === 0 ? -1 : Math.min(highlightedIndex, activeListLength - 1)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (isEditingProvider) {
          setIsEditingProvider(false)
        } else {
          onClose()
        }
      } else if (e.key === 'ArrowDown' && !isEditingProvider) {
        e.preventDefault()
        setHighlightedIndex((prev) => (activeListLength === 0 ? 0 : (prev + 1) % activeListLength))
      } else if (e.key === 'ArrowUp' && !isEditingProvider) {
        e.preventDefault()
        setHighlightedIndex((prev) =>
          activeListLength === 0 ? 0 : (prev - 1 + activeListLength) % activeListLength
        )
      } else if (e.key === 'Enter' && !isEditingProvider && safeHighlightIndex >= 0) {
        if (activeTab === 'local') {
          const target = filteredAndSorted[safeHighlightIndex]
          if (target) {
            e.preventDefault()
            onSelectModel(target.path)
          }
        } else {
          const target = filteredCloudModels[safeHighlightIndex]
          if (target) {
            e.preventDefault()
            onSelectCloudModel(target.providerId, target.id, target.name)
          }
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    isOpen,
    activeTab,
    activeListLength,
    filteredAndSorted,
    filteredCloudModels,
    safeHighlightIndex,
    isEditingProvider,
    onClose,
    onSelectModel,
    onSelectCloudModel
  ])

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

  const openAddProviderForm = (): void => {
    setEditingProviderId(undefined)
    setFormName('OpenRouter')
    setFormApiKey('')
    setShowApiKey(false)
    setCloudError(null)
    setIsEditingProvider(true)
  }

  const openEditProviderForm = (provider: PublicCloudProvider): void => {
    setEditingProviderId(provider.id)
    setFormName(provider.name)
    setFormApiKey('')
    setShowApiKey(false)
    setCloudError(null)
    setIsEditingProvider(true)
  }

  const handleSaveProvider = async (): Promise<void> => {
    setIsSavingProvider(true)
    setCloudError(null)
    try {
      const saved = await window.api.saveCloudProvider({
        id: editingProviderId,
        preset: 'openrouter' as CloudProviderPreset,
        name: formName,
        apiKey: formApiKey
      })
      setIsEditingProvider(false)
      await refreshProviders(saved.id)
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Failed to save API key.')
    } finally {
      setIsSavingProvider(false)
    }
  }

  const handleDeleteProvider = async (id: string): Promise<void> => {
    try {
      await window.api.deleteCloudProvider(id)
      setIsEditingProvider(false)
      await refreshProviders()
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Failed to remove provider.')
    }
  }

  const selectedProvider = providers.find((p) => p.id === selectedProviderId) ?? null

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
      <div className="w-[700px] max-w-[92vw] rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl overflow-hidden flex flex-col">
        {/* Top Bar: Tabs + Sort/Provider Controls + Close */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#1a1e25] border-b border-[#272c35]">
          <div className="inline-flex items-center rounded-lg bg-[#0f1114] border border-[#272c35] p-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('local')
                setHighlightedIndex(0)
              }}
              className={`px-2.5 py-0.5 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                activeTab === 'local'
                  ? 'bg-[#222730] text-[#eceef2]'
                  : 'text-[#8a93a2] hover:text-[#eceef2]'
              }`}
            >
              Local Models
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('cloud')
                setHighlightedIndex(0)
              }}
              className={`px-2.5 py-0.5 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                activeTab === 'cloud'
                  ? 'bg-[#222730] text-[#eceef2]'
                  : 'text-[#8a93a2] hover:text-[#eceef2]'
              }`}
            >
              OpenRouter
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {activeTab === 'local' ? (
              <div className="inline-flex items-center rounded-lg bg-[#0f1114] border border-[#272c35] p-0.5">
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
                        active
                          ? 'bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white'
                          : 'text-[#8a93a2] hover:text-[#eceef2]'
                      }`}
                    >
                      {label}
                      {active ? (sortDesc ? ' ↓' : ' ↑') : ''}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {selectedProvider && !isEditingProvider && (
                  <button
                    type="button"
                    onClick={() => openEditProviderForm(selectedProvider)}
                    className="px-2.5 py-1 rounded-md border border-[#2e3440] bg-[#15181d] text-[#b4bcc8] text-[11.5px] font-medium cursor-pointer hover:bg-[#222730] hover:text-[#eceef2] transition-colors"
                  >
                    Edit Key
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAddProviderForm()}
                  className="px-2.5 py-1 rounded-md bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-[11.5px] font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] transition-colors"
                >
                  + Add API Key
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-md bg-[#15181d] hover:bg-[#222730] text-[#8a93a2] hover:text-[#eceef2] inline-flex items-center justify-center cursor-pointer transition-colors"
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
        </div>

        {/* Filter Input */}
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-[#272c35]">
          <input
            ref={inputRef}
            type="text"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setHighlightedIndex(0)
            }}
            placeholder={
              activeTab === 'local' ? 'Type to filter local models...' : 'Filter cloud models...'
            }
            className="flex-1 bg-transparent text-[14px] text-[#eceef2] placeholder:text-[#68717f] outline-none"
          />
        </div>

        {/* Body */}
        {activeTab === 'local' ? (
          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#222730]">
            {filteredAndSorted.length === 0 ? (
              <div className="py-10 px-4 text-center text-[13px] text-[#7d8694]">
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
                        ? 'bg-[#1c2027]'
                        : isLoaded
                          ? 'bg-[#1a1f27]'
                          : 'hover:bg-[#1c2027]/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isLoaded ? 'bg-emerald-400' : 'bg-transparent'
                        }`}
                        title={isLoaded ? 'Currently loaded' : undefined}
                        aria-hidden={!isLoaded}
                      />
                      <ModelIcon modelId={model.name} size={30} />
                      <span
                        className="text-[13.5px] font-medium text-[#eceef2] truncate"
                        title={model.name}
                      >
                        {model.displayName}
                      </span>
                      {model.quantization && (
                        <span className="px-1.5 py-0.5 rounded bg-[#0f1114] border border-[#2e3440] text-[#b4bcc8] text-[10.5px] font-mono shrink-0">
                          {model.quantization}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-[#7d8694] font-mono truncate text-center">
                      {model.publisher}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="px-1.5 py-0.5 rounded bg-[#0f1114] border border-[#2e3440] text-[#b4bcc8] text-[10.5px] font-mono">
                        {model.arch}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#a855f7]/15 border border-[#a855f7]/40 text-[#c084fc] text-[10.5px] font-mono font-semibold tracking-wide">
                        GGUF
                      </span>
                      <span className="text-xs text-[#b4bcc8] font-mono tabular-nums w-[74px] text-right">
                        {formatSize(model.sizeBytes)}
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        ) : (
          <div className="flex flex-col">
            {/* Provider pills */}
            {providers.length > 0 && !isEditingProvider && (
              <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-[#222730] bg-[#12151a]">
                <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
                  {providers.map((p) => {
                    const active = p.id === selectedProviderId
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedProviderId(p.id)
                          setHighlightedIndex(0)
                          void loadModelsForProvider(p.id)
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors border ${
                          active
                            ? 'bg-[#222730] border-[#a855f7]/60 text-[#eceef2]'
                            : 'bg-[#15181d] border-[#272c35] text-[#8a93a2] hover:text-[#eceef2]'
                        }`}
                      >
                        {p.name}
                        <span className="ml-1.5 text-[10px] text-[#7d8694] font-mono">
                          {p.maskedKey}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Add/Edit OpenRouter Key Form */}
            {isEditingProvider ? (
              <div className="p-4 flex flex-col gap-3 bg-[#15181d]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#eceef2]">
                    {editingProviderId ? 'Edit OpenRouter Key' : 'Connect OpenRouter'}
                  </span>
                  <span className="text-[11px] font-mono text-[#7d8694]">
                    openrouter.ai/api/v1
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-[#8a93a2]">Label</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="OpenRouter"
                    className="px-2.5 py-1.5 rounded-md bg-[#0f1114] border border-[#272c35] focus:border-[#3e4656] text-xs text-[#eceef2] outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-[#8a93a2]">
                    OpenRouter API Key{' '}
                    {editingProviderId && (
                      <span className="text-[#68717f]">(leave blank to keep existing key)</span>
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={formApiKey}
                      onChange={(e) => setFormApiKey(e.target.value)}
                      placeholder={OPENROUTER_KEY_PLACEHOLDER}
                      className="flex-1 px-2.5 py-1.5 rounded-md bg-[#0f1114] border border-[#272c35] focus:border-[#3e4656] text-xs text-[#eceef2] font-mono outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((prev) => !prev)}
                      className="px-2.5 py-1.5 rounded-md border border-[#2e3440] bg-[#1c2027] text-[#b4bcc8] text-xs cursor-pointer hover:text-[#eceef2]"
                    >
                      {showApiKey ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                {cloudError && (
                  <div className="px-2.5 py-1.5 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                    {cloudError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {editingProviderId ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteProvider(editingProviderId)}
                      className="px-2.5 py-1 rounded-md border border-red-500/40 bg-red-500/10 text-red-300 text-xs font-medium cursor-pointer hover:bg-red-500/20"
                    >
                      Remove
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingProvider(false)}
                      className="px-3 py-1 rounded-md border border-[#2e3440] bg-[#1c2027] text-[#b4bcc8] text-xs font-medium cursor-pointer hover:text-[#eceef2]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSavingProvider}
                      onClick={() => void handleSaveProvider()}
                      className="px-3 py-1 rounded-md bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-xs font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] disabled:opacity-50"
                    >
                      {isSavingProvider ? 'Saving...' : 'Save & Load Models'}
                    </button>
                  </div>
                </div>
              </div>
            ) : providers.length === 0 ? (
              <div className="py-10 px-6 text-center flex flex-col items-center gap-3">
                <p className="text-[13px] text-[#b4bcc8]">
                  Connect your OpenRouter API key to use cloud models (including free `:free` models
                  and paid providers).
                </p>
                <button
                  type="button"
                  onClick={() => openAddProviderForm()}
                  className="px-3.5 py-1.5 rounded-md bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-xs font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] transition-colors"
                >
                  Connect OpenRouter
                </button>
              </div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto divide-y divide-[#222730]">
                {cloudError && (
                  <div className="m-3 px-3 py-2 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                    {cloudError}
                  </div>
                )}
                {isLoadingCloudModels ? (
                  <div className="py-10 px-4 text-center text-[13px] text-[#7d8694]">
                    Fetching available models from {selectedProvider?.name ?? 'provider'}...
                  </div>
                ) : filteredCloudModels.length === 0 ? (
                  <div className="py-10 px-4 text-center text-[13px] text-[#7d8694]">
                    {cloudModels.length === 0
                      ? 'No models returned by this provider.'
                      : 'No cloud models match your filter.'}
                  </div>
                ) : (
                  filteredCloudModels.map((model, index) => {
                    const displayLabel = `${model.providerName} · ${model.name}`
                    const isLoaded = loadedModelName === displayLabel
                    const isHighlighted = index === safeHighlightIndex
                    const ctxLabel = formatContextLength(model.contextLength)

                    return (
                      <button
                        key={`${model.providerId}:${model.id}`}
                        type="button"
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onClick={() =>
                          onSelectCloudModel(model.providerId, model.id, model.name)
                        }
                        className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer transition-colors ${
                          isHighlighted
                            ? 'bg-[#1c2027]'
                            : isLoaded
                              ? 'bg-[#1a1f27]'
                              : 'hover:bg-[#1c2027]/70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isLoaded ? 'bg-emerald-400' : 'bg-transparent'
                            }`}
                            title={isLoaded ? 'Currently loaded' : undefined}
                            aria-hidden={!isLoaded}
                          />
                          <ModelIcon modelId={model.id} size={30} />
                          <div className="flex flex-col min-w-0">
                            <span className="text-[13px] font-medium text-[#eceef2] truncate">
                              {model.name}
                            </span>
                            {model.name !== model.id && (
                              <span className="text-[11px] text-[#7d8694] font-mono truncate">
                                {model.id}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {model.id === 'openrouter/free' && (
                            <span className="px-2 py-0.5 rounded bg-[#a855f7]/15 border border-[#a855f7]/45 text-[#c084fc] text-[10.5px] font-semibold">
                              Recommended
                            </span>
                          )}
                          {ctxLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-[#0f1114] border border-[#2e3440] text-[#b4bcc8] text-[10.5px] font-mono">
                              {ctxLabel}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10.5px] font-mono font-semibold">
                            FREE
                          </span>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-[#272c35] bg-[#15181d]">
          <span className="text-[11px] text-[#7d8694] hidden sm:inline min-w-0 truncate">
            ↑↓ to navigate, Enter to load, Esc to close
          </span>
          <div className="flex items-center gap-2 ml-auto shrink-0">
            <button
              type="button"
              onClick={onSelectLocalFile}
              className="px-2.5 py-1 rounded-md border border-[#2e3440] bg-[#1c2027] text-[#b4bcc8] text-xs font-medium cursor-pointer hover:bg-[#222730] hover:text-[#eceef2] transition-colors"
            >
              Browse File...
            </button>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="px-2.5 py-1 rounded-md border border-[#2e3440] bg-[#1c2027] text-[#b4bcc8] text-xs font-medium cursor-pointer hover:bg-[#222730] hover:text-[#eceef2] transition-colors"
            >
              Open Library
            </button>
            <button
              type="button"
              onClick={onOpenSearch}
              className="px-2.5 py-1 rounded-md bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-xs font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] transition-colors"
            >
              Download Models
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
