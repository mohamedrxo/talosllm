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

  return (
    <div className="lms-layout">
      {/* Left Sidebar (LM Studio style) */}
      <aside className="lms-sidebar">
        <nav className="lms-nav">
          <button
            type="button"
            className={`lms-nav-btn ${activeView === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveView('chat')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span>Chat</span>
          </button>

          <button
            type="button"
            className={`lms-nav-btn ${activeView === 'library' ? 'active' : ''}`}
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
            className={`lms-nav-btn ${activeView === 'search' ? 'active' : ''}`}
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
          <div className="lms-sidebar-filters">
            <div className="lms-filter-group">
              <div className="lms-filter-title">SORT BY</div>
              <button
                type="button"
                className={`lms-sidebar-sort ${sort === 'downloads' ? 'active' : ''}`}
                onClick={() => setSort('downloads')}
              >
                <span>Most Downloads</span>
                {sort === 'downloads' && <span className="lms-check">✓</span>}
              </button>
              <button
                type="button"
                className={`lms-sidebar-sort ${sort === 'likes' ? 'active' : ''}`}
                onClick={() => setSort('likes')}
              >
                <span>Most Likes</span>
                {sort === 'likes' && <span className="lms-check">✓</span>}
              </button>
              <button
                type="button"
                className={`lms-sidebar-sort ${sort === 'lastModified' ? 'active' : ''}`}
                onClick={() => setSort('lastModified')}
              >
                <span>Recently Updated</span>
                {sort === 'lastModified' && <span className="lms-check">✓</span>}
              </button>
            </div>
          </div>
        )}

        <div className="lms-sidebar-footer">
          {systemStats && (
            <div className="lms-sidebar-stats">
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

      {/* Main Content Area (switches based on sidebar button) */}
      <div className="lms-main">
        {activeView === 'chat' ? (
          <div className="app-shell">
            <header className="top-bar chat-top-bar">
              <div className="chat-top-spacer" />

              <div className="chat-model-picker" ref={modelMenuRef}>
                <button
                  type="button"
                  className="chat-model-btn"
                  onClick={() => void toggleModelMenu()}
                  disabled={isLoadingModel || isGenerating}
                  title={modelName ?? 'Choose a model from your library'}
                >
                  <span
                    className={`status-dot ${isLoadingModel ? 'loading' : modelName ? 'loaded' : ''}`}
                  />
                  <span className="chat-model-btn-text">
                    {isLoadingModel
                      ? 'Loading model...'
                      : modelName
                        ? modelName
                        : 'Select a model to load'}
                  </span>
                  <span className="lms-dropdown-chevron">▾</span>
                </button>

                {isModelMenuOpen && (
                  <div className="chat-model-menu">
                    <div className="lms-dropdown-header">Library Models</div>
                    <div className="lms-dropdown-options">
                      {libraryModels.length === 0 ? (
                        <div className="chat-menu-empty">
                          No downloaded models in your Library yet.
                        </div>
                      ) : (
                        libraryModels.map((model) => (
                          <button
                            key={model.path}
                            type="button"
                            className={`lms-dropdown-option ${modelName === model.name ? 'selected' : ''}`}
                            onClick={() => void loadModelFromPath(model.path)}
                          >
                            <div className="lms-dropdown-left">
                              <ModelIcon modelId={model.name} size={22} />
                              <span className="lms-dropdown-name" title={model.name}>
                                {model.name}
                              </span>
                              {model.quantization && (
                                <span className="lms-quant-pill">{model.quantization}</span>
                              )}
                            </div>
                            <span className="lms-dropdown-size">
                              {formatGB(model.sizeBytes)} GB
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="chat-model-menu-footer">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setIsModelMenuOpen(false)
                          setActiveView('library')
                        }}
                      >
                        Open Library
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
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

              <div className="top-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => void handleNewChat()}
                  disabled={isLoadingModel || messages.length === 0}
                >
                  New Chat
                </button>
              </div>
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

            <main className="chat-messages">
              {messages.length === 0 ? (
                <div className="empty-state">
                  <h2>Local Offline AI Chat</h2>
                  <p>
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
                    <div key={msg.id} className={`message-row ${msg.role}`}>
                      <div className="message-bubble">
                        <div className="message-role">
                          {msg.role === 'user' ? 'You' : 'Assistant'}
                        </div>
                        <span>{msg.content}</span>
                        {isLastAssistant && <span className="typing-cursor" />}
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={messagesEndRef} />
            </main>

            <footer className="input-bar">
              <textarea
                className="prompt-textarea"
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
                <button type="button" className="btn btn-danger" onClick={() => void handleStop()}>
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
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
