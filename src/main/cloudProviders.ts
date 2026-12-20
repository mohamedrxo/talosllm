import { app, net, safeStorage } from 'electron'
import fs from 'fs/promises'
import path from 'path'

export type CloudProviderPreset = 'openrouter'
export type CloudApiFormat = 'openai'

export interface CloudProviderConfig {
  id: string
  preset: CloudProviderPreset
  name: string
  baseUrl: string
  apiFormat: CloudApiFormat
  apiKey: string
}

export interface PublicCloudProvider {
  id: string
  preset: CloudProviderPreset
  name: string
  baseUrl: string
  apiFormat: CloudApiFormat
  hasApiKey: boolean
  maskedKey: string
}

export interface CloudModelInfo {
  id: string
  name: string
  providerId: string
  providerName: string
  contextLength?: number
  isFree: boolean
}

interface StoredProviderRecord {
  id: string
  preset: CloudProviderPreset
  name: string
  baseUrl: string
  apiFormat: CloudApiFormat
  encryptedKey?: string
  plainKey?: string
}

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
const DEFAULT_MAX_TOKENS = 4096

function getStoragePath(): string {
  return path.join(app.getPath('userData'), 'cloud-providers.json')
}

function maskApiKey(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) return ''
  if (trimmed.length <= 8) return '••••••••'
  return `${trimmed.slice(0, 5)}••••${trimmed.slice(-4)}`
}

function encryptKey(apiKey: string): { encryptedKey?: string; plainKey?: string } {
  if (!apiKey) return {}
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const buf = safeStorage.encryptString(apiKey)
      return { encryptedKey: buf.toString('base64') }
    }
  } catch {
    // Fallback to plain storage if safeStorage is unavailable
  }
  return { plainKey: apiKey }
}

function decryptKey(record: StoredProviderRecord): string {
  if (record.encryptedKey) {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(record.encryptedKey, 'base64'))
      }
    } catch {
      return ''
    }
  }
  return record.plainKey ?? ''
}

async function readRecords(): Promise<StoredProviderRecord[]> {
  try {
    const raw = await fs.readFile(getStoragePath(), 'utf8')
    const parsed = JSON.parse(raw) as StoredProviderRecord[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((r) => r.preset === 'openrouter')
  } catch {
    return []
  }
}

async function writeRecords(records: StoredProviderRecord[]): Promise<void> {
  const filePath = getStoragePath()
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, JSON.stringify(records, null, 2), 'utf8')
}

function formatFetchError(err: unknown, context: string): Error {
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: unknown }).cause as
      | (Error & { code?: string; errors?: Array<{ code?: string; message?: string }> })
      | undefined
    const details: string[] = []
    if (cause?.code) details.push(cause.code)
    if (cause?.message) details.push(cause.message)
    if (Array.isArray(cause?.errors)) {
      const sub = cause.errors
        .map((e) => e.code || e.message)
        .filter(Boolean)
        .join(', ')
      if (sub) details.push(sub)
    }
    if (details.length > 0) {
      return new Error(`${context}: ${err.message} (${details.join(' - ')})`)
    }
    return new Error(`${context}: ${err.message}`)
  }
  return new Error(`${context}: Unknown network error`)
}

export async function listCloudProviders(): Promise<PublicCloudProvider[]> {
  const records = await readRecords()
  return records.map((r) => {
    const key = decryptKey(r)
    return {
      id: r.id,
      preset: 'openrouter',
      name: r.name || 'OpenRouter',
      baseUrl: OPENROUTER_BASE_URL,
      apiFormat: 'openai',
      hasApiKey: Boolean(key),
      maskedKey: maskApiKey(key)
    }
  })
}

export async function getCloudProviderById(id: string): Promise<CloudProviderConfig | null> {
  const records = await readRecords()
  const found = records.find((r) => r.id === id)
  if (!found) return null
  return {
    id: found.id,
    preset: 'openrouter',
    name: found.name || 'OpenRouter',
    baseUrl: OPENROUTER_BASE_URL,
    apiFormat: 'openai',
    apiKey: decryptKey(found)
  }
}

export async function saveCloudProvider(input: {
  id?: string
  preset?: CloudProviderPreset
  name?: string
  apiKey?: string
}): Promise<PublicCloudProvider> {
  const records = await readRecords()
  const id = input.id?.trim() || `provider-openrouter-${Date.now()}`
  const existing = records.find((r) => r.id === id)

  const resolvedName = input.name?.trim() || 'OpenRouter'
  const nextApiKey =
    input.apiKey !== undefined && input.apiKey.trim() !== ''
      ? input.apiKey.trim()
      : existing
        ? decryptKey(existing)
        : ''

  if (!nextApiKey) {
    throw new Error('OpenRouter API key is required.')
  }

  const keyPayload = encryptKey(nextApiKey)
  const record: StoredProviderRecord = {
    id,
    preset: 'openrouter',
    name: resolvedName,
    baseUrl: OPENROUTER_BASE_URL,
    apiFormat: 'openai',
    ...keyPayload
  }

  const nextRecords = existing
    ? records.map((r) => (r.id === id ? record : r))
    : [...records, record]

  await writeRecords(nextRecords)

  return {
    id: record.id,
    preset: 'openrouter',
    name: record.name,
    baseUrl: OPENROUTER_BASE_URL,
    apiFormat: 'openai',
    hasApiKey: true,
    maskedKey: maskApiKey(nextApiKey)
  }
}

export async function deleteCloudProvider(id: string): Promise<void> {
  const records = await readRecords()
  const next = records.filter((r) => r.id !== id)
  await writeRecords(next)
}

export async function fetchCloudModels(providerId: string): Promise<CloudModelInfo[]> {
  const provider = await getCloudProviderById(providerId)
  if (!provider) {
    throw new Error('OpenRouter configuration not found.')
  }
  if (!provider.apiKey) {
    throw new Error('No OpenRouter API key configured.')
  }

  let res: Response
  try {
    res = await net.fetch(`${OPENROUTER_BASE_URL}/models`, {
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        'HTTP-Referer': 'https://github.com/mohamedrxo/talosllm',
        'X-Title': 'TalosLLM'
      }
    })
  } catch (err) {
    throw formatFetchError(err, 'Failed to connect to OpenRouter')
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(
      `Failed to fetch OpenRouter models (HTTP ${res.status})${body ? `: ${body.slice(0, 160)}` : ''}`
    )
  }

  const data = (await res.json()) as {
    data?: Array<{
      id: string
      name?: string
      context_length?: number
      architecture?: {
        modality?: string
        output_modalities?: string[]
      }
      pricing?: {
        prompt?: string
        completion?: string
        image?: string
        audio?: string
        request?: string
      }
    }>
  }
  const models = Array.isArray(data.data) ? data.data : []

  return models
    .filter((m) => {
      const outputModalities = m.architecture?.output_modalities
      if (Array.isArray(outputModalities) && outputModalities.length > 0) {
        return outputModalities.includes('text')
      }
      if (m.architecture?.modality) {
        return m.architecture.modality.includes('->text')
      }
      return true
    })
    .map((m) => {
      const isFree =
        m.id.endsWith(':free') ||
        m.id === 'openrouter/free' ||
        /\(free\)/i.test(m.name ?? '')

      return {
        id: m.id,
        name: m.name || m.id,
        providerId: provider.id,
        providerName: provider.name,
        contextLength: m.context_length,
        isFree
      }
    })
    .filter((m) => m.isFree)
    .sort((a, b) => {
      if (a.id === 'openrouter/free') return -1
      if (b.id === 'openrouter/free') return 1
      return a.name.localeCompare(b.name)
    })
}

export interface StreamCloudChatParams {
  provider: CloudProviderConfig
  modelId: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  systemPrompt?: string
  temperature?: number
  signal: AbortSignal
  onToken: (token: string) => void
}

async function postOpenRouterChat(params: {
  apiKey: string
  modelId: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  temperature?: number
  maxTokens: number
  signal: AbortSignal
}): Promise<Response> {
  const body: Record<string, unknown> = {
    model: params.modelId,
    messages: params.messages,
    max_tokens: params.maxTokens,
    stream: true,
    stream_options: { include_usage: true }
  }
  if (typeof params.temperature === 'number' && Number.isFinite(params.temperature)) {
    body.temperature = params.temperature
  }

  return net.fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${params.apiKey}`,
      'HTTP-Referer': 'https://github.com/mohamedrxo/talosllm',
      'X-Title': 'TalosLLM'
    },
    body: JSON.stringify(body),
    signal: params.signal
  })
}

export async function streamCloudChat(params: StreamCloudChatParams): Promise<{
  aborted: boolean
  tokenCount: number
  tokensPerSecond: number
  durationSeconds: number
}> {
  const { provider, modelId, messages, systemPrompt, temperature, signal, onToken } = params

  const startMs = performance.now()
  let firstTokenAt: number | null = null
  let assistantText = ''
  let usageCompletionTokens = 0

  const recordToken = (text: string): void => {
    if (!text) return
    if (firstTokenAt === null) {
      firstTokenAt = performance.now()
    }
    assistantText += text
    onToken(text)
  }

  const apiMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = []
  if (systemPrompt) {
    apiMessages.push({ role: 'system', content: systemPrompt })
  }
  for (const m of messages) {
    apiMessages.push({ role: m.role, content: m.content })
  }

  let res: Response
  try {
    res = await postOpenRouterChat({
      apiKey: provider.apiKey,
      modelId,
      messages: apiMessages,
      temperature,
      maxTokens: DEFAULT_MAX_TOKENS,
      signal
    })
  } catch (err) {
    if (signal.aborted) {
      return { aborted: true, tokenCount: 0, tokensPerSecond: 0, durationSeconds: 0 }
    }
    throw formatFetchError(err, 'OpenRouter request failed')
  }

  // If OpenRouter reports HTTP 402 ("can only afford N tokens"), retry once with a smaller max_tokens.
  if (res.status === 402) {
    const errText = await res.text().catch(() => '')
    const affordMatch = errText.match(/can only afford\s+(\d+)/i)
    const affordable = affordMatch ? Number.parseInt(affordMatch[1], 10) : 0
    if (affordable >= 256 && affordable < DEFAULT_MAX_TOKENS) {
      try {
        res = await postOpenRouterChat({
          apiKey: provider.apiKey,
          modelId,
          messages: apiMessages,
          temperature,
          maxTokens: Math.max(128, affordable - 64),
          signal
        })
      } catch (err) {
        if (signal.aborted) {
          return { aborted: true, tokenCount: 0, tokensPerSecond: 0, durationSeconds: 0 }
        }
        throw formatFetchError(err, 'OpenRouter request failed')
      }
    } else {
      throw new Error(
        `OpenRouter API error (HTTP 402)${errText ? `: ${errText.slice(0, 220)}` : ''}`
      )
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(
      `OpenRouter API error (HTTP ${res.status})${errText ? `: ${errText.slice(0, 220)}` : ''}`
    )
  }

  await consumeSseStream(res, signal, (dataStr) => {
    if (dataStr === '[DONE]') return
    try {
      const parsed = JSON.parse(dataStr) as {
        choices?: Array<{ delta?: { content?: string } }>
        usage?: {
          completion_tokens?: number
          completion_tokens_details?: { reasoning_tokens?: number }
        }
        error?: { message?: string }
      }
      if (parsed.error?.message) {
        throw new Error(parsed.error.message)
      }
      const deltaText = parsed.choices?.[0]?.delta?.content
      if (deltaText) {
        recordToken(deltaText)
      }
      if (typeof parsed.usage?.completion_tokens === 'number') {
        const reasoningTokens = parsed.usage.completion_tokens_details?.reasoning_tokens ?? 0
        const visibleTokens = parsed.usage.completion_tokens - reasoningTokens
        usageCompletionTokens =
          visibleTokens > 0 ? visibleTokens : parsed.usage.completion_tokens
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('JSON')) {
        throw err
      }
    }
  })

  const estimatedTokens = assistantText.length > 0 ? Math.max(1, Math.round(assistantText.length / 4)) : 0
  const tokenCount = usageCompletionTokens || estimatedTokens
  const endMs = performance.now()
  const durationSeconds =
    firstTokenAt !== null
      ? Math.max(0.001, (endMs - firstTokenAt) / 1000)
      : Math.max(0.001, (endMs - startMs) / 1000)
  const tokensPerSecond =
    durationSeconds > 0 && tokenCount > 0 ? Number((tokenCount / durationSeconds).toFixed(1)) : 0

  return {
    aborted: signal.aborted,
    tokenCount,
    tokensPerSecond,
    durationSeconds: Number(durationSeconds.toFixed(2))
  }
}

async function consumeSseStream(
  res: Response,
  signal: AbortSignal,
  onData: (dataStr: string) => void
): Promise<void> {
  if (!res.body) return
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        if (trimmed.startsWith('data:')) {
          const dataStr = trimmed.slice(5).trim()
          if (dataStr) {
            onData(dataStr)
          }
        }
      }
    }
  } catch (err) {
    if (signal.aborted) return
    throw err
  } finally {
    reader.releaseLock()
  }
}
