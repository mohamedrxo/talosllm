import { useEffect, useRef, useState } from 'react'
import { ModelSearchView, type HFSortOption } from './components/ModelSearchView'
import { ResourceCircle, ResourceGraph } from './components/ResourceGraph'
import { ChatMessageContent } from './components/ChatMessageContent'
import { DownloadManager, type DownloadItem } from './components/DownloadManager'
import { ModelSelectorModal } from './components/ModelSelectorModal'
import { ModelIcon } from './components/ModelIcon'
import { ChatContextMenu, type ContextMenuTarget } from './components/ChatContextMenu'
import { ChatSettingsPopover } from './components/ChatSettingsPopover'
import talosLogo from '../../../resources/talos-icon-nobg.png'

type SystemStats = Awaited<ReturnType<typeof window.api.getSystemStats>>
type DownloadedModelInfo = Awaited<ReturnType<typeof window.api.listDownloadedModels>>[number]
type ActiveView = 'chat' | 'library' | 'search'

const DEFAULT_TEMPERATURE = 0.7
const DEFAULT_SYSTEM_PROMPT = 'You are a helpful, concise AI assistant.'
const CHATS_STORAGE_KEY = 'talosllm-chats-v1'
const FOLDERS_STORAGE_KEY = 'talosllm-folders-v1'
const SETTINGS_STORAGE_KEY = 'talosllm-settings-v1'

interface ChatSettings {
  temperature: number
  systemPrompt: string
}

function loadInitialSettings(): ChatSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChatSettings>
      const temperature =
        typeof parsed.temperature === 'number' && !Number.isNaN(parsed.temperature)
          ? Math.min(2, Math.max(0, parsed.temperature))
          : DEFAULT_TEMPERATURE
      const systemPrompt =
        typeof parsed.systemPrompt === 'string' ? parsed.systemPrompt : DEFAULT_SYSTEM_PROMPT
      return { temperature, systemPrompt }
    }
  } catch {
    // Ignore storage errors
  }
  return { temperature: DEFAULT_TEMPERATURE, systemPrompt: DEFAULT_SYSTEM_PROMPT }
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  modelName?: string
  tokenCount?: number
  tokensPerSecond?: number
}

interface ChatThread {
  id: string
  title: string
  messages: ChatMessage[]
  updatedAt: number
  folderId?: string
  pinned?: boolean
}

interface ChatFolder {
  id: string
  name: string
  isCollapsed?: boolean
  createdAt: number
}

function createEmptyChat(folderId?: string): ChatThread {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Chat',
    messages: [],
    updatedAt: Date.now(),
    ...(folderId ? { folderId } : {})
  }
}

function loadInitialFolders(): ChatFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as ChatFolder[]
      if (Array.isArray(parsed)) {
        return parsed
      }
    }
  } catch {
    // Ignore storage errors
  }
  return []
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
  const [temperature, setTemperature] = useState<number>(() => loadInitialSettings().temperature)
  const [systemPrompt, setSystemPrompt] = useState<string>(() => loadInitialSettings().systemPrompt)

  const [chats, setChats] = useState<ChatThread[]>(loadInitialChats)
  const [folders, setFolders] = useState<ChatFolder[]>(loadInitialFolders)
  const [activeChatId, setActiveChatId] = useState<string>(() => chats[0].id)
  const [chatSearch, setChatSearch] = useState('')
  const [isPinnedFolderCollapsed, setIsPinnedFolderCollapsed] = useState(false)
  const [contextMenu, setContextMenu] = useState<{
    target: ContextMenuTarget
    position: { x: number; y: number }
  } | null>(null)
  const [editingItem, setEditingItem] = useState<{
    type: 'chat' | 'folder'
    id: string
  } | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    type: 'chat' | 'folder'
    id: string
    title: string
  } | null>(null)
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null)

  const [modelName, setModelName] = useState<string | null>(null)
  const [isLoadingModel, setIsLoadingModel] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [input, setInput] = useState('')
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false)
  const [libraryModels, setLibraryModels] = useState<DownloadedModelInfo[]>([])
  const [modelRecencyMap, setModelRecencyMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('talosllm-model-recency-v1')
      return raw ? (JSON.parse(raw) as Record<string, number>) : {}
    } catch {
      return {}
    }
  })
  const [downloads, setDownloads] = useState<DownloadItem[]>([])
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false)
  const [libraryVersion, setLibraryVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null)
  const [showScrollToBottom, setShowScrollToBottom] = useState(false)
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null)
  const [computeHistory, setComputeHistory] = useState<number[]>([])
  const [ramHistory, setRamHistory] = useState<number[]>([])

  const messagesContainerRef = useRef<HTMLElement | null>(null)
  const shouldAutoScrollRef = useRef(true)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const activeChat = chats.find((c) => c.id === activeChatId) ?? chats[0]
  const messages = activeChat?.messages ?? []
  const activeChatIdRef = useRef(activeChat.id)
  const generatingChatIdRef = useRef<string | null>(null)

  useEffect(() => {
    activeChatIdRef.current = activeChat.id
  }, [activeChat.id])

  // Persist chats and folders to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chats))
    } catch {
      // Ignore storage quota errors
    }
  }, [chats])

  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders))
    } catch {
      // Ignore storage quota errors
    }
  }, [folders])

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ temperature, systemPrompt }))
    } catch {
      // Ignore storage quota errors
    }
  }, [temperature, systemPrompt])

  useEffect(() => {
    const removeTokenListener = window.api.onToken((token) => {
      const targetId = generatingChatIdRef.current ?? activeChatIdRef.current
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
      const targetId = generatingChatIdRef.current ?? activeChatIdRef.current
      generatingChatIdRef.current = null
      setIsGenerating(false)
      if (payload.tokensPerSecond !== undefined && payload.tokenCount !== undefined) {
        setChats((prev) =>
          prev.map((chat) => {
            if (chat.id !== targetId || chat.messages.length === 0) return chat
            const last = chat.messages[chat.messages.length - 1]
            if (last.role !== 'assistant') return chat
            const updatedMessages = [...chat.messages]
            updatedMessages[updatedMessages.length - 1] = {
              ...last,
              tokenCount: payload.tokenCount,
              tokensPerSecond: payload.tokensPerSecond
            }
            return {
              ...chat,
              messages: updatedMessages
            }
          })
        )
      }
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
    const unsubscribe = window.api.onHFDownloadProgress((progress) => {
      setDownloads((prev) =>
        prev.map((item) => {
          if (item.filename !== progress.filename) return item
          const totalBytes = progress.totalBytes > 0 ? progress.totalBytes : item.totalBytes
          const percent =
            progress.status === 'completed'
              ? 100
              : totalBytes > 0
                ? Math.min(100, Math.round((progress.downloadedBytes / totalBytes) * 100))
                : progress.percent
          return {
            ...item,
            downloadedBytes: progress.downloadedBytes,
            totalBytes,
            percent,
            bytesPerSecond: progress.bytesPerSecond,
            status: progress.status
          }
        })
      )
      if (progress.status === 'completed') {
        setLibraryVersion((v) => v + 1)
      }
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    shouldAutoScrollRef.current = true
  }, [activeChat.id])

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return
    const el = messagesContainerRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, isGenerating, activeChat.id])

  useEffect(() => {
    let active = true

    const pollStats = async (): Promise<void> => {
      try {
        const stats = await window.api.getSystemStats()
        if (active) {
          setSystemStats(stats)
          const computePercent =
            typeof stats.gpuPercent === 'number' && Number.isFinite(stats.gpuPercent)
              ? stats.gpuPercent
              : stats.cpuPercent
          setComputeHistory((prev) => [...prev.slice(-29), computePercent])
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

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        if (isLoadingModel || isGenerating) return
        if (isModelMenuOpen) {
          setIsModelMenuOpen(false)
          return
        }
        void window.api
          .listDownloadedModels()
          .then((list) => setLibraryModels(list))
          .catch(() => setLibraryModels([]))
          .finally(() => setIsModelMenuOpen(true))
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [isLoadingModel, isGenerating, isModelMenuOpen])

  const loadModelFromPath = async (modelPath: string): Promise<void> => {
    if (isLoadingModel || isGenerating) return
    setError(null)
    setIsLoadingModel(true)
    setIsModelMenuOpen(false)

    try {
      const result = await window.api.loadModel(modelPath, systemPrompt)
      setModelName(result.modelName)
      setModelRecencyMap((prev) => {
        const next = { ...prev, [modelPath]: Date.now() }
        try {
          localStorage.setItem('talosllm-model-recency-v1', JSON.stringify(next))
        } catch {
          // Ignore storage quota errors
        }
        return next
      })
      if (activeChat && activeChat.messages.length > 0) {
        await window.api.syncChatHistory(activeChat.messages, systemPrompt)
      }
      setActiveView('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model.')
    } finally {
      setIsLoadingModel(false)
    }
  }

  const loadCloudModelFromProvider = async (
    providerId: string,
    modelId: string,
    cloudModelName: string
  ): Promise<void> => {
    if (isLoadingModel || isGenerating) return
    setError(null)
    setIsLoadingModel(true)
    setIsModelMenuOpen(false)

    try {
      const result = await window.api.loadCloudModel(
        providerId,
        modelId,
        cloudModelName,
        systemPrompt
      )
      setModelName(result.modelName)
      if (activeChat && activeChat.messages.length > 0) {
        await window.api.syncChatHistory(activeChat.messages, systemPrompt)
      }
      setActiveView('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cloud model.')
    } finally {
      setIsLoadingModel(false)
    }
  }

  const handleStartDownload = (url: string, filename: string, sizeBytes = 0): void => {
    setDownloads((prev) => {
      const existing = prev.find((d) => d.filename === filename)
      if (existing) {
        return prev.map((d) =>
          d.filename === filename
            ? {
                ...d,
                url,
                totalBytes: d.totalBytes || sizeBytes,
                status: 'downloading',
                bytesPerSecond: 0,
                error: undefined
              }
            : d
        )
      }
      return [
        {
          filename,
          url,
          downloadedBytes: 0,
          totalBytes: sizeBytes,
          percent: 0,
          bytesPerSecond: 0,
          status: 'downloading'
        },
        ...prev
      ]
    })

    void (async () => {
      try {
        const result = await window.api.downloadHFModel(url, filename)
        if (result) {
          setDownloads((prev) =>
            prev.map((d) =>
              d.filename === filename
                ? {
                    ...d,
                    downloadedBytes: result.sizeBytes,
                    totalBytes: result.sizeBytes,
                    percent: 100,
                    bytesPerSecond: 0,
                    status: 'completed'
                  }
                : d
            )
          )
          setLibraryVersion((v) => v + 1)
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Download failed.'
        const cleaned = raw
          .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '')
          .trim()
        if (!cleaned.toLowerCase().includes('abort')) {
          setDownloads((prev) =>
            prev.map((d) =>
              d.filename === filename
                ? { ...d, status: 'error', bytesPerSecond: 0, error: cleaned || 'Download failed.' }
                : d
            )
          )
        }
      }
    })()
  }

  const handlePauseDownload = (filename: string): void => {
    setDownloads((prev) =>
      prev.map((d) =>
        d.filename === filename ? { ...d, status: 'paused', bytesPerSecond: 0 } : d
      )
    )
    void window.api.pauseHFDownload(filename)
  }

  const handleResumeDownload = (item: DownloadItem): void => {
    handleStartDownload(item.url, item.filename, item.totalBytes)
  }

  const handleDeleteDownload = (filename: string): void => {
    void window.api.cancelHFDownload(filename)
    setDownloads((prev) => prev.filter((d) => d.filename !== filename))
  }

  const handleClearCompletedDownloads = (): void => {
    setDownloads((prev) => prev.filter((d) => d.status !== 'completed' && d.status !== 'error'))
  }

  const downloadManagerNode = (
    <DownloadManager
      downloads={downloads}
      isOpen={isDownloadMenuOpen}
      onToggleOpen={() => setIsDownloadMenuOpen((prev) => !prev)}
      onClose={() => setIsDownloadMenuOpen(false)}
      onPause={handlePauseDownload}
      onResume={handleResumeDownload}
      onDelete={handleDeleteDownload}
      onClearCompleted={handleClearCompletedDownloads}
    />
  )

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
    shouldAutoScrollRef.current = true
    setShowScrollToBottom(false)

    const userMsg: ChatMessage = {
      id: `${Date.now()}-user`,
      role: 'user',
      content: trimmed
    }
    const assistantMsg: ChatMessage = {
      id: `${Date.now()}-assistant`,
      role: 'assistant',
      content: '',
      modelName
    }

    const targetChatId = activeChat.id
    generatingChatIdRef.current = targetChatId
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
      const result = await window.api.sendMessage(trimmed, {
        temperature,
        systemPrompt
      })
      if (result && result.tokensPerSecond !== undefined && result.tokenCount !== undefined) {
        setChats((prev) =>
          prev.map((chat) => {
            if (chat.id !== targetChatId || chat.messages.length === 0) return chat
            const last = chat.messages[chat.messages.length - 1]
            if (last.role !== 'assistant') return chat
            const updatedMessages = [...chat.messages]
            updatedMessages[updatedMessages.length - 1] = {
              ...last,
              tokenCount: result.tokenCount,
              tokensPerSecond: result.tokensPerSecond
            }
            return {
              ...chat,
              messages: updatedMessages
            }
          })
        )
      }
    } catch (err) {
      generatingChatIdRef.current = null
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

  const handleNewChat = async (folderId?: string): Promise<void> => {
    if (isLoadingModel) return
    setError(null)
    try {
      if (isGenerating) {
        await window.api.stopGeneration()
        setIsGenerating(false)
      }

      // If active chat is already empty and in the same folder, just ensure LLM session is reset
      if (activeChat && activeChat.messages.length === 0 && activeChat.folderId === folderId) {
        await window.api.resetChat(systemPrompt)
        setActiveView('chat')
        return
      }

      const fresh = createEmptyChat(folderId)
      setChats((prev) => [fresh, ...prev])
      setActiveChatId(fresh.id)
      activeChatIdRef.current = fresh.id
      setShowScrollToBottom(false)
      if (folderId) {
        setFolders((prev) =>
          prev.map((f) => (f.id === folderId ? { ...f, isCollapsed: false } : f))
        )
      }
      await window.api.resetChat(systemPrompt)
      setActiveView('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start new chat.')
    }
  }

  const handleCreateFolder = (): void => {
    const folder: ChatFolder = {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: 'New Folder',
      isCollapsed: false,
      createdAt: Date.now()
    }
    setFolders((prev) => [folder, ...prev])
    setEditingItem({ type: 'folder', id: folder.id })
    setEditingValue(folder.name)
  }

  const handleToggleFolderCollapse = (folderId: string): void => {
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, isCollapsed: !f.isCollapsed } : f))
    )
  }

  const handleTogglePinChat = (chatId: string): void => {
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, pinned: !c.pinned } : c))
    )
  }

  const handleCommitRename = (): void => {
    if (!editingItem) return
    const trimmed = editingValue.trim()
    if (trimmed) {
      if (editingItem.type === 'chat') {
        setChats((prev) =>
          prev.map((c) => (c.id === editingItem.id ? { ...c, title: trimmed } : c))
        )
      } else {
        setFolders((prev) =>
          prev.map((f) => (f.id === editingItem.id ? { ...f, name: trimmed } : f))
        )
      }
    }
    setEditingItem(null)
    setEditingValue('')
  }

  const handleDuplicateChat = (chatId: string): void => {
    const source = chats.find((c) => c.id === chatId)
    if (!source) return
    const copy: ChatThread = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: `${source.title} (Copy)`,
      messages: source.messages.map((m, idx) => ({ ...m, id: `${Date.now()}-${idx}` })),
      updatedAt: Date.now(),
      ...(source.folderId ? { folderId: source.folderId } : {})
    }
    setChats((prev) => [copy, ...prev])
  }

  const handleMoveChatToFolder = (chatId: string, folderId: string | undefined): void => {
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, folderId } : c))
    )
    if (folderId) {
      setFolders((prev) =>
        prev.map((f) => (f.id === folderId ? { ...f, isCollapsed: false } : f))
      )
    }
  }

  const handleExportChat = async (
    chatId: string,
    format: 'md' | 'txt' | 'pdf'
  ): Promise<void> => {
    const target = chats.find((c) => c.id === chatId)
    if (!target) return
    setError(null)
    try {
      await window.api.exportChat({
        format,
        title: target.title,
        messages: target.messages.map((m) => ({
          role: m.role,
          content: m.content,
          modelName: m.modelName
        }))
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export chat.')
    }
  }

  const handleDeleteFolder = (folderId: string): void => {
    setFolders((prev) => prev.filter((f) => f.id !== folderId))
    setChats((prev) =>
      prev.map((c) => (c.folderId === folderId ? { ...c, folderId: undefined } : c))
    )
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
      setShowScrollToBottom(false)
      await window.api.syncChatHistory(chat.messages, systemPrompt)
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
      await window.api.resetChat(systemPrompt)
      return
    }

    setChats(remaining)
    if (chatId === activeChatId) {
      setShowScrollToBottom(false)
      if (isGenerating) {
        await window.api.stopGeneration()
        setIsGenerating(false)
      }
      const next = remaining[0]
      setActiveChatId(next.id)
      activeChatIdRef.current = next.id
      await window.api.syncChatHistory(next.messages, systemPrompt)
    }
  }

  const handleCopyMessage = async (messageId: string, content: string): Promise<void> => {
    const text = content.replace(/^\s+/, '')
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedMessageId(messageId)
      window.setTimeout(() => {
        setCopiedMessageId((prev) => (prev === messageId ? null : prev))
      }, 1500)
    } catch {
      // Ignore clipboard errors
    }
  }

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 176)}px`
  }, [input])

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
    ? 'relative flex items-center justify-center w-full p-2 rounded-lg text-[13px] cursor-pointer transition-colors'
    : 'relative flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-[13px] text-left cursor-pointer transition-colors'

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0f1114] text-[#eceef2]">
      {/* Left Sidebar */}
      <aside
        className={`shrink-0 flex flex-col bg-[#15181d] border-r border-[#272c35] py-3 gap-3 transition-[width] duration-150 ${
          isSidebarCollapsed ? 'px-1.5' : 'px-2.5'
        }`}
        style={{ width: isSidebarCollapsed ? 58 : sidebarWidth }}
      >
        <div
          className={`flex items-center ${
            isSidebarCollapsed ? 'justify-center' : 'justify-start px-1.5'
          }`}
        >
          <button
            type="button"
            className="inline-flex items-center justify-center p-1.5 rounded-lg text-[#7d8694] hover:bg-[#1c2027] hover:text-[#eceef2] cursor-pointer transition-colors"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9">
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
                ? 'bg-[#1c2027] text-[#eceef2] font-medium border border-[#2e3440]'
                : 'text-[#8a93a2] font-medium border border-transparent hover:bg-[#1c2027]/70 hover:text-[#eceef2]'
            }`}
            onClick={() => setActiveView('chat')}
          >
            {activeView === 'chat' && !isSidebarCollapsed && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-gradient-to-b from-[#7c3aed] to-[#a855f7]" />
            )}
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              className={`shrink-0 ${activeView === 'chat' ? 'text-[#c084fc]' : ''}`}
            >
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            {!isSidebarCollapsed && <span className="truncate">Chat</span>}
          </button>

          <button
            type="button"
            title="Library"
            className={`${navBtnBase} ${
              activeView === 'library'
                ? 'bg-[#1c2027] text-[#eceef2] font-medium border border-[#2e3440]'
                : 'text-[#8a93a2] font-medium border border-transparent hover:bg-[#1c2027]/70 hover:text-[#eceef2]'
            }`}
            onClick={() => setActiveView('library')}
          >
            {activeView === 'library' && !isSidebarCollapsed && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-gradient-to-b from-[#7c3aed] to-[#a855f7]" />
            )}
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              className={`shrink-0 ${activeView === 'library' ? 'text-[#c084fc]' : ''}`}
            >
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
                ? 'bg-[#1c2027] text-[#eceef2] font-medium border border-[#2e3440]'
                : 'text-[#8a93a2] font-medium border border-transparent hover:bg-[#1c2027]/70 hover:text-[#eceef2]'
            }`}
            onClick={() => setActiveView('search')}
          >
            {activeView === 'search' && !isSidebarCollapsed && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-gradient-to-b from-[#7c3aed] to-[#a855f7]" />
            )}
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              className={`shrink-0 ${activeView === 'search' ? 'text-[#c084fc]' : ''}`}
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            {!isSidebarCollapsed && <span className="truncate">Model Search</span>}
          </button>
        </nav>

        {activeView === 'chat' && !isSidebarCollapsed && (
          <div className="flex-1 min-h-0 flex flex-col gap-2 pt-3 border-t border-[#272c35]">
            <div className="flex items-center justify-between px-1">
              <span className="text-[12px] font-medium text-[#b4bcc8]">Chats</span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  className="inline-flex items-center justify-center p-1 rounded-md text-[#7d8694] hover:bg-[#1c2027] hover:text-[#eceef2] cursor-pointer transition-colors"
                  onClick={handleCreateFolder}
                  title="New Folder"
                  aria-label="New Folder"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
                    <line x1="12" y1="10" x2="12" y2="16" />
                    <line x1="9" y1="13" x2="15" y2="13" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center p-1 rounded-md text-[#7d8694] hover:bg-[#1c2027] hover:text-[#eceef2] cursor-pointer transition-colors"
                  onClick={() => void handleNewChat()}
                  title="New Chat"
                  aria-label="New Chat"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="relative flex items-center">
              <svg
                className="absolute left-2.5 text-[#7d8694] pointer-events-none"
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
                className="w-full py-1.5 pr-2.5 pl-7 rounded-md border border-[#272c35] bg-[#0f1114] text-[#eceef2] text-xs outline-none focus:border-[#3e4656] placeholder:text-[#68717f] transition-colors"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Search chats..."
              />
            </div>

            <div
              className="flex-1 overflow-y-auto flex flex-col gap-1 pr-0.5"
              onDragOver={(e) => {
                e.preventDefault()
                setDragOverFolderId('root')
              }}
              onDragLeave={() => setDragOverFolderId((prev) => (prev === 'root' ? null : prev))}
              onDrop={(e) => {
                e.preventDefault()
                setDragOverFolderId(null)
                const chatId = e.dataTransfer.getData('text/chat-id')
                if (chatId) {
                  handleMoveChatToFolder(chatId, undefined)
                }
              }}
            >
              {(() => {
                const renderChatRow = (chat: ChatThread, nested = false): React.JSX.Element => {
                  const isActive = chat.id === activeChat?.id
                  const isEditing = editingItem?.type === 'chat' && editingItem.id === chat.id

                  return (
                    <div
                      key={chat.id}
                      draggable={!isEditing}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/chat-id', chat.id)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      className={`relative group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer transition-colors ${
                        nested ? 'ml-3.5' : ''
                      } ${
                        isActive
                          ? 'bg-[#1c2027] text-[#eceef2] font-medium border border-[#2e3440]'
                          : 'text-[#b4bcc8] border border-transparent hover:bg-[#1c2027]/70 hover:text-[#eceef2]'
                      }`}
                      onClick={() => {
                        if (!isEditing) void handleSelectChat(chat)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setContextMenu({
                          target: {
                            type: 'chat',
                            chatId: chat.id,
                            currentFolderId: chat.folderId,
                            isPinned: Boolean(chat.pinned)
                          },
                          position: { x: e.clientX, y: e.clientY }
                        })
                      }}
                      title={chat.title}
                    >
                      {isEditing ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingValue}
                          onChange={(e) => setEditingValue(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={handleCommitRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCommitRename()
                            if (e.key === 'Escape') {
                              setEditingItem(null)
                              setEditingValue('')
                            }
                          }}
                          className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#14161b] border border-blue-500 text-white text-[12.5px] outline-none"
                        />
                      ) : (
                        <>
                          {isActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-[#7c3aed] to-[#a855f7] shrink-0" />
                          )}
                          <span className="truncate flex-1">{chat.title}</span>
                          <button
                            type="button"
                            className={`shrink-0 p-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                              isActive
                                ? 'text-[#b4bcc8] hover:text-[#eceef2] hover:bg-[#2a303b]'
                                : 'text-[#7d8694] hover:text-[#eceef2] hover:bg-[#2a303b]'
                            }`}
                            onClick={(e) => {
                              e.stopPropagation()
                              const rect = e.currentTarget.getBoundingClientRect()
                              setContextMenu({
                                target: {
                                  type: 'chat',
                                  chatId: chat.id,
                                  currentFolderId: chat.folderId,
                                  isPinned: Boolean(chat.pinned)
                                },
                                position: { x: rect.right + 4, y: rect.top }
                              })
                            }}
                            title="Chat options"
                            aria-label="Chat options"
                          >
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                              <circle cx="5" cy="12" r="1.8" />
                              <circle cx="12" cy="12" r="1.8" />
                              <circle cx="19" cy="12" r="1.8" />
                            </svg>
                          </button>
                        </>
                      )}
                    </div>
                  )
                }

                const pinnedChats = filteredChats.filter((c) => c.pinned)
                const unpinnedChats = filteredChats.filter((c) => !c.pinned)
                const rootChats = unpinnedChats.filter(
                  (c) => !c.folderId || !folders.some((f) => f.id === c.folderId)
                )

                if (filteredChats.length === 0 && folders.length === 0) {
                  return <div className="py-3 text-center text-xs text-gray-500">No matching chats</div>
                }

                return (
                  <>
                    {pinnedChats.length > 0 && (
                      <div className="flex flex-col gap-0.5 rounded-lg">
                        <div
                          className="group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[12.5px] text-[#b4bcc8] hover:bg-[#1c2027]/70 hover:text-[#eceef2] cursor-pointer transition-colors"
                          onClick={() => setIsPinnedFolderCollapsed((prev) => !prev)}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <svg
                              viewBox="0 0 24 24"
                              width="12"
                              height="12"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              className={`shrink-0 text-gray-500 transition-transform ${
                                isPinnedFolderCollapsed ? '' : 'rotate-90'
                              }`}
                            >
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                            <svg
                              viewBox="0 0 24 24"
                              width="14"
                              height="14"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="shrink-0 text-[#a855f7]"
                            >
                              <path d="M12 17v5" />
                              <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                            </svg>
                            <span className="truncate font-medium">Pinned</span>
                          </div>
                          <span className="text-[10px] text-gray-500 mr-0.5 shrink-0">
                            {pinnedChats.length}
                          </span>
                        </div>

                        {!isPinnedFolderCollapsed && (
                          <div className="flex flex-col gap-0.5">
                            {pinnedChats.map((chat) => renderChatRow(chat, true))}
                          </div>
                        )}
                      </div>
                    )}

                    {folders.map((folder) => {
                      const folderChats = unpinnedChats.filter((c) => c.folderId === folder.id)
                      if (chatSearch.trim() && folderChats.length === 0) return null
                      const isEditingFolder =
                        editingItem?.type === 'folder' && editingItem.id === folder.id
                      const isDragTarget = dragOverFolderId === folder.id

                      return (
                        <div
                          key={folder.id}
                          className={`flex flex-col gap-0.5 rounded-lg transition-colors ${
                            isDragTarget ? 'bg-[#a855f7]/15 ring-1 ring-[#a855f7]/50' : ''
                          }`}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            setDragOverFolderId(folder.id)
                          }}
                          onDragLeave={(e) => {
                            e.stopPropagation()
                            setDragOverFolderId((prev) => (prev === folder.id ? null : prev))
                          }}
                          onDrop={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            setDragOverFolderId(null)
                            const chatId = e.dataTransfer.getData('text/chat-id')
                            if (chatId) {
                              handleMoveChatToFolder(chatId, folder.id)
                            }
                          }}
                        >
                          <div
                            className="group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[12.5px] text-[#b4bcc8] hover:bg-[#1c2027]/70 hover:text-[#eceef2] cursor-pointer transition-colors"
                            onClick={() => {
                              if (!isEditingFolder) handleToggleFolderCollapse(folder.id)
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              setContextMenu({
                                target: { type: 'folder', folderId: folder.id },
                                position: { x: e.clientX, y: e.clientY }
                              })
                            }}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <svg
                                viewBox="0 0 24 24"
                                width="12"
                                height="12"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                className={`shrink-0 text-gray-500 transition-transform ${
                                  folder.isCollapsed ? '' : 'rotate-90'
                                }`}
                              >
                                <polyline points="9 18 15 12 9 6" />
                              </svg>
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className="shrink-0 text-amber-400/85"
                              >
                                <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
                              </svg>
                              {isEditingFolder ? (
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingValue}
                                  onChange={(e) => setEditingValue(e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  onBlur={handleCommitRename}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleCommitRename()
                                    if (e.key === 'Escape') {
                                      setEditingItem(null)
                                      setEditingValue('')
                                    }
                                  }}
                                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#14161b] border border-blue-500 text-white text-[12.5px] outline-none"
                                />
                              ) : (
                                <span className="truncate font-medium">{folder.name}</span>
                              )}
                            </div>

                            {!isEditingFolder && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <span className="text-[10px] text-gray-500 mr-0.5 group-hover:hidden">
                                  {folderChats.length}
                                </span>
                                <button
                                  type="button"
                                  className="hidden group-hover:inline-flex p-0.5 rounded text-gray-400 hover:text-gray-100 hover:bg-[#2b303d] cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    const rect = e.currentTarget.getBoundingClientRect()
                                    setContextMenu({
                                      target: { type: 'folder', folderId: folder.id },
                                      position: { x: rect.right + 4, y: rect.top }
                                    })
                                  }}
                                  title="Folder options"
                                  aria-label="Folder options"
                                >
                                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                    <circle cx="5" cy="12" r="1.8" />
                                    <circle cx="12" cy="12" r="1.8" />
                                    <circle cx="19" cy="12" r="1.8" />
                                  </svg>
                                </button>
                              </div>
                            )}
                          </div>

                          {!folder.isCollapsed && folderChats.length > 0 && (
                            <div className="flex flex-col gap-0.5">
                              {folderChats.map((chat) => renderChatRow(chat, true))}
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {rootChats.map((chat) => renderChatRow(chat, false))}

                    {filteredChats.length === 0 && (
                      <div className="py-3 text-center text-xs text-gray-500">No matching chats</div>
                    )}
                  </>
                )
              })()}
            </div>
          </div>
        )}

        {activeView === 'search' && !isSidebarCollapsed && (
          <div className="flex flex-col gap-4 pt-3 border-t border-[#272c35] overflow-y-auto">
            <div className="flex flex-col gap-1.5">
              <div className="px-2 text-[11.5px] font-medium text-[#7d8694]">
                Sort by
              </div>
              {(
                [
                  ['downloads', 'Most downloads'],
                  ['likes', 'Most likes'],
                  ['lastModified', 'Recently updated']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`flex items-center justify-between w-full px-2.5 py-1.5 rounded-md text-[12.5px] text-left cursor-pointer transition-colors ${
                    sort === key
                      ? 'bg-[#1c2027] text-[#eceef2] font-medium border border-[#2e3440]'
                      : 'text-[#8a93a2] border border-transparent hover:bg-[#1c2027]/70 hover:text-[#eceef2]'
                  }`}
                  onClick={() => setSort(key)}
                >
                  <span className="truncate">{label}</span>
                  {sort === key && <span className="text-[#eceef2] font-semibold">✓</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto pt-2.5 border-t border-[#272c35] shrink-0">
          {systemStats &&
            (() => {
              const hasGpu =
                typeof systemStats.gpuPercent === 'number' && Number.isFinite(systemStats.gpuPercent)
              const computeLabel = hasGpu ? 'GPU' : 'CPU'
              const computePercent = hasGpu ? systemStats.gpuPercent! : systemStats.cpuPercent
              const computeColor = hasGpu ? '#10b981' : '#5ba4cf'
              const computeTitle =
                hasGpu && systemStats.gpuName
                  ? `GPU (${systemStats.gpuName}) ${computePercent}%`
                  : `${computeLabel} ${computePercent}%`

              return isSidebarCollapsed ? (
                <div className="flex flex-col items-center gap-2.5 py-0.5">
                  <ResourceCircle
                    label={computeLabel}
                    percent={computePercent}
                    color={computeColor}
                    title={computeTitle}
                  />
                  <ResourceCircle
                    label="RAM"
                    percent={systemStats.ramPercent}
                    color="#a855f7"
                    title={`RAM ${formatGB(systemStats.ramUsedBytes)}/${formatGB(systemStats.ramTotalBytes)} GB (${systemStats.ramPercent}%)`}
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <ResourceGraph
                    label={computeLabel}
                    valueText={`${computePercent}%`}
                    history={computeHistory}
                    color={computeColor}
                    title={computeTitle}
                  />
                  <ResourceGraph
                    label="RAM"
                    valueText={`${formatGB(systemStats.ramUsedBytes)}/${formatGB(systemStats.ramTotalBytes)} GB (${systemStats.ramPercent}%)`}
                    history={ramHistory}
                    color="#a855f7"
                  />
                </div>
              )
            })()}
        </div>
      </aside>

      {!isSidebarCollapsed && (
        <div
          className="w-[3px] shrink-0 bg-[#1d2128] cursor-col-resize hover:bg-[#3e4656] active:bg-[#525c70] transition-colors"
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
            <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-2.5 bg-[#15181d] border-b border-[#272c35] shrink-0">
              <div className="min-w-0 flex items-center gap-2">
                {activeChat && activeChat.messages.length > 0 && (
                  <span className="text-[12.5px] font-medium text-[#7d8694] truncate max-w-[240px]">
                    {activeChat.title}
                  </span>
                )}
              </div>

              <div className="justify-self-center">
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2.5 w-[min(420px,44vw)] min-w-[260px] px-4 py-2 rounded-lg border border-[#3a4252] bg-[#222731] text-[#eceef2] text-[13px] font-medium shadow-sm cursor-pointer hover:bg-[#282e3a] hover:border-[#4b5568] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                  onClick={() => void toggleModelMenu()}
                  disabled={isLoadingModel || isGenerating}
                  title={modelName ?? 'Select a model to load (Ctrl+L)'}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isLoadingModel
                        ? 'bg-[#a855f7] animate-pulse'
                        : modelName
                          ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                          : 'bg-[#7d8694]'
                    }`}
                  />
                  {isLoadingModel ? (
                    <span className="truncate font-mono text-[12.5px]">Loading model...</span>
                  ) : modelName ? (
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <ModelIcon modelId={modelName} size={22} />
                      <span className="truncate font-mono text-[12.5px]">
                        {modelName.replace(/\.gguf$/i, '')}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <span>Select a model to load</span>
                      <span className="text-[11.5px] font-normal text-[#8a93a2]">(Ctrl+L)</span>
                    </span>
                  )}
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="text-[#9ca3af] shrink-0"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
              </div>

              <div className="min-w-0 justify-self-end flex items-center gap-2">
                <ChatSettingsPopover
                  temperature={temperature}
                  systemPrompt={systemPrompt}
                  defaultTemperature={DEFAULT_TEMPERATURE}
                  defaultSystemPrompt={DEFAULT_SYSTEM_PROMPT}
                  disabled={isGenerating}
                  onChangeTemperature={setTemperature}
                  onChangeSystemPrompt={setSystemPrompt}
                  onResetDefaults={() => {
                    setTemperature(DEFAULT_TEMPERATURE)
                    setSystemPrompt(DEFAULT_SYSTEM_PROMPT)
                  }}
                />
                {downloadManagerNode}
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

            <main
              ref={messagesContainerRef}
              onScroll={() => {
                const el = messagesContainerRef.current
                if (!el) return
                const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
                const isAtBottom = distanceFromBottom <= 80
                shouldAutoScrollRef.current = isAtBottom
                setShowScrollToBottom(!isAtBottom)
              }}
              className="flex-1 overflow-y-auto px-6 py-6 select-text"
            >
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <div className="max-w-md text-center flex flex-col items-center gap-3">
                    <img
                      src={talosLogo}
                      alt="TalosLLM"
                      className="w-36 h-36 object-contain drop-shadow-[0_0_16px_rgba(34,211,238,0.2)]"
                    />
                    <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em] text-[#eceef2]">
                      {modelName ? 'Ready for local inference' : 'No model loaded'}
                    </h2>
                    <p className="m-0 text-[13.5px] leading-relaxed text-[#8a93a2]">
                      {modelName
                        ? `Running ${modelName.replace(/\.gguf$/i, '')} on your machine. Send a message below to begin.`
                        : 'Choose a model from the top bar, open your Library, or search Hugging Face to download a GGUF model.'}
                    </p>
                    {!modelName && (
                      <div className="flex items-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => void toggleModelMenu()}
                          className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white text-[12.5px] font-semibold cursor-pointer hover:from-[#6d28d9] hover:to-[#9333ea] transition-colors"
                        >
                          Select a model
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveView('search')}
                          className="px-3.5 py-1.5 rounded-lg bg-[#1c2027] border border-[#2e3440] text-[#eceef2] text-[12.5px] font-medium cursor-pointer hover:bg-[#222730] transition-colors"
                        >
                          Browse models
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="w-full max-w-3xl mx-auto flex flex-col gap-6">
                  {messages.map((msg, index) => {
                    const isLastAssistant =
                      isGenerating && msg.role === 'assistant' && index === messages.length - 1
                    const displayContent = msg.content.replace(/^\s+/, '')
                    const assistantLabel = (msg.modelName ?? modelName ?? 'Assistant').replace(
                      /\.gguf$/i,
                      ''
                    )
                    const isCopied = copiedMessageId === msg.id

                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="flex w-full justify-end">
                          <div className="max-w-[80%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[#1c2027] border border-[#2e3440] text-[#eceef2] text-[14.5px] leading-relaxed whitespace-pre-wrap break-words">
                            {displayContent}
                          </div>
                        </div>
                      )
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col w-full items-start pl-3.5 border-l-2 transition-colors ${
                          isLastAssistant ? 'border-[#3e4656]' : 'border-[#272c35]'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-[11.5px] font-mono text-[#7d8694] mb-1.5">
                          <span>{assistantLabel}</span>
                          {isLastAssistant && (
                            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#8a93a2] animate-pulse" />
                          )}
                        </div>
                        <ChatMessageContent content={displayContent} />
                        {!isLastAssistant && displayContent && (
                          <div className="flex items-center gap-3 mt-2.5">
                            <button
                              type="button"
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs cursor-pointer transition-colors ${
                                isCopied
                                  ? 'text-emerald-400 bg-emerald-500/10'
                                  : 'text-[#7d8694] hover:text-[#eceef2] hover:bg-[#1c2027]'
                              }`}
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              title={isCopied ? 'Copied!' : 'Copy response'}
                              aria-label={isCopied ? 'Copied response' : 'Copy response'}
                            >
                              {isCopied ? (
                                <>
                                  <svg
                                    viewBox="0 0 24 24"
                                    width="14"
                                    height="14"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  >
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                  <span>Copied</span>
                                </>
                              ) : (
                                <svg
                                  viewBox="0 0 24 24"
                                  width="14"
                                  height="14"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                              )}
                            </button>
                            {msg.tokensPerSecond !== undefined && msg.tokensPerSecond > 0 && (
                              <span className="text-[11px] font-mono text-[#7d8694] tabular-nums">
                                {msg.tokensPerSecond.toFixed(1)} tok/s
                                {msg.tokenCount ? ` / ${msg.tokenCount} tokens` : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </main>

            {showScrollToBottom && messages.length > 0 && (
              <div className="flex justify-center pointer-events-none -mt-10 mb-2 z-10">
                <button
                  type="button"
                  onClick={() => {
                    shouldAutoScrollRef.current = true
                    setShowScrollToBottom(false)
                    const el = messagesContainerRef.current
                    if (el) {
                      el.scrollTo({
                        top: el.scrollHeight,
                        behavior: isGenerating ? 'auto' : 'smooth'
                      })
                    }
                  }}
                  className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1c2027]/95 border border-[#2e3440] text-[#eceef2] text-xs font-medium shadow-lg hover:bg-[#222730] hover:border-[#3e4656] cursor-pointer transition-colors"
                  aria-label="Scroll to bottom"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                  <span>Scroll to bottom</span>
                </button>
              </div>
            )}

            <footer className="px-6 pb-4 pt-2 shrink-0">
              <div className="w-full max-w-3xl mx-auto rounded-xl border border-[#272c35] bg-[#15181d] focus-within:border-[#3e4656] transition-colors flex flex-col">
                <textarea
                  ref={textareaRef}
                  className="w-full min-h-[40px] max-h-40 px-4 pt-3 pb-1.5 bg-transparent text-[#eceef2] text-[14px] leading-relaxed resize-none outline-none placeholder:text-[#68717f] disabled:opacity-55 disabled:cursor-not-allowed"
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    modelName
                      ? 'Send a message to the model...'
                      : 'Load a .gguf model first...'
                  }
                  disabled={!modelName || isLoadingModel}
                />

                <div className="flex items-center justify-between px-3 pb-2.5 pt-0.5">
                  <span className="text-[11.5px] text-[#68717f] pl-1 select-none">
                    Enter to send, Shift+Enter for new line
                  </span>

                  {isGenerating ? (
                    <button
                      type="button"
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-red-500/90 hover:bg-red-500 text-white cursor-pointer transition-colors"
                      onClick={() => void handleStop()}
                      title="Stop generation"
                      aria-label="Stop generation"
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                        <rect x="6" y="6" width="12" height="12" rx="2" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
                        !modelName || isLoadingModel || !input.trim()
                          ? 'bg-[#1c2027] text-[#5a6372] cursor-not-allowed'
                          : 'bg-gradient-to-r from-[#7c3aed] to-[#a855f7] text-white hover:from-[#6d28d9] hover:to-[#9333ea] cursor-pointer'
                      }`}
                      onClick={() => void handleSend()}
                      disabled={!modelName || isLoadingModel || !input.trim()}
                      title="Send message"
                      aria-label="Send message"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <line x1="12" y1="19" x2="12" y2="5" />
                        <polyline points="5 12 12 5 19 12" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            </footer>
          </div>
        ) : (
          <ModelSearchView
            mode={activeView}
            sort={sort}
            ramTotalBytes={systemStats?.ramTotalBytes}
            isBusyLoadingModel={isLoadingModel || isGenerating}
            downloads={downloads}
            libraryVersion={libraryVersion}
            onStartDownload={handleStartDownload}
            headerAction={downloadManagerNode}
            onLoadModel={loadModelFromPath}
            onSelectLocalFile={handleSelectModel}
          />
        )}
      </div>

      <ModelSelectorModal
        isOpen={isModelMenuOpen}
        models={libraryModels}
        loadedModelName={modelName}
        recentMap={modelRecencyMap}
        onClose={() => setIsModelMenuOpen(false)}
        onSelectModel={(modelPath) => void loadModelFromPath(modelPath)}
        onSelectCloudModel={(providerId, modelId, cloudModelName) =>
          void loadCloudModelFromProvider(providerId, modelId, cloudModelName)
        }
        onOpenLibrary={() => {
          setIsModelMenuOpen(false)
          setActiveView('library')
        }}
        onOpenSearch={() => {
          setIsModelMenuOpen(false)
          setActiveView('search')
        }}
        onSelectLocalFile={() => {
          setIsModelMenuOpen(false)
          void handleSelectModel()
        }}
      />

      <ChatContextMenu
        target={contextMenu?.target ?? null}
        position={contextMenu?.position ?? { x: 0, y: 0 }}
        folders={folders.map((f) => ({ id: f.id, name: f.name }))}
        onClose={() => setContextMenu(null)}
        onTogglePinChat={handleTogglePinChat}
        onRename={(target) => {
          if (target.type === 'chat') {
            const c = chats.find((item) => item.id === target.chatId)
            if (c) {
              setEditingItem({ type: 'chat', id: c.id })
              setEditingValue(c.title)
            }
          } else {
            const f = folders.find((item) => item.id === target.folderId)
            if (f) {
              setEditingItem({ type: 'folder', id: f.id })
              setEditingValue(f.name)
            }
          }
        }}
        onDuplicateChat={handleDuplicateChat}
        onMoveChatToFolder={handleMoveChatToFolder}
        onExportChat={(chatId, format) => void handleExportChat(chatId, format)}
        onNewChatInFolder={(folderId) => void handleNewChat(folderId)}
        onRequestDelete={(target) => {
          if (target.type === 'chat') {
            const c = chats.find((item) => item.id === target.chatId)
            if (c) {
              setDeleteConfirmTarget({ type: 'chat', id: c.id, title: c.title })
            }
          } else {
            const f = folders.find((item) => item.id === target.folderId)
            if (f) {
              setDeleteConfirmTarget({ type: 'folder', id: f.id, title: f.name })
            }
          }
        }}
      />

      {deleteConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDeleteConfirmTarget(null)
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete"
        >
          <div className="w-[400px] max-w-[92vw] rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <h3 className="m-0 text-[15px] font-semibold text-[#eceef2]">
                Delete {deleteConfirmTarget.type === 'folder' ? 'Folder' : 'Chat'}
              </h3>
              <p className="m-0 text-[13px] text-[#8a93a2] leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="text-[#eceef2] font-medium">
                  &ldquo;{deleteConfirmTarget.title}&rdquo;
                </span>
                ?
                {deleteConfirmTarget.type === 'folder'
                  ? ' Chats inside this folder will be moved out to the main list.'
                  : ' This action cannot be undone.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#2e3440] bg-[#1c2027] text-[#eceef2] text-[13px] font-medium cursor-pointer hover:bg-[#222730] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteConfirmTarget
                  setDeleteConfirmTarget(null)
                  if (target.type === 'chat') {
                    void handleDeleteChat(target.id)
                  } else {
                    handleDeleteFolder(target.id)
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 transition-colors"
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

export default App
