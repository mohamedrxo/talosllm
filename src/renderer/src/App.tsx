import { useEffect, useRef, useState } from 'react'
import { ModelSearchView, type HFSortOption } from './components/ModelSearchView'
import { ResourceGraph } from './components/ResourceGraph'
import { ModelIcon } from './components/ModelIcon'

type SystemStats = Awaited<ReturnType<typeof window.api.getSystemStats>>
type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]
type ActiveView = 'chat' | 'library' | 'search'

const DEFAULT_TEMPERATURE = 0.7
const DEFAULT_SYSTEM_PROMPT = 'You are a helpful, concise AI assistant.'
const CHATS_STORAGE_KEY = 'my-local-llm-chats-v1'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface ChatThread {
  id: string
  title: string
  messages: ChatMessage[]
  updatedAt: number
}

function createEmptyChat(): ChatThread {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Chat',
    messages: [],
    updatedAt: Date.now()
  }
}

function loadInitialChats(): ChatThread[] {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as ChatThread[]
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [createEmptyChat()]
}

function formatGB(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(1)
}

function App(): React.JSX.Element {
  const [activeView, setActiveView] = useState<ActiveView>('chat')
  const [sort, setSort] = useState<HFSortOption>('downloads')
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [sidebarWidth, setSidebarWidth] = useState(235)

  const [chats, setChats] = useState<ChatThread[]>(loadInitialChats)
  const [activeChatId, setActiveChatId] = useState<string>(() => loadInitialChats()[0].id)
  const [chatSearch, setChatSearch] = useState('')

  const [modelName, setModelName] = useState<string | null>(null)
  const [isLoadingModel, setIsLoadingModel] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [input, setInput] = useState('')
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false)
  const [libraryModels, setLibraryModels] = useState<DownloadedModelInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null)
  const [cpuHistory, setCpuHistory] = useState<number[]>([])
  const [ramHistory, setRamHistory] = useState<number[]>([])

  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const modelMenuRef = useRef<HTMLDivElement | null>(null)
  const activeChatIdRef = useRef(activeChatId)

  useEffect(() => {
    activeChatIdRef.current = activeChatId
  }, [activeChatId])

  // Persist chats to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chats))
    } catch {
      // Ignore storage quota errors
    }
  }, [chats])

  const activeChat = chats.find((c) => c.id === activeChatId) ?? chats[0]
  const messages = activeChat?.messages ?? []

  useEffect(() => {
    const removeTokenListener = window.api.onToken((token) => {
      const targetId = activeChatIdRef.current
      setChats((prev) =>
        prev.map((chat) => {
          if (chat.id !== targetId || chat.messages.length === 0) return chat
          const last = chat.messages[chat.messages.length - 1]
          if (last.role !== 'assistant') return chat
          const updatedMessages = [...chat.messages]
          updatedMessages[updatedMessages.length - 1] = {
            ...last,
            content: last.content + token
          }
          return {
            ...chat,
            messages: updatedMessages,
            updatedAt: Date.now()
          }
        })
      )
    })

    const removeDoneListener = window.api.onDone((payload) => {
      setIsGenerating(false)
      if (payload.error) {
        setError(payload.error)
      }
    })

    const removeModelLoadedListener = window.api.onModelLoaded((result) => {
      setModelName(result.modelName)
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
      if (activeChat && activeChat.messages.length > 0) {
        await window.api.syncChatHistory(activeChat.messages, DEFAULT_SYSTEM_PROMPT)
      }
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
    if (!trimmed || !modelName || isGenerating || isLoadingModel || !activeChat) return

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

    const targetChatId = activeChat.id
    setChats((prev) =>
      prev.map((chat) => {
        if (chat.id !== targetChatId) return chat
        const hasUserMsg = chat.messages.some((m) => m.role === 'user')
        return {
          ...chat,
          title: hasUserMsg ? chat.title : trimmed,
          messages: [...chat.messages, userMsg, assistantMsg],
          updatedAt: Date.now()
        }
      })
    )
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
        setIsGenerating(false)
      }

      // If active chat is already empty, just ensure LLM session is reset
      if (activeChat && activeChat.messages.length === 0) {
        await window.api.resetChat(DEFAULT_SYSTEM_PROMPT)
        setActiveView('chat')
        return
      }

      const fresh = createEmptyChat()
      setChats((prev) => [fresh, ...prev])
      setActiveChatId(fresh.id)
      activeChatIdRef.current = fresh.id
      await window.api.resetChat(DEFAULT_SYSTEM_PROMPT)
      setActiveView('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start new chat.')
    }
  }

  const handleSelectChat = async (chat: ChatThread): Promise<void> => {
    if (chat.id === activeChatId) return
    setError(null)
    try {
      if (isGenerating) {
        await window.api.stopGeneration()
        setIsGenerating(false)
      }
      setActiveChatId(chat.id)
      activeChatIdRef.current = chat.id
      await window.api.syncChatHistory(chat.messages, DEFAULT_SYSTEM_PROMPT)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch chat.')
    }
  }

  const handleDeleteChat = async (chatId: string): Promise<void> => {
    setError(null)
    const remaining = chats.filter((c) => c.id !== chatId)

    if (remaining.length === 0) {
      const fresh = createEmptyChat()
      setChats([fresh])
      setActiveChatId(fresh.id)
      activeChatIdRef.current = fresh.id
      if (isGenerating) {
        await window.api.stopGeneration()
        setIsGenerating(false)
      }
      await window.api.resetChat(DEFAULT_SYSTEM_PROMPT)
      return
    }

    setChats(remaining)
    if (chatId === activeChatId) {
      if (isGenerating) {
        await window.api.stopGeneration()
        setIsGenerating(false)
      }
      const next = remaining[0]
      setActiveChatId(next.id)
      activeChatIdRef.current = next.id
      await window.api.syncChatHistory(next.messages, DEFAULT_SYSTEM_PROMPT)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSend()
    }
  }

  const startSidebarResize = (e: React.MouseEvent): void => {
    if (isSidebarCollapsed) return
    e.preventDefault()
    const startX = e.clientX
    const startWidth = sidebarWidth

    const onMouseMove = (moveEvent: MouseEvent): void => {
      const nextWidth = Math.min(320, Math.max(170, startWidth + (moveEvent.clientX - startX)))
      setSidebarWidth(nextWidth)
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

  const filteredChats = chats.filter((c) => {
    const q = chatSearch.trim().toLowerCase()
    if (!q) return true
    return c.title.toLowerCase().includes(q)
  })

  const navBtnBase = isSidebarCollapsed
    ? 'flex items-center justify-center w-full p-2 rounded-lg text-[13px] cursor-pointer transition-colors'
    : 'flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-[13px] text-left cursor-pointer transition-colors'

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#111318] text-[#e6e8ee]">
      {/* Left Sidebar */}
      <aside
        className={`shrink-0 flex flex-col bg-[#161920] border-r border-[#262b36] py-3 gap-3 transition-[width] duration-150 ${
          isSidebarCollapsed ? 'px-1.5' : 'px-2.5'
        }`}
        style={{ width: isSidebarCollapsed ? 58 : sidebarWidth }}
      >
        <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center' : 'justify-start px-1'}`}>
          <button
            type="button"
            className="inline-flex items-center justify-center p-1.5 rounded-lg text-gray-400 hover:bg-[#212631] hover:text-gray-100 cursor-pointer transition-colors"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
          </button>
        </div>

        <nav className="flex flex-col gap-1 shrink-0">
          <button
            type="button"
            title="Chat"
            className={`${navBtnBase} ${
              activeView === 'chat'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-gray-400 font-medium hover:bg-[#212631] hover:text-gray-100'
            }`}
            onClick={() => setActiveView('chat')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            {!isSidebarCollapsed && <span className="truncate">Chat</span>}
          </button>

          <button
            type="button"
            title="Library"
            className={`${navBtnBase} ${
              activeView === 'library'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-gray-400 font-medium hover:bg-[#212631] hover:text-gray-100'
            }`}
            onClick={() => setActiveView('library')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            {!isSidebarCollapsed && <span className="truncate">Library</span>}
          </button>

          <button
            type="button"
            title="Model Search"
            className={`${navBtnBase} ${
              activeView === 'search'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-gray-400 font-medium hover:bg-[#212631] hover:text-gray-100'
            }`}
            onClick={() => setActiveView('search')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            {!isSidebarCollapsed && <span className="truncate">Model Search</span>}
          </button>
        </nav>

        {activeView === 'chat' && !isSidebarCollapsed && (
          <div className="flex-1 min-h-0 flex flex-col gap-2 pt-3 border-t border-[#262b36]">
            <div className="flex items-center justify-between px-1">
              <span className="text-[12px] font-semibold text-gray-300">Chats</span>
              <button
                type="button"
                className="inline-flex items-center justify-center p-1 rounded-md text-gray-400 hover:bg-[#212631] hover:text-gray-100 cursor-pointer transition-colors"
                onClick={() => void handleNewChat()}
                title="New Chat"
                aria-label="New Chat"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            </div>

            <div className="relative flex items-center">
              <svg
                className="absolute left-2.5 text-gray-500 pointer-events-none"
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="text"
                className="w-full py-1.5 pr-2.5 pl-7 rounded-md border border-[#2a2e38] bg-[#1f2229] text-gray-200 text-xs outline-none focus:border-blue-500 placeholder:text-gray-500"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Search chats..."
              />
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-1 pr-0.5">
              {filteredChats.length === 0 ? (
                <div className="py-3 text-center text-xs text-gray-500">No matching chats</div>
              ) : (
                filteredChats.map((chat) => {
                  const isActive = chat.id === activeChat?.id
                  return (
                    <div
                      key={chat.id}
                      className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-[12.5px] cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#3b49df] text-white font-medium'
                          : 'text-gray-300 hover:bg-[#212631]'
                      }`}
                      onClick={() => void handleSelectChat(chat)}
                      title={chat.title}
                    >
                      <span className="truncate flex-1">{chat.title}</span>
                      <button
                        type="button"
                        className={`shrink-0 p-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                          isActive
                            ? 'text-blue-100 hover:text-white hover:bg-white/15'
                            : 'text-gray-400 hover:text-red-400 hover:bg-red-500/15'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDeleteChat(chat.id)
                        }}
                        title="Delete chat"
                        aria-label="Delete chat"
                      >
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                        </svg>
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}

        {activeView === 'search' && !isSidebarCollapsed && (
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
                  <span className="truncate">{label}</span>
                  {sort === key && <span className="text-blue-400 font-bold">✓</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto pt-2.5 border-t border-[#262b36] shrink-0">
          {systemStats &&
            (isSidebarCollapsed ? (
              <div className="flex flex-col items-center gap-1 text-[10px] font-semibold tabular-nums text-gray-400">
                <span title={`CPU ${systemStats.cpuPercent}%`}>C {systemStats.cpuPercent}%</span>
                <span title={`RAM ${systemStats.ramPercent}%`}>R {systemStats.ramPercent}%</span>
              </div>
            ) : (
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
            ))}
        </div>
      </aside>

      {!isSidebarCollapsed && (
        <div
          className="w-[4px] shrink-0 bg-[#242730] cursor-col-resize hover:bg-blue-500 active:bg-blue-500 transition-colors"
          onMouseDown={startSidebarResize}
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize sidebar"
        />
      )}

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

              <div className="min-w-0" />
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
                        <span>{msg.content.replace(/^\s+/, '')}</span>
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
