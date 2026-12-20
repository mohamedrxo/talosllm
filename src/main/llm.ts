import { basename } from 'path'
import type {
  ChatHistoryItem,
  Llama,
  LlamaChatSession,
  LlamaContext,
  LlamaModel
} from 'node-llama-cpp'

export interface LoadModelResult {
  modelPath: string
  modelName: string
}

export interface SendMessageOptions {
  temperature?: number
  systemPrompt?: string
}

class LocalLLMService {
  private llama: Llama | null = null
  private llamaInitPromise: Promise<Llama> | null = null
  private model: LlamaModel | null = null
  private context: LlamaContext | null = null
  private session: LlamaChatSession | null = null
  private currentModelPath: string | null = null
  private currentSystemPrompt: string | undefined = undefined
  private abortController: AbortController | null = null
  private generating = false

  private async ensureLlama(): Promise<Llama> {
    if (this.llama) {
      return this.llama
    }
    if (!this.llamaInitPromise) {
      this.llamaInitPromise = (async () => {
        const { getLlama } = await import('node-llama-cpp')
        const instance = await getLlama()
        this.llama = instance
        return instance
      })()
    }
    return this.llamaInitPromise
  }

  async getGpuCompatibility(): Promise<{
    compatible: boolean
    backend: string | false
    deviceNames: string[]
  }> {
    try {
      const llama = await this.ensureLlama()
      const compatible = Boolean(llama.gpu) && llama.supportsGpuOffloading
      const deviceNames = compatible ? await llama.getGpuDeviceNames() : []
      return {
        compatible,
        backend: llama.gpu,
        deviceNames
      }
    } catch {
      return {
        compatible: false,
        backend: false,
        deviceNames: []
      }
    }
  }

  async loadModel(modelPath: string, systemPrompt?: string): Promise<LoadModelResult> {
    if (this.generating) {
      this.stopGeneration()
    }

    await this.disposeModelResources()

    const { LlamaChatSession } = await import('node-llama-cpp')
    const llama = await this.ensureLlama()

    this.model = await llama.loadModel({ modelPath })
    this.context = await this.model.createContext()

    const normalizedPrompt = systemPrompt?.trim() || undefined
    this.session = new LlamaChatSession({
      contextSequence: this.context.getSequence(),
      systemPrompt: normalizedPrompt
    })

    this.currentModelPath = modelPath
    this.currentSystemPrompt = normalizedPrompt

    return {
      modelPath,
      modelName: basename(modelPath)
    }
  }

  async sendMessage(
    prompt: string,
    options: SendMessageOptions,
    onToken: (token: string) => void
  ): Promise<{
    aborted: boolean
    tokenCount: number
    tokensPerSecond: number
    durationSeconds: number
  }> {
    if (!this.session || !this.context) {
      throw new Error('No model loaded. Please select a .gguf model first.')
    }

    if (this.generating) {
      throw new Error('Generation is already in progress.')
    }

    const normalizedPrompt = options.systemPrompt?.trim() || undefined
    // If systemPrompt changed, update the session cleanly (recreate if no user turns yet, or rewrite system item).
    const history = this.session.getChatHistory()
    const hasUserMessages = history.some((item) => item.type === 'user')
    if (normalizedPrompt !== this.currentSystemPrompt) {
      if (!hasUserMessages) {
        await this.recreateSession(normalizedPrompt)
      } else {
        const withoutSystem = history.filter((item) => item.type !== 'system')
        const updatedHistory: ChatHistoryItem[] = normalizedPrompt
          ? [{ type: 'system', text: normalizedPrompt }, ...withoutSystem]
          : withoutSystem
        this.session.setChatHistory(updatedHistory)
        this.currentSystemPrompt = normalizedPrompt
      }
    }

    this.generating = true
    this.abortController = new AbortController()
    const signal = this.abortController.signal

    let tokenCount = 0
    let chunkCount = 0
    let firstTokenAt: number | null = null

    try {
      const responseText = await this.session.prompt(prompt, {
        temperature: options.temperature,
        signal,
        stopOnAbortSignal: true,
        onToken: (tokens) => {
          if (firstTokenAt === null) {
            firstTokenAt = performance.now()
          }
          tokenCount += tokens.length
        },
        onTextChunk: (chunk) => {
          if (firstTokenAt === null) {
            firstTokenAt = performance.now()
          }
          chunkCount += 1
          onToken(chunk)
        }
      })

      if (tokenCount === 0) {
        tokenCount =
          responseText && this.model
            ? this.model.tokenize(responseText).length || chunkCount
            : chunkCount
      }

      const durationSeconds =
        firstTokenAt !== null ? Math.max(0.001, (performance.now() - firstTokenAt) / 1000) : 0
      const tokensPerSecond =
        durationSeconds > 0 && tokenCount > 0
          ? Number((tokenCount / durationSeconds).toFixed(1))
          : 0

      return {
        aborted: signal.aborted,
        tokenCount,
        tokensPerSecond,
        durationSeconds: Number(durationSeconds.toFixed(2))
      }
    } finally {
      this.generating = false
      this.abortController = null
    }
  }

  stopGeneration(): void {
    if (this.abortController && !this.abortController.signal.aborted) {
      this.abortController.abort()
    }
  }

  async resetChat(systemPrompt?: string): Promise<void> {
    if (this.generating) {
      this.stopGeneration()
    }

    if (!this.context) {
      this.currentSystemPrompt = systemPrompt?.trim() || undefined
      return
    }

    const normalizedPrompt =
      systemPrompt !== undefined ? systemPrompt.trim() || undefined : this.currentSystemPrompt

    await this.recreateSession(normalizedPrompt)
  }

  async syncChatHistory(
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    systemPrompt?: string
  ): Promise<void> {
    if (this.generating) {
      this.stopGeneration()
    }

    if (!this.context || !this.session) {
      return
    }

    const normalizedPrompt =
      systemPrompt !== undefined ? systemPrompt.trim() || undefined : this.currentSystemPrompt

    const history: ChatHistoryItem[] = []
    if (normalizedPrompt) {
      history.push({ type: 'system', text: normalizedPrompt })
    }
    for (const msg of messages) {
      if (msg.role === 'user') {
        history.push({ type: 'user', text: msg.content })
      } else if (msg.content) {
        history.push({ type: 'model', response: [msg.content] })
      }
    }

    this.session.setChatHistory(history)
    this.currentSystemPrompt = normalizedPrompt
  }

  getModelInfo(): LoadModelResult | null {
    if (!this.currentModelPath) return null
    return {
      modelPath: this.currentModelPath,
      modelName: basename(this.currentModelPath)
    }
  }

  async dispose(): Promise<void> {
    this.stopGeneration()
    await this.disposeModelResources()
    if (this.llama) {
      await this.llama.dispose()
      this.llama = null
    }
  }

  private async recreateSession(systemPrompt?: string): Promise<void> {
    if (!this.context) return

    const { LlamaChatSession } = await import('node-llama-cpp')

    if (this.session) {
      this.session.dispose({ disposeSequence: true })
      this.session = null
    }

    this.session = new LlamaChatSession({
      contextSequence: this.context.getSequence(),
      systemPrompt
    })
    this.currentSystemPrompt = systemPrompt
  }

  private async disposeModelResources(): Promise<void> {
    if (this.session) {
      this.session.dispose({ disposeSequence: true })
      this.session = null
    }
    if (this.context) {
      await this.context.dispose()
      this.context = null
    }
    if (this.model) {
      await this.model.dispose()
      this.model = null
    }
    this.currentModelPath = null
  }
}

export const llmService = new LocalLLMService()
