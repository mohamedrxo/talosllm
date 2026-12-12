import { app, net } from 'electron'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync
} from 'fs'
import { basename, join, resolve } from 'path'
import { Readable } from 'stream'
import type { ReadableStream as WebReadableStream } from 'stream/web'

export type HFSortOption = 'downloads' | 'likes' | 'lastModified'

export interface HFModelSummary {
  id: string
  displayName: string
  author: string
  downloads: number
  likes: number
  lastModified: string | null
  tags: string[]
}

export interface HFSearchResult {
  models: HFModelSummary[]
  nextCursor: string | null
}

export interface HFGgufFile {
  filename: string
  sizeBytes: number
  quantization: string | null
  downloadUrl: string
}

export interface HFModelDetails {
  id: string
  displayName: string
  author: string
  downloads: number
  likes: number
  lastModified: string | null
  architecture: string | null
  contextLength: number | null
  params: string | null
  tags: string[]
  readme: string | null
  files: HFGgufFile[]
}

export interface DownloadedModelInfo {
  name: string
  displayName: string
  path: string
  sizeBytes: number
  quantization: string | null
  arch: string
  params: string | null
  publisher: string
  modifiedAt: string
}

export type DownloadStatus = 'downloading' | 'paused' | 'completed' | 'error'

export interface DownloadProgress {
  filename: string
  downloadedBytes: number
  totalBytes: number
  percent: number
  bytesPerSecond: number
  status: DownloadStatus
}

interface HFApiModelItem {
  id: string
  downloads?: number
  likes?: number
  lastModified?: string
  tags?: string[]
}

interface HFApiSibling {
  rfilename: string
  size?: number
  lfs?: {
    size?: number
  }
}

interface HFApiRepoDetails {
  id?: string
  author?: string
  downloads?: number
  likes?: number
  lastModified?: string
  tags?: string[]
  gguf?: {
    architecture?: string
    context_length?: number
    total?: number
  }
  config?: {
    model_type?: string
  }
  siblings?: HFApiSibling[]
}

const QUANT_PATTERN =
  /(?:^|[-_.])(IQ[1-4]_(?:XXS|XS|S|M|NL)|Q[2-8]_[01K](?:_[SML])?|BF16|FP16|F16|FP32|F32)(?:[-_.](?:of-\d+)|\.gguf|$)/i

const PARAMS_PATTERN = /(\d+(?:\.\d+)?)\s*[bB](?![a-zA-Z])/

function parseQuantization(filename: string): string | null {
  const match = filename.match(QUANT_PATTERN)
  return match ? match[1].toUpperCase() : null
}

function formatDisplayName(repoId: string): string {
  const namePart = repoId.includes('/') ? repoId.split('/')[1] : repoId
  return namePart
    .replace(/[-_]?gguf$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

function extractNextCursor(linkHeader: string | null): string | null {
  if (!linkHeader) return null
  const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/i)
  if (!match) return null
  try {
    const url = new URL(match[1], 'https://huggingface.co')
    return url.searchParams.get('cursor')
  } catch {
    return null
  }
}

function formatParamsCount(total?: number, repoId?: string): string | null {
  if (total && total > 0) {
    const billions = total / 1e9
    if (billions >= 1) {
      return `${billions.toFixed(billions >= 10 ? 0 : 1).replace(/\.0$/, '')}B`
    }
    const millions = total / 1e6
    return `${Math.round(millions)}M`
  }
  if (repoId) {
    const match = repoId.match(PARAMS_PATTERN)
    if (match) {
      return `${match[1]}B`
    }
  }
  return null
}

function extractInterestingTags(tags: string[] = [], repoId = ''): string[] {
  const lowerTags = new Set(tags.map((t) => t.toLowerCase()))
  const lowerId = repoId.toLowerCase()
  const result: string[] = []

  if (
    lowerTags.has('vision') ||
    lowerTags.has('image-text-to-text') ||
    lowerTags.has('multimodal') ||
    /[-_]vl(?:[-_]|$)|vision/.test(lowerId)
  ) {
    result.push('vision')
  }
  if (lowerTags.has('tool-use') || lowerTags.has('function-calling') || lowerId.includes('tool')) {
    result.push('tool-use')
  }
  if (
    lowerTags.has('reasoning') ||
    lowerTags.has('thinking') ||
    /deepseek-r1|qwq|thinking|reasoning/.test(lowerId)
  ) {
    result.push('reasoning')
  }
  if (lowerTags.has('code') || /coder|codellama|codestral|starcoder/.test(lowerId)) {
    result.push('code')
  }
  if (lowerTags.has('math') || lowerId.includes('math')) {
    result.push('math')
  }
  if (lowerTags.has('multilingual')) {
    result.push('multilingual')
  }
  if (
    lowerTags.has('conversational') ||
    lowerTags.has('text-generation') ||
    /instruct|chat/.test(lowerId)
  ) {
    result.push('conversational')
  }

  return result.slice(0, 5)
}

function stripYamlFrontmatter(markdown: string): string {
  return markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim()
}

async function safeFetch(url: string, init?: RequestInit): Promise<Response> {
  if (!net.isOnline()) {
    throw new Error('OFFLINE: No internet connection. Please check your network and try again.')
  }

  try {
    return await fetch(url, init)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err
    }
    throw new Error(
      'OFFLINE: Unable to connect to Hugging Face. Please check your internet connection.',
      { cause: err }
    )
  }
}

function inferArchFromName(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.includes('qwen3')) return 'qwen3'
  if (lower.includes('qwen')) return 'qwen2'
  if (lower.includes('llama')) return 'llama'
  if (lower.includes('gemma')) return 'gemma'
  if (lower.includes('phi')) return 'phi3'
  if (lower.includes('mistral') || lower.includes('mixtral')) return 'mistral'
  if (lower.includes('deepseek')) return 'deepseek2'
  if (lower.includes('gpt2')) return 'gpt2'
  if (lower.includes('gpt')) return 'gpt'
  return 'gguf'
}

function inferPublisherFromName(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.includes('llama') || lower.includes('meta')) return 'Meta'
  if (lower.includes('qwen')) return 'Qwen'
  if (lower.includes('gemma') || lower.includes('google')) return 'Google'
  if (lower.includes('phi') || lower.includes('microsoft')) return 'Microsoft'
  if (lower.includes('mistral') || lower.includes('mixtral')) return 'Mistral'
  if (lower.includes('deepseek')) return 'DeepSeek'
  if (lower.includes('unsloth')) return 'Unsloth'
  return 'Local'
}

function formatModelFileDisplayName(filename: string): string {
  return filename
    .replace(/\.gguf$/i, '')
    .replace(/[-_.](?:IQ[1-4]_(?:XXS|XS|S|M|NL)|Q[2-8]_[01K](?:_[SML])?|BF16|FP16|F16|FP32|F32)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

function buildDownloadedModelInfo(filename: string, fullPath: string, sizeBytes: number, mtime: Date): DownloadedModelInfo {
  return {
    name: filename,
    displayName: formatModelFileDisplayName(filename) || filename,
    path: fullPath,
    sizeBytes,
    quantization: parseQuantization(filename),
    arch: inferArchFromName(filename),
    params: formatParamsCount(undefined, filename),
    publisher: inferPublisherFromName(filename),
    modifiedAt: mtime.toISOString()
  }
}

class HuggingFaceService {
  private activeDownloads = new Map<
    string,
    { controller: AbortController; paused: boolean; deleted: boolean }
  >()

  getModelsDir(): string {
    const dir = join(app.getPath('userData'), 'models')
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true })
    }
    return dir
  }

  listDownloadedModels(): DownloadedModelInfo[] {
    const dir = this.getModelsDir()
    const entries = readdirSync(dir, { withFileTypes: true })
    const models: DownloadedModelInfo[] = []

    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.gguf')) {
        const fullPath = join(dir, entry.name)
        const stats = statSync(fullPath)
        models.push(buildDownloadedModelInfo(entry.name, fullPath, stats.size, stats.mtime))
      }
    }

    return models.sort((a, b) => a.name.localeCompare(b.name))
  }

  deleteDownloadedModel(modelPath: string): void {
    const modelsDir = resolve(this.getModelsDir())
    const targetPath = resolve(modelPath)
    if (!targetPath.startsWith(modelsDir + '/') && !targetPath.startsWith(modelsDir + '\\')) {
      throw new Error('Cannot delete files outside the models directory.')
    }
    if (existsSync(targetPath)) {
      unlinkSync(targetPath)
    }
  }

  async searchModels(
    query: string,
    sort: HFSortOption = 'downloads',
    cursor?: string | null
  ): Promise<HFSearchResult> {
    const trimmed = query.trim()
    const params = new URLSearchParams({
      filter: 'gguf',
      sort,
      direction: '-1',
      limit: '25'
    })
    if (trimmed) {
      params.set('search', trimmed)
    }
    if (cursor) {
      params.set('cursor', cursor)
    }

    const response = await safeFetch(`https://huggingface.co/api/models?${params.toString()}`)
    if (!response.ok) {
      throw new Error(`Hugging Face search failed (${response.status} ${response.statusText})`)
    }

    const nextCursor = extractNextCursor(response.headers.get('link'))
    const data = (await response.json()) as HFApiModelItem[]
    const models = data.map((item) => {
      const author = item.id.includes('/') ? item.id.split('/')[0] : 'huggingface'
      return {
        id: item.id,
        displayName: formatDisplayName(item.id),
        author,
        downloads: item.downloads ?? 0,
        likes: item.likes ?? 0,
        lastModified: item.lastModified ?? null,
        tags: extractInterestingTags(item.tags, item.id)
      }
    })

    return { models, nextCursor }
  }

  async getModelDetails(repoId: string): Promise<HFModelDetails> {
    const cleanRepoId = repoId
      .trim()
      .replace(/^https?:\/\/huggingface\.co\//, '')
      .replace(/\/+$/, '')
    const parts = cleanRepoId.split('/').filter(Boolean)
    if (parts.length !== 2) {
      throw new Error('Invalid model ID. Expected format: owner/model-name')
    }

    const encodedRepo = `${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`

    const [metaRes, readmeRes] = await Promise.all([
      safeFetch(`https://huggingface.co/api/models/${encodedRepo}?blobs=true`),
      safeFetch(`https://huggingface.co/${encodedRepo}/raw/main/README.md`).catch(() => null)
    ])

    if (!metaRes.ok) {
      throw new Error(`Failed to fetch model details (${metaRes.status} ${metaRes.statusText})`)
    }

    const data = (await metaRes.json()) as HFApiRepoDetails
    const siblings = data.siblings ?? []

    const files: HFGgufFile[] = siblings
      .filter((s) => s.rfilename.toLowerCase().endsWith('.gguf'))
      .map((s) => {
        const encodedPath = s.rfilename
          .split('/')
          .map((segment) => encodeURIComponent(segment))
          .join('/')
        return {
          filename: basename(s.rfilename),
          sizeBytes: s.size ?? s.lfs?.size ?? 0,
          quantization: parseQuantization(s.rfilename),
          downloadUrl: `https://huggingface.co/${encodedRepo}/resolve/main/${encodedPath}`
        }
      })
      .sort((a, b) => a.sizeBytes - b.sizeBytes)

    let readme: string | null = null
    if (readmeRes && readmeRes.ok) {
      const rawText = await readmeRes.text()
      const cleaned = stripYamlFrontmatter(rawText)
      readme = cleaned.length > 0 ? cleaned.slice(0, 12000) : null
    }

    const resolvedId = data.id ?? `${parts[0]}/${parts[1]}`

    return {
      id: resolvedId,
      displayName: formatDisplayName(resolvedId),
      author: data.author ?? parts[0],
      downloads: data.downloads ?? 0,
      likes: data.likes ?? 0,
      lastModified: data.lastModified ?? null,
      architecture: data.gguf?.architecture ?? data.config?.model_type ?? null,
      contextLength: data.gguf?.context_length ?? null,
      params: formatParamsCount(data.gguf?.total, resolvedId),
      tags: extractInterestingTags(data.tags, resolvedId),
      readme,
      files
    }
  }

  async downloadModel(
    url: string,
    filename: string,
    onProgress: (progress: DownloadProgress) => void
  ): Promise<DownloadedModelInfo | null> {
    const safeName = basename(filename.trim())
    if (!safeName.toLowerCase().endsWith('.gguf')) {
      throw new Error('Filename must end with .gguf')
    }

    if (this.activeDownloads.has(safeName)) {
      throw new Error(`Download already in progress for ${safeName}.`)
    }

    const modelsDir = this.getModelsDir()
    const finalPath = join(modelsDir, safeName)
    const partPath = `${finalPath}.part`

    const controller = new AbortController()
    const entry = { controller, paused: false, deleted: false }
    this.activeDownloads.set(safeName, entry)
    const signal = controller.signal

    try {
      let resumeFromBytes = existsSync(partPath) ? statSync(partPath).size : 0
      const headers: Record<string, string> = {}
      if (resumeFromBytes > 0) {
        headers.Range = `bytes=${resumeFromBytes}-`
      }

      let response = await safeFetch(url, { signal, redirect: 'follow', headers })
      if (response.status === 416 && resumeFromBytes > 0) {
        if (existsSync(partPath)) {
          try {
            unlinkSync(partPath)
          } catch {
            // Ignore cleanup errors
          }
        }
        resumeFromBytes = 0
        response = await safeFetch(url, { signal, redirect: 'follow' })
      }

      if (!response.ok) {
        throw new Error(`Download failed (${response.status} ${response.statusText})`)
      }
      if (!response.body) {
        throw new Error('Response body is empty.')
      }

      const isResumed = resumeFromBytes > 0 && response.status === 206
      if (!isResumed) {
        resumeFromBytes = 0
      }

      let totalBytes = 0
      const contentRange = response.headers.get('content-range')
      if (isResumed && contentRange) {
        const match = /\/(\d+)$/.exec(contentRange)
        if (match) {
          totalBytes = Number(match[1])
        }
      }
      if (totalBytes === 0) {
        const contentLength = Number(response.headers.get('content-length') ?? 0)
        totalBytes = contentLength > 0 ? resumeFromBytes + contentLength : 0
      }

      let downloadedBytes = resumeFromBytes
      let sessionBytes = 0
      const startTime = Date.now()
      let lastEmit = 0

      const nodeStream = Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>)
      const fileStream = createWriteStream(partPath, { flags: isResumed ? 'a' : 'w' })

      await new Promise<void>((resolvePromise, rejectPromise) => {
        const cleanupAndReject = (err: Error): void => {
          fileStream.destroy()
          nodeStream.destroy()
          if (!entry.paused && existsSync(partPath)) {
            try {
              unlinkSync(partPath)
            } catch {
              // Ignore cleanup errors
            }
          }
          rejectPromise(err)
        }

        nodeStream.on('data', (chunk: Buffer) => {
          downloadedBytes += chunk.length
          sessionBytes += chunk.length
          const now = Date.now()
          if (now - lastEmit >= 150 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
            lastEmit = now
            const elapsedSec = Math.max(0.1, (now - startTime) / 1000)
            onProgress({
              filename: safeName,
              downloadedBytes,
              totalBytes,
              percent:
                totalBytes > 0
                  ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
                  : 0,
              bytesPerSecond: Math.round(sessionBytes / elapsedSec),
              status: 'downloading'
            })
          }
        })

        nodeStream.on('error', (err) => cleanupAndReject(err))
        fileStream.on('error', (err) => cleanupAndReject(err))
        fileStream.on('finish', () => resolvePromise())

        nodeStream.pipe(fileStream)
      })

      renameSync(partPath, finalPath)
      const finalStats = statSync(finalPath)
      onProgress({
        filename: safeName,
        downloadedBytes: finalStats.size,
        totalBytes: finalStats.size,
        percent: 100,
        bytesPerSecond: 0,
        status: 'completed'
      })

      return buildDownloadedModelInfo(safeName, finalPath, finalStats.size, finalStats.mtime)
    } catch (err) {
      if (entry.deleted) {
        if (existsSync(partPath)) {
          try {
            unlinkSync(partPath)
          } catch {
            // Ignore cleanup errors
          }
        }
        return null
      }
      if (entry.paused) {
        const currentBytes = existsSync(partPath) ? statSync(partPath).size : 0
        onProgress({
          filename: safeName,
          downloadedBytes: currentBytes,
          totalBytes: 0,
          percent: 0,
          bytesPerSecond: 0,
          status: 'paused'
        })
        return null
      }
      throw err
    } finally {
      this.activeDownloads.delete(safeName)
    }
  }

  pauseDownload(filename: string): void {
    const safeName = basename(filename.trim())
    const entry = this.activeDownloads.get(safeName)
    if (entry && !entry.controller.signal.aborted) {
      entry.paused = true
      entry.controller.abort()
    }
  }

  cancelDownload(filename: string): void {
    const safeName = basename(filename.trim())
    const entry = this.activeDownloads.get(safeName)
    if (entry) {
      entry.deleted = true
      if (!entry.controller.signal.aborted) {
        entry.controller.abort()
      }
      return
    }

    const partPath = `${join(this.getModelsDir(), safeName)}.part`
    if (existsSync(partPath)) {
      try {
        unlinkSync(partPath)
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  cancelAllDownloads(): void {
    for (const filename of Array.from(this.activeDownloads.keys())) {
      this.cancelDownload(filename)
    }
  }
}

export const huggingFaceService = new HuggingFaceService()
