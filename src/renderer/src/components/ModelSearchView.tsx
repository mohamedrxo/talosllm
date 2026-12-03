import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import { ModelIcon } from './ModelIcon'
import { CapabilityBadge } from './CapabilityBadge'

export type HFSortOption = NonNullable<Parameters<typeof window.api.searchHFModels>[1]>
type HFModelSummary = Awaited<ReturnType<typeof window.api.searchHFModels>>[number]
type HFModelDetails = Awaited<ReturnType<typeof window.api.getHFModelDetails>>
type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]
type DownloadProgress = Parameters<Parameters<typeof window.api.onHFDownloadProgress>[0]>[0]

interface ModelSearchViewProps {
  mode: 'search' | 'library'
  sort: HFSortOption
  ramTotalBytes?: number
  isBusyLoadingModel: boolean
  onLoadModel: (modelPath: string) => Promise<void>
  onSelectLocalFile: () => Promise<void>
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** idx
  return `${value.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`
}

function formatRelativeDate(isoDate: string | null): string {
  if (!isoDate) return ''
  const diffMs = Date.now() - new Date(isoDate).getTime()
  const days = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)))
  if (days === 0) return 'Today'
  if (days === 1) return '1 day ago'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  return months === 1 ? '1 month ago' : `${months} months ago`
}

export function ModelSearchView({
  mode,
  sort,
  ramTotalBytes,
  isBusyLoadingModel,
  onLoadModel,
  onSelectLocalFile
}: ModelSearchViewProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [models, setModels] = useState<HFModelSummary[]>([])
  const [isSearching, setIsSearching] = useState(false)

  const [selectedModelId, setSelectedModelId] = useState<string | null>(null)
  const [modelDetails, setModelDetails] = useState<HFModelDetails | null>(null)
  const [isLoadingDetails, setIsLoadingDetails] = useState(false)
  const [selectedFilename, setSelectedFilename] = useState<string>('')

  const [downloadedModels, setDownloadedModels] = useState<DownloadedModelInfo[]>([])
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isQuantMenuOpen, setIsQuantMenuOpen] = useState(false)
  const [modelToDelete, setModelToDelete] = useState<DownloadedModelInfo | null>(null)
  const [libraryFilter, setLibraryFilter] = useState('')
  const [selectedLibraryPath, setSelectedLibraryPath] = useState<string | null>(null)
  const [leftPaneWidth, setLeftPaneWidth] = useState(350)
  const [isOffline, setIsOffline] = useState(!navigator.onLine)
  const [error, setError] = useState<string | null>(null)
  const hasMountedRef = useRef(false)
  const quantMenuRef = useRef<HTMLDivElement | null>(null)
  const splitContainerRef = useRef<HTMLDivElement | null>(null)
  const libraryFilterRef = useRef<HTMLInputElement | null>(null)

  const handleRequestError = (err: unknown, fallback: string): void => {
    const raw = err instanceof Error ? err.message : fallback
    const cleaned = raw
      .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '')
      .trim()

    if (
      !navigator.onLine ||
      cleaned.startsWith('OFFLINE:') ||
      /fetch failed|network|enotfound|econnrefused|etimedout|eai_again/i.test(cleaned)
    ) {
      setIsOffline(true)
      setError(null)
      return
    }

    setError(cleaned || fallback)
  }

  const refreshDownloaded = async (): Promise<void> => {
    try {
      const list = await window.api.listDownloadedModels()
      setDownloadedModels(list)
    } catch {
      // Ignore list error
    }
  }

  const selectModel = async (repoId: string): Promise<void> => {
    setSelectedModelId(repoId)
    setModelDetails(null)
    setIsLoadingDetails(true)
    setError(null)
    try {
      const details = await window.api.getHFModelDetails(repoId)
      setIsOffline(false)
      setModelDetails(details)
      const preferred =
        details.files.find((f) => f.quantization === 'Q4_K_M') ?? details.files[0] ?? null
      setSelectedFilename(preferred ? preferred.filename : '')
    } catch (err) {
      handleRequestError(err, 'Failed to load model details.')
    } finally {
      setIsLoadingDetails(false)
    }
  }

  const runSearch = async (searchQuery: string, sortBy: HFSortOption): Promise<void> => {
    setIsSearching(true)
    setError(null)
    try {
      const results = await window.api.searchHFModels(searchQuery, sortBy)
      setIsOffline(false)
      setModels(results)
      if (results.length > 0) {
        void selectModel(results[0].id)
      } else {
        setSelectedModelId(null)
        setModelDetails(null)
      }
    } catch (err) {
      handleRequestError(err, 'Failed to search Hugging Face.')
    } finally {
      setIsSearching(false)
    }
  }

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const downloaded = await window.api.listDownloadedModels()
        if (active) setDownloadedModels(downloaded)
      } catch {
        // Ignore list error
      }
    })()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const delay = hasMountedRef.current ? 350 : 0
    hasMountedRef.current = true

    const timer = window.setTimeout(() => {
      void (async () => {
        if (!navigator.onLine) {
          if (active) {
            setIsOffline(true)
            setIsSearching(false)
            setError(null)
          }
          return
        }
        setIsSearching(true)
        setError(null)
        try {
          const trimmed = query.trim()
          if (trimmed.includes('/') && !trimmed.includes(' ')) {
            const details = await window.api.getHFModelDetails(trimmed)
            if (!active) return
            setIsOffline(false)
            setSelectedModelId(details.id)
            setModelDetails(details)
            const preferred =
              details.files.find((f) => f.quantization === 'Q4_K_M') ?? details.files[0] ?? null
            setSelectedFilename(preferred ? preferred.filename : '')
          } else {
            const results = await window.api.searchHFModels(trimmed, sort)
            if (!active) return
            setIsOffline(false)
            setModels(results)
            if (results.length > 0) {
              const details = await window.api.getHFModelDetails(results[0].id)
              if (!active) return
              setSelectedModelId(results[0].id)
              setModelDetails(details)
              const preferred =
                details.files.find((f) => f.quantization === 'Q4_K_M') ?? details.files[0] ?? null
              setSelectedFilename(preferred ? preferred.filename : '')
            } else {
              setSelectedModelId(null)
              setModelDetails(null)
            }
          }
        } catch (err) {
          if (active) {
            handleRequestError(err, 'Failed to load Hugging Face models.')
          }
        } finally {
          if (active) setIsSearching(false)
        }
      })()
    }, delay)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [query, sort])

  useEffect(() => {
    const handleOnline = (): void => {
      setIsOffline(false)
      void runSearch(query, sort)
    }
    const handleOffline = (): void => {
      setIsOffline(true)
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sort])

  useEffect(() => {
    const unsubscribe = window.api.onHFDownloadProgress((progress) => {
      setDownloadProgress(progress)
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (!isQuantMenuOpen) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (quantMenuRef.current && !quantMenuRef.current.contains(e.target as Node)) {
        setIsQuantMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isQuantMenuOpen])

  useEffect(() => {
    if (mode !== 'library') return
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        libraryFilterRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mode])

  const startResizing = (e: React.MouseEvent): void => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = leftPaneWidth

    const onMouseMove = (moveEvent: MouseEvent): void => {
      const containerWidth = splitContainerRef.current?.clientWidth ?? 900
      const maxWidth = Math.max(200, containerWidth - 180)
      const nextWidth = Math.min(maxWidth, Math.max(180, startWidth + (moveEvent.clientX - startX)))
      setLeftPaneWidth(nextWidth)
    }

    const onMouseUp = (): void => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }

  const handleSearchSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = query.trim()
    if (trimmed.includes('/') && !trimmed.includes(' ')) {
      void selectModel(trimmed)
    } else {
      void runSearch(trimmed, sort)
    }
  }

  const visibleFiles = modelDetails?.files ?? []
  const selectedFile =
    visibleFiles.find((f) => f.filename === selectedFilename) ?? visibleFiles[0]

  const downloadedMap = new Map(downloadedModels.map((m) => [m.name, m]))
  const existingDownloaded = selectedFile ? downloadedMap.get(selectedFile.filename) : undefined

  const handleDownload = async (): Promise<void> => {
    if (!selectedFile || isDownloading) return
    setError(null)
    setIsDownloading(true)
    setDownloadProgress({
      filename: selectedFile.filename,
      downloadedBytes: 0,
      totalBytes: selectedFile.sizeBytes,
      percent: 0,
      bytesPerSecond: 0
    })

    try {
      await window.api.downloadHFModel(selectedFile.downloadUrl, selectedFile.filename)
      await refreshDownloaded()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Download failed.'
      if (!msg.toLowerCase().includes('abort')) {
        handleRequestError(err, 'Download failed.')
      }
    } finally {
      setIsDownloading(false)
      setDownloadProgress(null)
    }
  }

  const handleCancelDownload = async (): Promise<void> => {
    await window.api.cancelHFDownload()
  }

  const handleDeleteDownloaded = async (modelPath: string): Promise<void> => {
    setError(null)
    try {
      await window.api.deleteDownloadedModel(modelPath)
      await refreshDownloaded()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete model.')
    }
  }

  const fitsInRam =
    selectedFile && selectedFile.sizeBytes > 0 && ramTotalBytes
      ? selectedFile.sizeBytes * 1.15 <= ramTotalBytes
      : null

  const filteredLibraryModels = downloadedModels.filter((m) => {
    const q = libraryFilter.trim().toLowerCase()
    if (!q) return true
    return (
      m.name.toLowerCase().includes(q) ||
      m.displayName.toLowerCase().includes(q) ||
      m.arch.toLowerCase().includes(q) ||
      m.publisher.toLowerCase().includes(q) ||
      (m.quantization?.toLowerCase().includes(q) ?? false)
    )
  })

  if (mode === 'library') {
    return (
      <div className="flex flex-col h-full w-full bg-[#181b22]">
        <header className="flex items-center justify-between gap-3 px-4 py-3 bg-[#181b22] border-b border-[#262b36] shrink-0">
          <span className="text-sm font-semibold text-gray-100 truncate">My Models</span>

          <div className="flex items-center gap-2.5">
            <div className="relative flex items-center w-64">
              <svg
                className="absolute left-2.5 text-gray-500 pointer-events-none"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                ref={libraryFilterRef}
                type="text"
                className="w-full py-1.5 pr-3 pl-8 rounded-lg border border-[#2e323b] bg-[#1f2229] text-[#e6e8ee] text-xs outline-none focus:border-blue-500 placeholder:text-gray-500 transition-colors"
                value={libraryFilter}
                onChange={(e) => setLibraryFilter(e.target.value)}
                placeholder="Filter models... (Ctrl + F)"
              />
            </div>

            <button
              type="button"
              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium cursor-pointer hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors shrink-0"
              onClick={() => void onSelectLocalFile()}
              disabled={isBusyLoadingModel}
            >
              Select Local .gguf File
            </button>
          </div>
        </header>

        {error && (
          <div
            className="flex items-center justify-between gap-3 px-4 py-2.5 bg-red-600/15 border-b border-red-600/40 text-red-300 text-[13px] shrink-0"
            role="alert"
          >
            <span>{error}</span>
            <button
              type="button"
              className="text-red-300 text-base leading-none px-1.5 py-0.5 cursor-pointer hover:text-white"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        <div className="flex-1 overflow-auto">
          {filteredLibraryModels.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-gray-500">
              {downloadedModels.length === 0
                ? 'No models downloaded yet. Switch to Model Search in the sidebar to download a .gguf model, or click "Select Local .gguf File".'
                : 'No models match your filter.'}
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead className="sticky top-0 bg-[#181b22] border-b border-[#262b36] text-[11.5px] font-medium text-gray-400 z-10">
                <tr>
                  <th className="py-2.5 pl-4 pr-3 font-medium">Name</th>
                  <th className="py-2.5 px-3 font-medium">Quantization</th>
                  <th className="py-2.5 px-3 font-medium">Size</th>
                  <th className="py-2.5 pl-3 pr-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredLibraryModels.map((model) => {
                  const isSelected = selectedLibraryPath === model.path
                  return (
                    <tr
                      key={model.path}
                      onClick={() => setSelectedLibraryPath(model.path)}
                      onDoubleClick={() => void onLoadModel(model.path)}
                      className={`border-b border-[#222631] cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#323980]/75 text-white' : 'text-gray-200 hover:bg-[#20242d]'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-3 max-w-[360px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ModelIcon modelId={model.name} size={22} />
                          <span className="truncate font-medium" title={model.name}>
                            {model.displayName || model.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {model.quantization && (
                          <span className="inline-block px-2 py-0.5 rounded border border-indigo-400/50 bg-indigo-500/10 text-indigo-200 text-[11px] font-mono">
                            {model.quantization}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-gray-300">
                        {formatBytes(model.sizeBytes)}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            className="px-2.5 py-1 rounded-md bg-blue-600 text-white text-xs font-medium cursor-pointer hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                            disabled={isBusyLoadingModel}
                            onClick={(e) => {
                              e.stopPropagation()
                              void onLoadModel(model.path)
                            }}
                          >
                            {isBusyLoadingModel ? 'Loading...' : 'Load'}
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center justify-center p-1.5 rounded-md border border-[#343844] bg-[#242832] text-gray-300 hover:text-red-400 hover:border-red-500/40 cursor-pointer transition-colors"
                            title="Delete model"
                            aria-label="Delete model"
                            onClick={(e) => {
                              e.stopPropagation()
                              setModelToDelete(model)
                            }}
                          >
                            <svg
                              viewBox="0 0 24 24"
                              width="13"
                              height="13"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                              <path d="M10 11v6" />
                              <path d="M14 11v6" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {modelToDelete && (
          <div
            className="fixed inset-0 bg-black/70 flex items-center justify-center p-5 z-50"
            onClick={() => setModelToDelete(null)}
          >
            <div
              className="w-full max-w-[440px] p-5 rounded-xl bg-[#1c1f27] border border-[#343844] shadow-2xl flex flex-col gap-3"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
            >
              <h3 className="m-0 text-base font-semibold text-gray-100">Delete Model</h3>
              <p className="m-0 text-[13.5px] text-slate-300">
                Are you sure you want to delete this model?
              </p>
              <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#111318] border border-[#2a303d]">
                <ModelIcon modelId={modelToDelete.name} size={28} />
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[13px] font-semibold text-gray-100 break-all">
                    {modelToDelete.name}
                  </span>
                  <span className="text-[11px] text-gray-400">
                    {modelToDelete.quantization ? `${modelToDelete.quantization} · ` : ''}
                    {formatBytes(modelToDelete.sizeBytes)}
                  </span>
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-1">
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-lg border border-[#2e3442] bg-[#212631] text-gray-200 text-[13px] font-medium cursor-pointer hover:bg-[#2a303e] transition-colors"
                  onClick={() => setModelToDelete(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 transition-colors"
                  onClick={() => {
                    const targetPath = modelToDelete.path
                    setModelToDelete(null)
                    void handleDeleteDownloaded(targetPath)
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full w-full bg-[#181b22]">
      {isOffline && (
        <div
          className="flex items-center justify-between gap-3 px-4 py-2.5 bg-amber-500/15 border-b border-amber-500/40 text-amber-200 text-[13px] shrink-0"
          role="status"
        >
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="1" y1="1" x2="23" y2="23" />
              <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
              <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
              <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
              <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
              <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
              <line x1="12" y1="20" x2="12.01" y2="20" />
            </svg>
            <span>
              You are not connected to the internet. Connect to a network to search and download
              models.
            </span>
          </div>
          <button
            type="button"
            className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-100 text-xs font-semibold cursor-pointer hover:bg-amber-500/30 transition-colors"
            onClick={() => void runSearch(query, sort)}
          >
            Retry
          </button>
        </div>
      )}

      {error && (
        <div
          className="flex items-center justify-between gap-3 px-4 py-2.5 bg-red-600/15 border-b border-red-600/40 text-red-300 text-[13px] shrink-0"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            className="text-red-300 text-base leading-none px-1.5 py-0.5 cursor-pointer hover:text-white"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden" ref={splitContainerRef}>
        {/* Left pane: Search + Model List */}
        <div
          className="flex flex-col shrink-0 bg-[#16181d] min-h-0"
          style={{ width: leftPaneWidth }}
        >
          <form className="p-3 border-b border-[#262b36]" onSubmit={handleSearchSubmit}>
            <div className="relative flex items-center w-full">
              <svg
                className="absolute left-2.5 text-gray-500 pointer-events-none"
                viewBox="0 0 24 24"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="text"
                className="w-full py-2 pr-7 pl-8 rounded-lg border border-[#2e323b] bg-[#1f2229] text-[#e6e8ee] text-[13px] outline-none focus:border-blue-500 placeholder:text-gray-500 transition-colors"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models by name or author..."
              />
              {isSearching && (
                <span
                  className="absolute right-2.5 w-3 h-3 border-2 border-[#383c47] border-t-blue-400 rounded-full animate-spin"
                  title="Searching..."
                />
              )}
            </div>
          </form>

          <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1.5">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`w-full text-left px-3 py-2.5 rounded-lg border cursor-pointer flex flex-col gap-1 transition-colors ${
                  selectedModelId === m.id
                    ? 'bg-[#3b49df] border-[#5b69f5] text-white'
                    : 'bg-[#181b22] border-transparent text-[#e6e8ee] hover:border-[#3d4557]'
                }`}
                onClick={() => void selectModel(m.id)}
              >
                <div className="flex items-center gap-2.5 w-full">
                  <ModelIcon modelId={m.id} size={34} />
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="text-[13px] font-semibold truncate">{m.displayName}</span>
                      {m.tags.length > 0 && (
                        <div className="flex items-center gap-1 shrink-0">
                          {m.tags.slice(0, 3).map((tag) => (
                            <CapabilityBadge key={tag} capability={tag} compact />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between text-[11px] opacity-80">
                      <span className="truncate">{m.author}</span>
                      <span className="text-slate-300 tabular-nums shrink-0">
                        ↓ {m.downloads.toLocaleString()} · ★ {m.likes.toLocaleString()}
                        {m.lastModified ? ` · ${formatRelativeDate(m.lastModified)}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
            {!isSearching && models.length === 0 && (
              <div className="p-4 text-center text-[13px] text-gray-500">
                No matching GGUF models found.
              </div>
            )}
          </div>
        </div>

        {/* Draggable Split Resizer */}
        <div
          className="w-[5px] shrink-0 bg-[#242730] cursor-col-resize hover:bg-blue-500 active:bg-blue-500 transition-colors"
          onMouseDown={startResizing}
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize"
        />

        {/* Right pane: Model Details */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden bg-[#1b1d23]">
          {isLoadingDetails ? (
            <div className="p-4 text-center text-[13px] text-gray-500">
              Loading model details...
            </div>
          ) : !modelDetails ? (
            <div className="p-4 text-center text-[13px] text-gray-500">
              Select a model on the left to view details and download options.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <ModelIcon modelId={modelDetails.id} size={44} />
                <div>
                  <h2 className="m-0 text-xl font-bold text-gray-100">{modelDetails.displayName}</h2>
                  <span className="text-xs text-gray-400">{modelDetails.id}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#242730] border border-[#343844] text-slate-300 text-[12.5px]">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  <strong className="text-white font-semibold">
                    {modelDetails.downloads.toLocaleString()}
                  </strong>
                  <span>downloads</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#242730] border border-[#343844] text-slate-300 text-[12.5px]">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                  <strong className="text-white font-semibold">
                    {modelDetails.likes.toLocaleString()}
                  </strong>
                  <span>likes</span>
                </span>
                {modelDetails.lastModified && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#242730] border border-[#343844] text-slate-300 text-[12.5px]">
                    <span>Last updated:</span>
                    <strong className="text-white font-semibold">
                      {formatRelativeDate(modelDetails.lastModified)}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-4 px-3.5 py-2.5 rounded-lg bg-[#111318] border border-[#262b36]">
                {modelDetails.params && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-gray-500">PARAMS</span>
                    <span className="text-xs font-semibold text-gray-200">{modelDetails.params}</span>
                  </div>
                )}
                {modelDetails.architecture && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-gray-500">ARCH</span>
                    <span className="text-xs font-semibold text-gray-200">
                      {modelDetails.architecture}
                    </span>
                  </div>
                )}
                {modelDetails.contextLength && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-gray-500">CONTEXT</span>
                    <span className="text-xs font-semibold text-gray-200">
                      {modelDetails.contextLength.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-gray-500">FORMAT</span>
                  <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-blue-300 text-[10px] font-semibold tracking-wide">
                    GGUF
                  </span>
                </div>
              </div>

              {modelDetails.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-gray-500">CAPABILITIES</span>
                  {modelDetails.tags.map((tag) => (
                    <CapabilityBadge key={tag} capability={tag} />
                  ))}
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-[#111318] border border-[#2e3442] flex flex-col gap-2.5">
                <div className="text-[13px] font-semibold text-gray-200">Download Options</div>

                {visibleFiles.length === 0 ? (
                  <div className="p-4 text-center text-[13px] text-gray-500">
                    No .gguf files found in this model.
                  </div>
                ) : (
                  <>
                    <div className="relative w-full" ref={quantMenuRef}>
                      <button
                        type="button"
                        className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border border-[#2e323b] bg-gradient-to-b from-[#252830] to-[#1d1f26] text-[#e6e8ee] text-[13px] cursor-pointer hover:border-[#464c5a] disabled:opacity-55 disabled:cursor-not-allowed transition-colors"
                        disabled={isDownloading}
                        onClick={() => setIsQuantMenuOpen((prev) => !prev)}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-[#3b49df] text-white text-[10px] font-bold tracking-wide shrink-0">
                            GGUF
                          </span>
                          <span className="truncate text-gray-100 font-medium" title={selectedFile?.filename}>
                            {selectedFile?.filename}
                          </span>
                          {selectedFile?.quantization && (
                            <span className="px-1.5 py-0.5 rounded bg-[#262932] border border-[#383c47] text-slate-300 text-[11px] font-mono shrink-0">
                              {selectedFile.quantization}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-gray-400 tabular-nums">
                            {selectedFile && selectedFile.sizeBytes > 0
                              ? formatBytes(selectedFile.sizeBytes)
                              : 'Unknown'}
                          </span>
                          <span className="text-xs text-gray-400">▾</span>
                        </div>
                      </button>

                      {isQuantMenuOpen && (
                        <div className="absolute top-[calc(100%+6px)] left-0 right-0 z-40 rounded-xl bg-[#1f2229] border border-[#343844] shadow-2xl overflow-hidden">
                          <div className="px-3 py-2 text-xs font-semibold text-gray-200 border-b border-[#2b2f39] bg-[#242730]">
                            Choose a download option
                          </div>
                          <div className="max-h-60 overflow-y-auto p-1 flex flex-col gap-0.5">
                            {visibleFiles.map((file) => {
                              const isSelected = file.filename === selectedFile?.filename
                              const fileFits =
                                file.sizeBytes > 0 && ramTotalBytes
                                  ? file.sizeBytes * 1.15 <= ramTotalBytes
                                  : null
                              return (
                                <button
                                  key={file.filename}
                                  type="button"
                                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-md text-left text-[12.5px] cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'bg-[#2e3446] text-white'
                                      : 'text-gray-200 hover:bg-[#2a2e38]'
                                  }`}
                                  onClick={() => {
                                    setSelectedFilename(file.filename)
                                    setIsQuantMenuOpen(false)
                                  }}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-3.5 text-xs text-gray-400 shrink-0">
                                      {isSelected ? '✓' : ''}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-[#3b49df] text-white text-[10px] font-bold tracking-wide shrink-0">
                                      GGUF
                                    </span>
                                    <span className="truncate font-medium" title={file.filename}>
                                      {file.filename}
                                    </span>
                                    {file.quantization && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#262932] border border-[#383c47] text-slate-300 text-[11px] font-mono shrink-0">
                                        {file.quantization}
                                      </span>
                                    )}
                                    {fileFits !== null && (
                                      <span
                                        className={`w-2 h-2 rounded-full shrink-0 ${
                                          fileFits ? 'bg-green-500' : 'bg-amber-500'
                                        }`}
                                        title={fileFits ? 'Fits in RAM' : 'May exceed RAM'}
                                      />
                                    )}
                                  </div>
                                  <span className="text-xs text-gray-400 tabular-nums shrink-0">
                                    {file.sizeBytes > 0 ? formatBytes(file.sizeBytes) : 'Unknown'}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {downloadProgress ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex justify-between gap-3 text-xs text-gray-300">
                          <span className="font-semibold truncate">
                            Downloading {downloadProgress.filename}
                          </span>
                          <span>
                            {formatBytes(downloadProgress.downloadedBytes)}
                            {downloadProgress.totalBytes > 0
                              ? ` / ${formatBytes(downloadProgress.totalBytes)} (${downloadProgress.percent}%)`
                              : ''}
                            {downloadProgress.bytesPerSecond > 0
                              ? ` · ${formatBytes(downloadProgress.bytesPerSecond)}/s`
                              : ''}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#262b36] overflow-hidden">
                          <div
                            className="h-full bg-blue-500 transition-all duration-150"
                            style={{ width: `${downloadProgress.percent}%` }}
                          />
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 transition-colors"
                            onClick={() => void handleCancelDownload()}
                          >
                            Cancel Download
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {selectedFile?.quantization && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-blue-300 text-[10px] font-semibold tracking-wide">
                              {selectedFile.quantization}
                            </span>
                          )}
                          {fitsInRam !== null && (
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                fitsInRam
                                  ? 'bg-green-500/15 text-green-400'
                                  : 'bg-amber-500/15 text-amber-400'
                              }`}
                            >
                              {fitsInRam ? 'Fits in RAM' : 'May exceed RAM'}
                            </span>
                          )}
                        </div>

                        {existingDownloaded ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-[13px] font-medium cursor-pointer hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                              disabled={isBusyLoadingModel}
                              onClick={() => void onLoadModel(existingDownloaded.path)}
                            >
                              {isBusyLoadingModel ? 'Loading...' : 'Load Model'}
                            </button>
                            <button
                              type="button"
                              className="px-3 py-1.5 rounded-lg border border-[#2e3442] bg-[#212631] text-gray-200 text-[13px] font-medium cursor-pointer hover:bg-[#2a303e] transition-colors"
                              onClick={() => setModelToDelete(existingDownloaded)}
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-[13px] font-medium cursor-pointer hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                            disabled={!selectedFile || isDownloading}
                            onClick={() => void handleDownload()}
                          >
                            Download{' '}
                            {selectedFile && selectedFile.sizeBytes > 0
                              ? formatBytes(selectedFile.sizeBytes)
                              : ''}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-xs font-semibold tracking-wider text-gray-400">README</div>
                {modelDetails.readme ? (
                  <div className="readme-markdown px-4 py-4 rounded-lg bg-[#111318] border border-[#262b36] text-gray-300 text-[13.5px] leading-relaxed select-text break-words">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeRaw, rehypeSanitize]}
                      components={{
                        a: ({ href, children }) => (
                          <a href={href} target="_blank" rel="noreferrer">
                            {children}
                          </a>
                        )
                      }}
                    >
                      {modelDetails.readme}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="px-4 py-4 rounded-lg bg-[#111318] border border-[#262b36] text-gray-400 text-[13.5px]">
                    No README available for this model.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {modelToDelete && (
        <div
          className="fixed inset-0 bg-black/70 flex items-center justify-center p-5 z-50"
          onClick={() => setModelToDelete(null)}
        >
          <div
            className="w-full max-w-[440px] p-5 rounded-xl bg-[#1c1f27] border border-[#343844] shadow-2xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <h3 className="m-0 text-base font-semibold text-gray-100">Delete Model</h3>
            <p className="m-0 text-[13.5px] text-slate-300">
              Are you sure you want to delete this model?
            </p>
            <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#111318] border border-[#2a303d]">
              <ModelIcon modelId={modelToDelete.name} size={28} />
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[13px] font-semibold text-gray-100 break-all">
                  {modelToDelete.name}
                </span>
                <span className="text-[11px] text-gray-400">
                  {modelToDelete.quantization ? `${modelToDelete.quantization} · ` : ''}
                  {formatBytes(modelToDelete.sizeBytes)}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-1">
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg border border-[#2e3442] bg-[#212631] text-gray-200 text-[13px] font-medium cursor-pointer hover:bg-[#2a303e] transition-colors"
                onClick={() => setModelToDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 transition-colors"
                onClick={() => {
                  const targetPath = modelToDelete.path
                  setModelToDelete(null)
                  void handleDeleteDownloaded(targetPath)
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
