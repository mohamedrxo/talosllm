import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import { ModelIcon } from './ModelIcon'
import { CapabilityBadge } from './CapabilityBadge'
import type { DownloadItem } from './DownloadManager'

export type HFSortOption = NonNullable<Parameters<typeof window.api.searchHFModels>[1]>
type HFModelSummary = Awaited<ReturnType<typeof window.api.searchHFModels>>['models'][number]
type HFModelDetails = Awaited<ReturnType<typeof window.api.getHFModelDetails>>
type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]

interface ModelSearchViewProps {
  mode: 'search' | 'library'
  sort: HFSortOption
  ramTotalBytes?: number
  isBusyLoadingModel: boolean
  downloads: DownloadItem[]
  libraryVersion: number
  onStartDownload: (url: string, filename: string, sizeBytes?: number) => void
  headerAction?: React.ReactNode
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
  downloads,
  libraryVersion,
  onStartDownload,
  headerAction,
  onLoadModel,
  onSelectLocalFile
}: ModelSearchViewProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [models, setModels] = useState<HFModelSummary[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const searchSeqRef = useRef(0)

  const [selectedModelId, setSelectedModelId] = useState<string | null>(null)
  const [modelDetails, setModelDetails] = useState<HFModelDetails | null>(null)
  const [isLoadingDetails, setIsLoadingDetails] = useState(false)
  const [selectedFilename, setSelectedFilename] = useState<string>('')

  const [downloadedModels, setDownloadedModels] = useState<DownloadedModelInfo[]>([])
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
    const seq = ++searchSeqRef.current
    setIsSearching(true)
    setIsLoadingMore(false)
    setNextCursor(null)
    setError(null)
    try {
      const { models: results, nextCursor: cursor } = await window.api.searchHFModels(
        searchQuery,
        sortBy
      )
      if (seq !== searchSeqRef.current) return
      setIsOffline(false)
      setModels(results)
      setNextCursor(cursor)
      if (results.length > 0) {
        void selectModel(results[0].id)
      } else {
        setSelectedModelId(null)
        setModelDetails(null)
      }
    } catch (err) {
      if (seq === searchSeqRef.current) {
        handleRequestError(err, 'Failed to search Hugging Face.')
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setIsSearching(false)
      }
    }
  }

  const loadMoreModels = async (): Promise<void> => {
    if (!nextCursor || isLoadingMore || isSearching || isOffline) return
    const seq = searchSeqRef.current
    setIsLoadingMore(true)
    try {
      const { models: more, nextCursor: cursor } = await window.api.searchHFModels(
        query.trim(),
        sort,
        nextCursor
      )
      if (seq !== searchSeqRef.current) return
      setModels((prev) => {
        const seen = new Set(prev.map((m) => m.id))
        const unique = more.filter((m) => !seen.has(m.id))
        return [...prev, ...unique]
      })
      setNextCursor(cursor)
    } catch (err) {
      if (seq === searchSeqRef.current) {
        handleRequestError(err, 'Failed to load more models.')
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setIsLoadingMore(false)
      }
    }
  }

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>): void => {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) {
      void loadMoreModels()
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
  }, [libraryVersion])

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
        const seq = ++searchSeqRef.current
        setIsSearching(true)
        setIsLoadingMore(false)
        setNextCursor(null)
        setError(null)
        try {
          const trimmed = query.trim()
          if (trimmed.includes('/') && !trimmed.includes(' ')) {
            const details = await window.api.getHFModelDetails(trimmed)
            if (!active || seq !== searchSeqRef.current) return
            setIsOffline(false)
            setSelectedModelId(details.id)
            setModelDetails(details)
            const preferred =
              details.files.find((f) => f.quantization === 'Q4_K_M') ?? details.files[0] ?? null
            setSelectedFilename(preferred ? preferred.filename : '')
          } else {
            const { models: results, nextCursor: cursor } = await window.api.searchHFModels(
              trimmed,
              sort
            )
            if (!active || seq !== searchSeqRef.current) return
            setIsOffline(false)
            setModels(results)
            setNextCursor(cursor)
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
  const currentDownload = selectedFile
    ? downloads.find((d) => d.filename === selectedFile.filename)
    : undefined

  const handleDownload = (): void => {
    if (!selectedFile) return
    setError(null)
    onStartDownload(selectedFile.downloadUrl, selectedFile.filename, selectedFile.sizeBytes)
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
      <div className="flex flex-col h-full w-full bg-[#0f1114]">
        <header className="flex items-center justify-between gap-3 px-5 py-2.5 bg-[#15181d] border-b border-[#272c35] shrink-0">
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-[#eceef2] truncate">
            My Models
          </span>

          <div className="flex items-center gap-2.5">
            <div className="relative flex items-center w-64">
              <svg
                className="absolute left-2.5 text-[#7d8694] pointer-events-none"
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
                className="w-full py-1.5 pr-3 pl-8 rounded-lg border border-[#272c35] bg-[#0f1114] text-[#eceef2] text-xs outline-none focus:border-[#3e4656] placeholder:text-[#68717f] transition-colors"
                value={libraryFilter}
                onChange={(e) => setLibraryFilter(e.target.value)}
                placeholder="Filter models... (Ctrl+F)"
              />
            </div>

            <button
              type="button"
              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-xs font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] disabled:opacity-45 disabled:cursor-not-allowed transition-colors shrink-0"
              onClick={() => void onSelectLocalFile()}
              disabled={isBusyLoadingModel}
            >
              Select Local .gguf File
            </button>
            {headerAction}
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
              <thead className="sticky top-0 bg-[#15181d] border-b border-[#272c35] text-[11.5px] font-medium text-[#7d8694] z-10">
                <tr>
                  <th className="py-2.5 pl-5 pr-3 font-medium">Name</th>
                  <th className="py-2.5 px-3 font-medium">Quantization</th>
                  <th className="py-2.5 px-3 font-medium">Size</th>
                  <th className="py-2.5 pl-3 pr-5 font-medium text-right">Actions</th>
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
                      className={`border-b border-[#1d2128] cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#1c2027] text-[#eceef2]' : 'text-[#b4bcc8] hover:bg-[#15181d]'
                      }`}
                    >
                      <td className="py-2.5 pl-5 pr-3 max-w-[360px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ModelIcon modelId={model.name} size={32} />
                          <span className="truncate font-medium text-[#eceef2]" title={model.name}>
                            {model.displayName || model.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {model.quantization && (
                          <span className="inline-block px-2 py-0.5 rounded border border-[#a855f7]/40 bg-[#a855f7]/10 text-[#c084fc] text-[11px] font-mono">
                            {model.quantization}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-[#b4bcc8]">
                        {formatBytes(model.sizeBytes)}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            className="px-2.5 py-1 rounded-md bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-xs font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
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
                            className="inline-flex items-center justify-center p-1.5 rounded-md border border-[#2e3440] bg-[#1c2027] text-[#8a93a2] hover:text-red-400 hover:border-red-500/40 cursor-pointer transition-colors"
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
                <ModelIcon modelId={modelToDelete.name} size={36} />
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
    <div className="flex flex-col h-full w-full bg-[#0f1114]">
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
          className="flex flex-col shrink-0 bg-[#15181d] min-h-0"
          style={{ width: leftPaneWidth }}
        >
          <form className="p-3 border-b border-[#272c35]" onSubmit={handleSearchSubmit}>
            <div className="relative flex items-center w-full">
              <svg
                className="absolute left-2.5 text-[#7d8694] pointer-events-none"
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
                className="w-full py-2 pr-7 pl-8 rounded-lg border border-[#272c35] bg-[#0f1114] text-[#eceef2] text-[13px] outline-none focus:border-[#3e4656] placeholder:text-[#68717f] transition-colors"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models by name or author..."
              />
              {isSearching && (
                <span
                  className="absolute right-2.5 w-3 h-3 border-2 border-[#2e3440] border-t-[#a855f7] rounded-full animate-spin"
                  title="Searching..."
                />
              )}
            </div>
          </form>

          <div
            className="flex-1 overflow-y-auto p-2 flex flex-col gap-1.5"
            onScroll={handleListScroll}
          >
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`relative w-full text-left px-3 py-2.5 rounded-lg border cursor-pointer flex flex-col gap-1 transition-colors ${
                  selectedModelId === m.id
                    ? 'bg-[#1c2027] border-[#3e4656] text-[#eceef2]'
                    : 'bg-[#0f1114] border-[#272c35]/70 text-[#b4bcc8] hover:border-[#363d49] hover:text-[#eceef2]'
                }`}
                onClick={() => void selectModel(m.id)}
              >
                <div className="flex items-center gap-2.5 w-full">
                  <ModelIcon modelId={m.id} size={40} />
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="text-[13px] font-semibold text-[#eceef2] truncate">
                        {m.displayName}
                      </span>
                      {m.tags.length > 0 && (
                        <div className="flex items-center gap-1 shrink-0">
                          {m.tags.slice(0, 3).map((tag) => (
                            <CapabilityBadge key={tag} capability={tag} compact />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between text-[11px] text-[#7d8694]">
                      <span className="truncate">{m.author}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        ↓ {m.downloads.toLocaleString()} ★ {m.likes.toLocaleString()}
                        {m.lastModified ? ` · ${formatRelativeDate(m.lastModified)}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
            {isLoadingMore && (
              <div className="py-3 flex items-center justify-center gap-2 text-[12px] text-[#7d8694]">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-[#3a4252] border-t-[#a855f7] animate-spin" />
                <span>Loading more models...</span>
              </div>
            )}
            {!isSearching && models.length === 0 && (
              <div className="p-4 text-center text-[13px] text-[#7d8694]">
                No matching GGUF models found.
              </div>
            )}
          </div>
        </div>

        {/* Draggable Split Resizer */}
        <div
          className="w-[3px] shrink-0 bg-[#1d2128] cursor-col-resize hover:bg-[#3e4656] active:bg-[#525c70] transition-colors"
          onMouseDown={startResizing}
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize"
        />

        {/* Right pane: Model Details */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden bg-[#0f1114] relative">
          {headerAction && <div className="absolute top-3 right-4 z-30">{headerAction}</div>}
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
              <div className="flex items-center gap-3 pr-12">
                <ModelIcon modelId={modelDetails.id} size={52} />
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

              <div className="flex flex-wrap gap-4 px-3.5 py-2.5 rounded-lg bg-[#15181d] border border-[#272c35]">
                {modelDetails.params && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11.5px] font-medium text-[#7d8694]">Params</span>
                    <span className="text-xs font-mono font-semibold text-[#eceef2]">
                      {modelDetails.params}
                    </span>
                  </div>
                )}
                {modelDetails.architecture && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11.5px] font-medium text-[#7d8694]">Architecture</span>
                    <span className="text-xs font-mono font-semibold text-[#eceef2]">
                      {modelDetails.architecture}
                    </span>
                  </div>
                )}
                {modelDetails.contextLength && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11.5px] font-medium text-[#7d8694]">Context</span>
                    <span className="text-xs font-mono font-semibold tabular-nums text-[#eceef2]">
                      {modelDetails.contextLength.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] font-medium text-[#7d8694]">Format</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#1c2027] border border-[#2e3440] text-[#b4bcc8] text-[10.5px] font-mono font-semibold tracking-wide">
                    GGUF
                  </span>
                </div>
              </div>

              {modelDetails.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] font-medium text-[#7d8694]">Capabilities</span>
                  {modelDetails.tags.map((tag) => (
                    <CapabilityBadge key={tag} capability={tag} />
                  ))}
                </div>
              )}

              <div className="p-4 rounded-xl bg-[#15181d] border border-[#272c35] flex flex-col gap-3">
                <div className="text-[13px] font-semibold text-[#eceef2]">Download options</div>

                {visibleFiles.length === 0 ? (
                  <div className="p-4 text-center text-[13px] text-[#7d8694]">
                    No .gguf files found in this model.
                  </div>
                ) : (
                  <>
                    <div className="relative w-full" ref={quantMenuRef}>
                      <button
                        type="button"
                        className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border border-[#2e3440] bg-[#1c2027] text-[#eceef2] text-[13px] cursor-pointer hover:border-[#3e4656] transition-colors"
                        onClick={() => setIsQuantMenuOpen((prev) => !prev)}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-[10px] font-mono font-bold tracking-wide shrink-0">
                            GGUF
                          </span>
                          <span className="truncate text-[#eceef2] font-medium" title={selectedFile?.filename}>
                            {selectedFile?.filename}
                          </span>
                          {selectedFile?.quantization && (
                            <span className="px-1.5 py-0.5 rounded bg-[#0f1114] border border-[#2e3440] text-[#b4bcc8] text-[11px] font-mono shrink-0">
                              {selectedFile.quantization}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono text-[#7d8694] tabular-nums">
                            {selectedFile && selectedFile.sizeBytes > 0
                              ? formatBytes(selectedFile.sizeBytes)
                              : 'Unknown'}
                          </span>
                          <span className="text-xs text-[#7d8694]">▾</span>
                        </div>
                      </button>

                      {isQuantMenuOpen && (
                        <div className="absolute top-[calc(100%+6px)] left-0 right-0 z-40 rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl overflow-hidden">
                          <div className="px-3 py-2 text-xs font-semibold text-[#eceef2] border-b border-[#272c35] bg-[#1c2027]">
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
                                      ? 'bg-[#1c2027] text-[#eceef2] border border-[#3e4656]'
                                      : 'text-[#b4bcc8] border border-transparent hover:bg-[#1c2027] hover:text-[#eceef2]'
                                  }`}
                                  onClick={() => {
                                    setSelectedFilename(file.filename)
                                    setIsQuantMenuOpen(false)
                                  }}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-3.5 text-xs text-[#eceef2] shrink-0">
                                      {isSelected ? '✓' : ''}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-[#1c2027] border border-[#2e3440] text-[#b4bcc8] text-[10px] font-mono font-bold tracking-wide shrink-0">
                                      GGUF
                                    </span>
                                    <span className="truncate font-medium" title={file.filename}>
                                      {file.filename}
                                    </span>
                                    {file.quantization && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#0f1114] border border-[#2e3440] text-[#b4bcc8] text-[11px] font-mono shrink-0">
                                        {file.quantization}
                                      </span>
                                    )}
                                    {fileFits !== null && (
                                      <span
                                        className={`w-2 h-2 rounded-full shrink-0 ${
                                          fileFits ? 'bg-emerald-400' : 'bg-amber-400'
                                        }`}
                                        title={fileFits ? 'Fits in RAM' : 'May exceed RAM'}
                                      />
                                    )}
                                  </div>
                                  <span className="text-xs font-mono text-[#7d8694] tabular-nums shrink-0">
                                    {file.sizeBytes > 0 ? formatBytes(file.sizeBytes) : 'Unknown'}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {selectedFile?.quantization && (
                          <span className="px-1.5 py-0.5 rounded bg-[#1c2027] border border-[#2e3440] text-[#b4bcc8] text-[10.5px] font-mono font-semibold tracking-wide">
                            {selectedFile.quantization}
                          </span>
                        )}
                        {fitsInRam !== null && (
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              fitsInRam
                                ? 'bg-emerald-500/15 text-emerald-400'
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
                            className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-[13px] font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                            disabled={isBusyLoadingModel}
                            onClick={() => void onLoadModel(existingDownloaded.path)}
                          >
                            {isBusyLoadingModel ? 'Loading...' : 'Load Model'}
                          </button>
                          <button
                            type="button"
                            className="px-3 py-1.5 rounded-lg border border-[#2e3440] bg-[#1c2027] text-[#eceef2] text-[13px] font-medium cursor-pointer hover:bg-[#222730] transition-colors"
                            onClick={() => setModelToDelete(existingDownloaded)}
                          >
                            Delete
                          </button>
                        </div>
                      ) : currentDownload &&
                        (currentDownload.status === 'downloading' ||
                          currentDownload.status === 'paused') ? (
                        <button
                          type="button"
                          disabled
                          className="px-3.5 py-1.5 rounded-lg bg-[#1c2027] border border-[#2e3440] text-[#b4bcc8] text-[13px] font-medium cursor-default"
                        >
                          {currentDownload.status === 'paused'
                            ? `Paused (${currentDownload.percent}%)`
                            : `Downloading (${currentDownload.percent}%)`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-[13px] font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                          disabled={!selectedFile}
                          onClick={handleDownload}
                        >
                          Download{' '}
                          {selectedFile && selectedFile.sizeBytes > 0
                            ? formatBytes(selectedFile.sizeBytes)
                            : ''}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-xs font-medium text-[#7d8694]">Model card</div>
                {modelDetails.readme ? (
                  <div className="readme-markdown px-5 py-4 rounded-xl bg-[#15181d] border border-[#272c35] text-[#b4bcc8] text-[13.5px] leading-relaxed select-text break-words">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeRaw, rehypeSanitize]}
                      components={{
                        a: ({ href, children }) => (
                          <a href={href} target="_blank" rel="noreferrer">
                            {children}
                          </a>
                        ),
                        img: () => null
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
              <ModelIcon modelId={modelToDelete.name} size={36} />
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
