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
  const [leftPaneWidth, setLeftPaneWidth] = useState(350)
  const [error, setError] = useState<string | null>(null)
  const hasMountedRef = useRef(false)
  const quantMenuRef = useRef<HTMLDivElement | null>(null)
  const splitContainerRef = useRef<HTMLDivElement | null>(null)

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
      setModelDetails(details)
      const preferred =
        details.files.find((f) => f.quantization === 'Q4_K_M') ?? details.files[0] ?? null
      setSelectedFilename(preferred ? preferred.filename : '')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model details.')
    } finally {
      setIsLoadingDetails(false)
    }
  }

  const runSearch = async (searchQuery: string, sortBy: HFSortOption): Promise<void> => {
    setIsSearching(true)
    setError(null)
    try {
      const results = await window.api.searchHFModels(searchQuery, sortBy)
      setModels(results)
      if (results.length > 0) {
        void selectModel(results[0].id)
      } else {
        setSelectedModelId(null)
        setModelDetails(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search Hugging Face.')
    } finally {
      setIsSearching(false)
    }
  }

  // Load downloaded models once on mount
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

  // Debounced search-as-you-type + re-search when sort changes
  useEffect(() => {
    let active = true
    const delay = hasMountedRef.current ? 350 : 0
    hasMountedRef.current = true

    const timer = window.setTimeout(() => {
      void (async () => {
        setIsSearching(true)
        setError(null)
        try {
          const trimmed = query.trim()
          if (trimmed.includes('/') && !trimmed.includes(' ')) {
            const details = await window.api.getHFModelDetails(trimmed)
            if (!active) return
            setSelectedModelId(details.id)
            setModelDetails(details)
            const preferred =
              details.files.find((f) => f.quantization === 'Q4_K_M') ?? details.files[0] ?? null
            setSelectedFilename(preferred ? preferred.filename : '')
          } else {
            const results = await window.api.searchHFModels(trimmed, sort)
            if (!active) return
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
            setError(err instanceof Error ? err.message : 'Failed to load Hugging Face models.')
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
        setError(msg)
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

  if (mode === 'library') {
    return (
      <div className="lms-view-container">
        <header className="top-bar">
          <span className="model-name">Library — Downloaded Models ({downloadedModels.length})</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void onSelectLocalFile()}
            disabled={isBusyLoadingModel}
          >
            Select Local .gguf File
          </button>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="error-dismiss"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        <div className="lms-downloaded-tab">
          {downloadedModels.length === 0 ? (
            <div className="hf-empty">
              No models downloaded yet. Switch to Model Search in the sidebar to download a .gguf
              model, or click &quot;Select Local .gguf File&quot;.
            </div>
          ) : (
            downloadedModels.map((model) => (
              <div key={model.path} className="hf-file-row">
                <div className="hf-file-row-left">
                  <ModelIcon modelId={model.name} size={34} />
                  <div className="hf-file-info">
                    <span className="hf-file-name">{model.name}</span>
                    <div className="hf-file-meta">
                      {model.quantization && (
                        <span className="hf-quant-badge">{model.quantization}</span>
                      )}
                      <span className="hf-file-size">{formatBytes(model.sizeBytes)}</span>
                    </div>
                  </div>
                </div>
                <div className="hf-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isBusyLoadingModel}
                    onClick={() => void onLoadModel(model.path)}
                  >
                    {isBusyLoadingModel ? 'Loading...' : 'Load'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void handleDeleteDownloaded(model.path)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="lms-view-container">
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="error-dismiss"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <div className="lms-body lms-resizable-body" ref={splitContainerRef}>
        {/* Left pane: Search + Model List */}
        <div className="lms-left" style={{ width: leftPaneWidth }}>
          <form className="lms-search-wrap" onSubmit={handleSearchSubmit}>
            <div className="lms-search-input-box">
              <svg
                className="lms-search-icon"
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
                className="lms-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models by name or author..."
              />
              {isSearching && <span className="lms-search-spinner" title="Searching..." />}
            </div>
          </form>

          <div className="lms-model-list">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`lms-model-card ${selectedModelId === m.id ? 'selected' : ''}`}
                onClick={() => void selectModel(m.id)}
              >
                <div className="lms-card-row">
                  <ModelIcon modelId={m.id} size={34} />
                  <div className="lms-card-content">
                    <div className="lms-card-top">
                      <span className="lms-card-title">{m.displayName}</span>
                      {m.tags.length > 0 && (
                        <div className="lms-card-caps">
                          {m.tags.slice(0, 3).map((tag) => (
                            <CapabilityBadge key={tag} capability={tag} compact />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="lms-card-sub">
                      <span>{m.author}</span>
                      <span className="lms-card-metrics">
                        ↓ {m.downloads.toLocaleString()} · ★ {m.likes.toLocaleString()}
                        {m.lastModified ? ` · ${formatRelativeDate(m.lastModified)}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
            {!isSearching && models.length === 0 && (
              <div className="hf-empty">No matching GGUF models found.</div>
            )}
          </div>
        </div>

        {/* Draggable Split Resizer */}
        <div
          className="lms-resizer"
          onMouseDown={startResizing}
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize"
        />

        {/* Right pane: Model Details */}
        <div className="lms-right">
          {isLoadingDetails ? (
            <div className="hf-empty">Loading model details...</div>
          ) : !modelDetails ? (
            <div className="hf-empty">
              Select a model on the left to view details and download options.
            </div>
          ) : (
            <div className="lms-detail-scroll">
              <div className="lms-detail-title-row">
                <ModelIcon modelId={modelDetails.id} size={44} />
                <div className="lms-detail-header">
                  <h2>{modelDetails.displayName}</h2>
                  <span className="lms-detail-id">{modelDetails.id}</span>
                </div>
              </div>

              <div className="lms-detail-stats">
                <span className="lms-stat-chip">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  <strong>{modelDetails.downloads.toLocaleString()}</strong>
                  <span>downloads</span>
                </span>
                <span className="lms-stat-chip">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                  <strong>{modelDetails.likes.toLocaleString()}</strong>
                  <span>likes</span>
                </span>
                {modelDetails.lastModified && (
                  <span className="lms-stat-chip">
                    <span>Last updated:</span>
                    <strong>{formatRelativeDate(modelDetails.lastModified)}</strong>
                  </span>
                )}
              </div>

              <div className="lms-specs-row">
                {modelDetails.params && (
                  <div className="lms-spec">
                    <span className="lms-spec-label">PARAMS</span>
                    <span className="lms-spec-val">{modelDetails.params}</span>
                  </div>
                )}
                {modelDetails.architecture && (
                  <div className="lms-spec">
                    <span className="lms-spec-label">ARCH</span>
                    <span className="lms-spec-val">{modelDetails.architecture}</span>
                  </div>
                )}
                {modelDetails.contextLength && (
                  <div className="lms-spec">
                    <span className="lms-spec-label">CONTEXT</span>
                    <span className="lms-spec-val">
                      {modelDetails.contextLength.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="lms-spec">
                  <span className="lms-spec-label">FORMAT</span>
                  <span className="hf-quant-badge">GGUF</span>
                </div>
              </div>

              {modelDetails.tags.length > 0 && (
                <div className="lms-tags-row">
                  <span className="lms-spec-label">CAPABILITIES</span>
                  {modelDetails.tags.map((tag) => (
                    <CapabilityBadge key={tag} capability={tag} />
                  ))}
                </div>
              )}

              <div className="lms-download-card">
                <div className="lms-download-title">Download Options</div>

                {visibleFiles.length === 0 ? (
                  <div className="hf-empty">
                    {modelDetails.files.length === 0
                      ? 'No .gguf files found in this model.'
                      : 'No quantizations fit within device RAM. Uncheck "Fits on this device" to see all files.'}
                  </div>
                ) : (
                  <>
                    <div className="lms-dropdown" ref={quantMenuRef}>
                      <button
                        type="button"
                        className="lms-dropdown-trigger"
                        disabled={isDownloading}
                        onClick={() => setIsQuantMenuOpen((prev) => !prev)}
                      >
                        <div className="lms-dropdown-left">
                          <span className="lms-format-badge">GGUF</span>
                          <span className="lms-dropdown-name" title={selectedFile?.filename}>
                            {selectedFile?.filename}
                          </span>
                          {selectedFile?.quantization && (
                            <span className="lms-quant-pill">{selectedFile.quantization}</span>
                          )}
                        </div>
                        <div className="lms-dropdown-right">
                          <span className="lms-dropdown-size">
                            {selectedFile && selectedFile.sizeBytes > 0
                              ? formatBytes(selectedFile.sizeBytes)
                              : 'Unknown'}
                          </span>
                          <span className="lms-dropdown-chevron">▾</span>
                        </div>
                      </button>

                      {isQuantMenuOpen && (
                        <div className="lms-dropdown-menu">
                          <div className="lms-dropdown-header">Choose a download option</div>
                          <div className="lms-dropdown-options">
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
                                  className={`lms-dropdown-option ${isSelected ? 'selected' : ''}`}
                                  onClick={() => {
                                    setSelectedFilename(file.filename)
                                    setIsQuantMenuOpen(false)
                                  }}
                                >
                                  <div className="lms-dropdown-left">
                                    <span className="lms-option-check">
                                      {isSelected ? '✓' : ''}
                                    </span>
                                    <span className="lms-format-badge">GGUF</span>
                                    <span className="lms-dropdown-name" title={file.filename}>
                                      {file.filename}
                                    </span>
                                    {file.quantization && (
                                      <span className="lms-quant-pill">{file.quantization}</span>
                                    )}
                                    {fileFits !== null && (
                                      <span
                                        className={`lms-fit-dot ${fileFits ? 'fit' : 'warn'}`}
                                        title={fileFits ? 'Fits in RAM' : 'May exceed RAM'}
                                      />
                                    )}
                                  </div>
                                  <span className="lms-dropdown-size">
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
                      <div className="lms-progress-area">
                        <div className="hf-progress-header">
                          <span className="hf-progress-name">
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
                        <div className="hf-progress-track">
                          <div
                            className="hf-progress-fill"
                            style={{ width: `${downloadProgress.percent}%` }}
                          />
                        </div>
                        <div className="hf-progress-actions">
                          <button
                            type="button"
                            className="btn btn-danger"
                            onClick={() => void handleCancelDownload()}
                          >
                            Cancel Download
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="lms-download-footer">
                        <div className="lms-fit-info">
                          {selectedFile?.quantization && (
                            <span className="hf-quant-badge">{selectedFile.quantization}</span>
                          )}
                          {fitsInRam !== null && (
                            <span className={`lms-fit-badge ${fitsInRam ? 'fit' : 'warn'}`}>
                              {fitsInRam ? 'Fits in RAM' : 'May exceed RAM'}
                            </span>
                          )}
                        </div>

                        {existingDownloaded ? (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={isBusyLoadingModel}
                            onClick={() => void onLoadModel(existingDownloaded.path)}
                          >
                            {isBusyLoadingModel ? 'Loading...' : 'Load Model'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary"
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

              <div className="lms-readme-section">
                <div className="lms-readme-title">README</div>
                {modelDetails.readme ? (
                  <div className="lms-readme-markdown">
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
                  <div className="lms-readme-markdown">No README available for this model.</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
