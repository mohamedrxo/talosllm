import { useEffect, useRef, useState } from 'react'

type SystemStats = Awaited<ReturnType<typeof window.api.getSystemStats>>

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

function formatGB(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(1)
}

function App(): React.JSX.Element {
  const [modelName, setModelName] = useState<string | null>(null)
  const [isLoadingModel, setIsLoadingModel] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [temperature, setTemperature] = useState(0.7)
  const [systemPrompt, setSystemPrompt] = useState('You are a helpful, concise AI assistant.')
  const [showSettings, setShowSettings] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null)

  const messagesEndRef = useRef<HTMLDivElement | null>(null)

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

    return () => {
      removeTokenListener()
      removeDoneListener()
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

  const handleSelectModel = async (): Promise<void> => {
    if (isLoadingModel || isGenerating) return
    setError(null)

    try {
      const selectedPath = await window.api.selectModel()
      if (!selectedPath) return

      setIsLoadingModel(true)
      const result = await window.api.loadModel(selectedPath, systemPrompt)
      setModelName(result.modelName)
      setMessages([])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model.')
    } finally {
      setIsLoadingModel(false)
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
        temperature,
        systemPrompt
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
      await window.api.resetChat(systemPrompt)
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
    <div className="app-shell">
      <header className="top-bar">
        <div className="model-status">
          <span
            className={`status-dot ${isLoadingModel ? 'loading' : modelName ? 'loaded' : ''}`}
          />
          <span className="model-name" title={modelName ?? undefined}>
            {isLoadingModel ? 'Loading model...' : modelName ? modelName : 'No .gguf model loaded'}
          </span>
        </div>

        {systemStats && (
          <div className="system-stats" title="System CPU and RAM usage">
            <span className={`stat-pill ${systemStats.cpuPercent >= 85 ? 'stat-high' : ''}`}>
              CPU {systemStats.cpuPercent}%
            </span>
            <span className={`stat-pill ${systemStats.ramPercent >= 85 ? 'stat-high' : ''}`}>
              RAM {formatGB(systemStats.ramUsedBytes)}/{formatGB(systemStats.ramTotalBytes)} GB (
              {systemStats.ramPercent}%)
            </span>
          </div>
        )}

        <div className="top-actions">
          <button
            type="button"
            className={`btn ${showSettings ? 'btn-active' : ''}`}
            onClick={() => setShowSettings((prev) => !prev)}
          >
            Settings
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void handleNewChat()}
            disabled={isLoadingModel || messages.length === 0}
          >
            New Chat
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleSelectModel()}
            disabled={isLoadingModel || isGenerating}
          >
            {isLoadingModel ? 'Loading...' : 'Select .gguf Model'}
          </button>
        </div>
      </header>

      {showSettings && (
        <section className="settings-panel">
          <div className="setting-item temperature">
            <label className="setting-label" htmlFor="temperature-slider">
              <span>Temperature</span>
              <span className="setting-value">{temperature.toFixed(1)}</span>
            </label>
            <input
              id="temperature-slider"
              className="range-input"
              type="range"
              min="0"
              max="2"
              step="0.1"
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
            />
          </div>

          <div className="setting-item system-prompt">
            <label className="setting-label" htmlFor="system-prompt-input">
              <span>System Prompt (applied on New Chat)</span>
            </label>
            <input
              id="system-prompt-input"
              className="system-input"
              type="text"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Optional system prompt..."
            />
          </div>
        </section>
      )}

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
                : 'Click "Select .gguf Model" above to load a local model (e.g. Llama 3.2 1B, Qwen 2.5 1.5B, or Phi-3 Mini).'}
            </p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isLastAssistant =
              isGenerating && msg.role === 'assistant' && index === messages.length - 1
            return (
              <div key={msg.id} className={`message-row ${msg.role}`}>
                <div className="message-bubble">
                  <div className="message-role">{msg.role === 'user' ? 'You' : 'Assistant'}</div>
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
  )
}

export default App
