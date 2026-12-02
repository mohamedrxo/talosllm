import { useEffect, useRef, useState } from 'react'
import { ModelSearchView, type HFSortOption } from './components/ModelSearchView'
import { ResourceGraph } from './components/ResourceGraph'
import { ModelIcon } from './components/ModelIcon'

type SystemStats = Awaited<ReturnType<typeof window.api.getSystemStats>>
type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]
type ActiveView = 'chat' | 'library' | 'search'

const DEFAULT_TEMPERATURE = 0.7
const DEFAULT_SYSTEM_PROMPT = 'You are a helpful, concise AI assistant.'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

function formatGB(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(1)
}

function App(): React.JSX.Element {
  const [activeView, setActiveView] = useState<ActiveView>('chat')
  const [sort, setSort] = useState<HFSortOption>('downloads')

  const [modelName, setModelName] = useState<string | null>(null)
  const [isLoadingModel, setIsLoadingModel] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false)
  const [libraryModels, setLibraryModels] = useState<DownloadedModelInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null)
  const [cpuHistory, setCpuHistory] = useState<number[]>([])
  const [ramHistory, setRamHistory] = useState<number[]>([])

  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const modelMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const removeTokenListener = window.api.onToken((token) => {
      setMessages((prev) => {
        if (prev.length === 0) return prev
        const last = prev[prev.length - 1]
        if (last.role !== 'assistant') return prev
        const updated = [...prev]
        updated[updated.length - 1] = {
          ...last,
          content: last.content + token
        }
        return updated
      })
    })

    const removeDoneListener = window.api.onDone((payload) => {
      setIsGenerating(false)
      if (payload.error) {
        setError(payload.error)
      }
    })

    const removeModelLoadedListener = window.api.onModelLoaded((result) => {
      setModelName(result.modelName)
      setMessages([])
      setError(null)
    })

    return () => {
      removeTokenListener()
      removeDoneListener()
      removeModelLoadedListener()
    }
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: isGenerating ? 'auto' : 'smooth' })
  }, [messages, isGenerating])

  useEffect(() => {
    let active = true

    const pollStats = async (): Promise<void> => {
      try {
        const stats = await window.api.getSystemStats()
        if (active) {
          setSystemStats(stats)
          setCpuHistory((prev) => [...prev.slice(-29), stats.cpuPercent])
          setRamHistory((prev) => [...prev.slice(-29), stats.ramPercent])
        }
      } catch {
        // Ignore transient polling errors
      }
    }

    void pollStats()
    const intervalId = window.setInterval(() => {
      void pollStats()
    }, 1500)

    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [])

  useEffect(() => {
    if (!isModelMenuOpen) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setIsModelMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isModelMenuOpen])

  const toggleModelMenu = async (): Promise<void> => {
    if (isLoadingModel || isGenerating) return
    if (isModelMenuOpen) {
      setIsModelMenuOpen(false)
      return
    }
    try {
      const list = await window.api.listDownloadedModels()
      setLibraryModels(list)
    } catch {
      setLibraryModels([])
    }
    setIsModelMenuOpen(true)
  }

  const loadModelFromPath = async (modelPath: string): Promise<void> => {
    if (isLoadingModel || isGenerating) return
    setError(null)
    setIsLoadingModel(true)
    setIsModelMenuOpen(false)

    try {
      const result = await window.api.loadModel(modelPath, DEFAULT_SYSTEM_PROMPT)
      setModelName(result.modelName)
      setMessages([])
      setActiveView('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model.')
    } finally {
      setIsLoadingModel(false)
    }
  }

  const handleSelectModel = async (): Promise<void> => {
    if (isLoadingModel || isGenerating) return
    setError(null)

    try {
      const selectedPath = await window.api.selectModel()
      if (!selectedPath) return
      await loadModelFromPath(selectedPath)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to select model.')
    }
  }

  const handleSend = async (): Promise<void> => {
    const trimmed = input.trim()
    if (!trimmed || !modelName || isGenerating || isLoadingModel) return

    setError(null)
    setInput('')

    const userMsg: ChatMessage = {
      id: `${Date.now()}-user`,
      role: 'user',
      content: trimmed
    }
    const assistantMsg: ChatMessage = {
      id: `${Date.now()}-assistant`,
      role: 'assistant',
      content: ''
    }

    setMessages((prev) => [...prev, userMsg, assistantMsg])
    setIsGenerating(true)

    try {
      await window.api.sendMessage(trimmed, {
        temperature: DEFAULT_TEMPERATURE,
        systemPrompt: DEFAULT_SYSTEM_PROMPT
      })
    } catch (err) {
      setIsGenerating(false)
      setError(err instanceof Error ? err.message : 'Failed to generate response.')
    }
  }

  const handleStop = async (): Promise<void> => {
    try {
      await window.api.stopGeneration()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop generation.')
    }
  }

  const handleNewChat = async (): Promise<void> => {
    if (isLoadingModel) return
    setError(null)
    try {
      if (isGenerating) {
        await window.api.stopGeneration()
      }
      await window.api.resetChat(DEFAULT_SYSTEM_PROMPT)
      setMessages([])
      setIsGenerating(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset chat.')
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSend()
    }
  }

  const navBtnBase =
    'flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-[13px] text-left cursor-pointer transition-colors'

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#111318] text-[#e6e8ee]">
      {/* Left Sidebar */}
      <aside className="w-[225px] shrink-0 flex flex-col bg-[#161920] border-r border-[#262b36] px-2.5 py-3 gap-3.5">
        <nav className="flex flex-col gap-1">
          <button
            type="button"
            className={`${navBtnBase} ${
              activeView === 'chat'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-gray-400 font-medium hover:bg-[#212631] hover:text-gray-100'
            }`}
            onClick={() => setActiveView('chat')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span>Chat</span>
          </button>

          <button
            type="button"
            className={`${navBtnBase} ${
              activeView === 'library'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-gray-400 font-medium hover:bg-[#212631] hover:text-gray-100'
            }`}
            onClick={() => setActiveView('library')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span>Library</span>
          </button>

          <button
            type="button"
            className={`${navBtnBase} ${
              activeView === 'search'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-gray-400 font-medium hover:bg-[#212631] hover:text-gray-100'
            }`}
            onClick={() => setActiveView('search')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span>Model Search</span>
          </button>
        </nav>

        {activeView === 'search' && (
          <div className="flex flex-col gap-4 pt-3 border-t border-[#262b36] overflow-y-auto">
            <div className="flex flex-col gap-1.5">
              <div className="px-2 text-[11px] font-semibold tracking-wider text-gray-500">
                SORT BY
              </div>
              {(
                [
                  ['downloads', 'Most Downloads'],
                  ['likes', 'Most Likes'],
                  ['lastModified', 'Recently Updated']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`flex items-center justify-between w-full px-2.5 py-1.5 rounded-md text-[13px] text-left cursor-pointer transition-colors ${
                    sort === key
                      ? 'bg-[#25344f] text-white font-medium'
                      : 'text-gray-400 hover:bg-[#212631] hover:text-gray-200'
                  }`}
                  onClick={() => setSort(key)}
                >
                  <span>{label}</span>
                  {sort === key && <span className="text-blue-400 font-bold">✓</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto pt-2.5 border-t border-[#262b36]">
          {systemStats && (
            <div className="flex flex-col gap-2">
              <ResourceGraph
                label="CPU"
                valueText={`${systemStats.cpuPercent}%`}
                history={cpuHistory}
                color="#3b82f6"
              />
              <ResourceGraph
                label="RAM"
                valueText={`${formatGB(systemStats.ramUsedBytes)}/${formatGB(systemStats.ramTotalBytes)} GB (${systemStats.ramPercent}%)`}
                history={ramHistory}
                color="#22c55e"
              />
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {activeView === 'chat' ? (
          <div className="flex flex-col h-full w-full">
            <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3 bg-[#181b22] border-b border-[#262b36] shrink-0">
              <div className="min-w-0" />

              <div className="relative justify-self-center" ref={modelMenuRef}>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 max-w-[420px] px-3.5 py-1.5 rounded-lg border border-[#2e3442] bg-[#21252e] text-gray-100 text-[13px] font-semibold cursor-pointer hover:bg-[#292e39] hover:border-[#464e62] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                  onClick={() => void toggleModelMenu()}
                  disabled={isLoadingModel || isGenerating}
                  title={modelName ?? 'Choose a model from your library'}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      isLoadingModel
                        ? 'bg-amber-500 animate-pulse'
                        : modelName
                          ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]'
                          : 'bg-gray-500'
                    }`}
                  />
                  <span className="truncate">
                    {isLoadingModel
                      ? 'Loading model...'
                      : modelName
                        ? modelName
                        : 'Select a model to load'}
                  </span>
                  <span className="text-xs text-gray-400">▾</span>
                </button>

                {isModelMenuOpen && (
                  <div className="absolute top-[calc(100%+8px)] left-1/2 -translate-x-1/2 w-[420px] max-w-[90vw] z-45 rounded-xl bg-[#1f2229] border border-[#343844] shadow-2xl overflow-hidden">
                    <div className="px-3 py-2 text-xs font-semibold text-gray-200 border-b border-[#2b2f39] bg-[#242730]">
                      Library Models
                    </div>
                    <div className="max-h-60 overflow-y-auto p-1 flex flex-col gap-0.5">
                      {libraryModels.length === 0 ? (
                        <div className="py-5 px-3.5 text-center text-[13px] text-gray-400">
                          No downloaded models in your Library yet.
                        </div>
                      ) : (
                        libraryModels.map((model) => (
                          <button
                            key={model.path}
                            type="button"
                            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-md text-left text-[12.5px] cursor-pointer transition-colors ${
                              modelName === model.name
                                ? 'bg-[#2e3446] text-white'
                                : 'text-gray-200 hover:bg-[#2a2e38]'
                            }`}
                            onClick={() => void loadModelFromPath(model.path)}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <ModelIcon modelId={model.name} size={22} />
                              <span className="truncate font-medium" title={model.name}>
                                {model.name}
                              </span>
                              {model.quantization && (
                                <span className="px-1.5 py-0.5 rounded bg-[#262932] border border-[#383c47] text-slate-300 text-[11px] font-mono shrink-0">
                                  {model.quantization}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-gray-400 tabular-nums shrink-0">
                              {formatGB(model.sizeBytes)} GB
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="flex justify-between gap-2 px-3 py-2.5 border-t border-[#2b2f39] bg-[#191c22]">
                      <button
                        type="button"
                        className="flex-1 px-3 py-1.5 rounded-lg border border-[#2e3442] bg-[#212631] text-gray-200 text-[13px] font-medium cursor-pointer hover:bg-[#2a303e] transition-colors"
                        onClick={() => {
                          setIsModelMenuOpen(false)
                          setActiveView('library')
                        }}
                      >
                        Open Library
                      </button>
                      <button
                        type="button"
                        className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[13px] font-medium cursor-pointer hover:bg-blue-700 transition-colors"
                        onClick={() => {
                          setIsModelMenuOpen(false)
                          setActiveView('search')
                        }}
                      >
                        Download Models
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="justify-self-end flex items-center gap-2">
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-lg border border-[#2e3442] bg-[#212631] text-gray-200 text-[13px] font-medium cursor-pointer hover:bg-[#2a303e] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  onClick={() => void handleNewChat()}
                  disabled={isLoadingModel || messages.length === 0}
                >
                  New Chat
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

            <main className="flex-1 overflow-y-auto px-4 py-5 flex flex-col gap-3.5 select-text">
              {messages.length === 0 ? (
                <div className="m-auto max-w-md text-center text-gray-400 flex flex-col gap-2.5">
                  <h2 className="m-0 text-lg font-semibold text-gray-100">Local Offline AI Chat</h2>
                  <p className="m-0 text-sm leading-relaxed">
                    {modelName
                      ? `Loaded ${modelName}. Type a message below to start chatting completely offline.`
                      : 'Click "Select a model to load" at the top to choose a model from your Library, or open "Model Search" to download one.'}
                  </p>
                </div>
              ) : (
                messages.map((msg, index) => {
                  const isLastAssistant =
                    isGenerating && msg.role === 'assistant' && index === messages.length - 1
                  return (
                    <div
                      key={msg.id}
                      className={`flex w-full ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-4 py-2.5 rounded-xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          msg.role === 'user'
                            ? 'bg-blue-600 text-white rounded-br-sm'
                            : 'bg-[#1c2029] border border-[#2a303d] text-[#e6e8ee] rounded-bl-sm'
                        }`}
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-wider mb-1 opacity-70">
                          {msg.role === 'user' ? 'You' : 'Assistant'}
                        </div>
                        <span>{msg.content}</span>
                        {isLastAssistant && (
                          <span className="inline-block w-1.5 h-3.5 ml-1 align-text-bottom bg-gray-400 animate-pulse" />
                        )}
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={messagesEndRef} />
            </main>

            <footer className="flex items-end gap-2.5 px-4 py-3.5 bg-[#181b22] border-t border-[#262b36] shrink-0">
              <textarea
                className="flex-1 min-h-[42px] max-h-40 px-3 py-2.5 rounded-xl border border-[#2e3442] bg-[#111318] text-[#e6e8ee] text-sm leading-snug resize-none outline-none focus:border-blue-500 disabled:opacity-55 disabled:cursor-not-allowed"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  modelName
                    ? 'Type a message... (Enter to send, Shift+Enter for new line)'
                    : 'Load a .gguf model first...'
                }
                disabled={!modelName || isLoadingModel}
              />

              {isGenerating ? (
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 transition-colors"
                  onClick={() => void handleStop()}
                >
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg bg-blue-600 text-white text-[13px] font-medium cursor-pointer hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  onClick={() => void handleSend()}
                  disabled={!modelName || isLoadingModel || !input.trim()}
                >
                  Send
                </button>
              )}
            </footer>
          </div>
        ) : (
          <ModelSearchView
            mode={activeView}
            sort={sort}
            ramTotalBytes={systemStats?.ramTotalBytes}
            isBusyLoadingModel={isLoadingModel || isGenerating}
            onLoadModel={loadModelFromPath}
            onSelectLocalFile={handleSelectModel}
          />
        )}
      </div>
    </div>
  )
}

export default App
