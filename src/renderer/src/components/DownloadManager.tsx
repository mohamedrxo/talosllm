import { useEffect, useRef, useState } from 'react'

export type DownloadStatus = Parameters<
  Parameters<typeof window.api.onHFDownloadProgress>[0]
>[0]['status']

export interface DownloadItem {
  filename: string
  url: string
  downloadedBytes: number
  totalBytes: number
  percent: number
  bytesPerSecond: number
  status: DownloadStatus
  error?: string
}

interface DownloadManagerProps {
  downloads: DownloadItem[]
  isOpen: boolean
  onToggleOpen: () => void
  onClose: () => void
  onPause: (filename: string) => void
  onResume: (item: DownloadItem) => void
  onDelete: (filename: string) => void
  onClearCompleted: () => void
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let idx = 0
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx++
  }
  return `${value.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`
}

export function DownloadManager({
  downloads,
  isOpen,
  onToggleOpen,
  onClose,
  onPause,
  onResume,
  onDelete,
  onClearCompleted
}: DownloadManagerProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (event: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose()
      }
    }
    window.addEventListener('mousedown', handleClickOutside)
    return () => window.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen, onClose])

  const activeDownloads = downloads.filter((d) => d.status === 'downloading')
  const pausedDownloads = downloads.filter((d) => d.status === 'paused')
  const hasFinished = downloads.some((d) => d.status === 'completed' || d.status === 'error')
  const badgeCount = activeDownloads.length + pausedDownloads.length

  // Overall progress across active downloads for subtle ring indicator
  const totalBytesSum = activeDownloads.reduce((sum, d) => sum + (d.totalBytes || 0), 0)
  const downloadedBytesSum = activeDownloads.reduce((sum, d) => sum + d.downloadedBytes, 0)
  const overallPercent =
    totalBytesSum > 0 ? Math.min(100, Math.round((downloadedBytesSum / totalBytesSum) * 100)) : 0

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={onToggleOpen}
        className={`relative w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors ${
          isOpen
            ? 'border-[#a855f7]/70 bg-[#1c2027] text-[#eceef2]'
            : activeDownloads.length > 0
              ? 'border-[#a855f7]/50 bg-[#1c2027] text-[#c084fc] hover:bg-[#222730]'
              : 'border-[#2e3440] bg-[#1c2027] text-[#b4bcc8] hover:bg-[#222730] hover:text-[#eceef2] hover:border-[#3e4656]'
        }`}
        title={
          activeDownloads.length > 0
            ? `Downloads (${activeDownloads.length} active · ${overallPercent}%)`
            : 'Downloads'
        }
        aria-label="Downloads"
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>

        {badgeCount > 0 && (
          <span
            className={`absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center leading-none shadow ${
              activeDownloads.length > 0
                ? 'bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white'
                : 'bg-[#363d49] text-[#eceef2]'
            }`}
          >
            {badgeCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute top-[calc(100%+8px)] right-0 w-[380px] max-w-[92vw] z-50 rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#1c2027] border-b border-[#272c35]">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#eceef2]">Downloads</span>
              {activeDownloads.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#a855f7]/15 text-[#c084fc] text-[10px] font-semibold">
                  {activeDownloads.length} active
                </span>
              )}
            </div>
            {hasFinished && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="text-[11px] font-medium text-gray-400 hover:text-gray-200 cursor-pointer transition-colors"
              >
                Clear finished
              </button>
            )}
          </div>

          <div className="max-h-[360px] overflow-y-auto p-2 flex flex-col gap-2">
            {downloads.length === 0 ? (
              <div className="py-8 px-4 text-center flex flex-col items-center gap-2 text-gray-500">
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="text-gray-600"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span className="text-xs">No active downloads</span>
              </div>
            ) : (
              downloads.map((item) => {
                const isDownloading = item.status === 'downloading'
                const isPaused = item.status === 'paused'
                const isCompleted = item.status === 'completed'
                const isError = item.status === 'error'
                const isConfirming = confirmDeleteName === item.filename

                return (
                  <div
                    key={item.filename}
                    className="p-2.5 rounded-lg bg-[#0f1114] border border-[#272c35] flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-[12.5px] font-medium text-[#eceef2] truncate"
                          title={item.filename}
                        >
                          {item.filename}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#7d8694]">
                          <span
                            className={`font-medium ${
                              isDownloading
                                ? 'text-[#c084fc]'
                                : isPaused
                                  ? 'text-amber-400'
                                  : isCompleted
                                    ? 'text-emerald-400'
                                    : 'text-red-400'
                            }`}
                          >
                            {isDownloading
                              ? 'Downloading'
                              : isPaused
                                ? 'Paused'
                                : isCompleted
                                  ? 'Completed'
                                  : 'Failed'}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums truncate">
                            {isError && item.error
                              ? item.error
                              : `${formatBytes(item.downloadedBytes)}${
                                  item.totalBytes > 0
                                    ? ` / ${formatBytes(item.totalBytes)} (${item.percent}%)`
                                    : ''
                                }${
                                  isDownloading && item.bytesPerSecond > 0
                                    ? ` · ${formatBytes(item.bytesPerSecond)}/s`
                                    : ''
                                }`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isDownloading && (
                          <button
                            type="button"
                            onClick={() => onPause(item.filename)}
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-gray-300 hover:text-amber-300 hover:bg-[#262b36] cursor-pointer transition-colors"
                            title="Pause download"
                            aria-label={`Pause ${item.filename}`}
                          >
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                              <rect x="6" y="5" width="4" height="14" rx="1" />
                              <rect x="14" y="5" width="4" height="14" rx="1" />
                            </svg>
                          </button>
                        )}

                        {(isPaused || isError) && (
                          <button
                            type="button"
                            onClick={() => onResume(item)}
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-gray-300 hover:text-blue-400 hover:bg-[#262b36] cursor-pointer transition-colors"
                            title={isError ? 'Retry download' : 'Resume download'}
                            aria-label={`Resume ${item.filename}`}
                          >
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                              <polygon points="6 4 20 12 6 20 6 4" />
                            </svg>
                          </button>
                        )}

                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteName(null)
                                onDelete(item.filename)
                              }}
                              className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer hover:bg-red-700"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteName(null)}
                              className="px-1.5 py-0.5 rounded bg-[#2a2e38] text-gray-300 text-[10px] cursor-pointer hover:bg-[#343946]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (isDownloading || isPaused) {
                                setConfirmDeleteName(item.filename)
                              } else {
                                onDelete(item.filename)
                              }
                            }}
                            className="w-6 h-6 rounded-md inline-flex items-center justify-center text-gray-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer transition-colors"
                            title={
                              isDownloading || isPaused
                                ? 'Delete download'
                                : 'Remove from list'
                            }
                            aria-label={`Delete ${item.filename}`}
                          >
                            {isDownloading || isPaused ? (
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
                            ) : (
                              <svg
                                viewBox="0 0 24 24"
                                width="13"
                                height="13"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                              >
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                              </svg>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[#272c35] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          isDownloading
                            ? 'bg-gradient-to-r from-[#7c3aed] to-[#a855f7]'
                            : isPaused
                              ? 'bg-amber-500'
                              : isCompleted
                                ? 'bg-emerald-500'
                                : 'bg-red-500'
                        }`}
                        style={{ width: `${isCompleted ? 100 : item.percent}%` }}
                      />
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

