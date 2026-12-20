import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

export interface LoadModelResult {
  modelPath: string
  modelName: string
  providerName?: string
  isCloud?: boolean
}

export type CloudProviderPreset = 'openrouter'
export type CloudApiFormat = 'openai'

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

export interface SendMessageOptions {
  temperature?: number
  systemPrompt?: string
}

export interface DonePayload {
  aborted: boolean
  error?: string
  tokenCount?: number
  tokensPerSecond?: number
  durationSeconds?: number
}

export interface SystemStats {
  cpuPercent: number
  gpuPercent: number | null
  gpuName?: string
  ramUsedBytes: number
  ramTotalBytes: number
  ramPercent: number
}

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

export type ChatExportFormat = 'md' | 'txt' | 'pdf'

export interface ExportChatPayload {
  format: ChatExportFormat
  title: string
  messages: Array<{ role: 'user' | 'assistant'; content: string; modelName?: string }>
}

export interface LocalLLMAPI {
  selectModel: () => Promise<string | null>
  loadModel: (path: string, systemPrompt?: string) => Promise<LoadModelResult>
  loadCloudModel: (
    providerId: string,
    modelId: string,
    modelName?: string,
    systemPrompt?: string
  ) => Promise<LoadModelResult>
  listCloudProviders: () => Promise<PublicCloudProvider[]>
  saveCloudProvider: (input: {
    id?: string
    preset?: CloudProviderPreset
    name?: string
    apiKey?: string
  }) => Promise<PublicCloudProvider>
  deleteCloudProvider: (id: string) => Promise<void>
  fetchCloudModels: (providerId: string) => Promise<CloudModelInfo[]>
  sendMessage: (
    prompt: string,
    options?: SendMessageOptions
  ) => Promise<{
    aborted: boolean
    tokenCount: number
    tokensPerSecond: number
    durationSeconds: number
  }>
  stopGeneration: () => Promise<void>
  resetChat: (systemPrompt?: string) => Promise<void>
  syncChatHistory: (
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    systemPrompt?: string
  ) => Promise<void>
  onToken: (callback: (token: string) => void) => () => void
  onDone: (callback: (payload: DonePayload) => void) => () => void
  onModelLoaded: (callback: (result: LoadModelResult) => void) => () => void
  getSystemStats: () => Promise<SystemStats>
  openModelSearch: () => Promise<void>
  searchHFModels: (
    query: string,
    sort?: HFSortOption,
    cursor?: string | null
  ) => Promise<HFSearchResult>
  getHFModelDetails: (repoId: string) => Promise<HFModelDetails>
  listDownloadedModels: () => Promise<DownloadedModelInfo[]>
  deleteDownloadedModel: (modelPath: string) => Promise<void>
  downloadHFModel: (url: string, filename: string) => Promise<DownloadedModelInfo | null>
  pauseHFDownload: (filename: string) => Promise<void>
  cancelHFDownload: (filename: string) => Promise<void>
  onHFDownloadProgress: (callback: (progress: DownloadProgress) => void) => () => void
  exportChat: (payload: ExportChatPayload) => Promise<{ canceled: boolean; filePath?: string }>
}

// Custom APIs for renderer
const api: LocalLLMAPI = {
  selectModel: () => ipcRenderer.invoke('dialog:select-model'),
  loadModel: (path: string, systemPrompt?: string) =>
    ipcRenderer.invoke('llm:load-model', path, systemPrompt),
  loadCloudModel: (
    providerId: string,
    modelId: string,
    modelName?: string,
    systemPrompt?: string
  ) => ipcRenderer.invoke('llm:load-cloud-model', providerId, modelId, modelName, systemPrompt),
  listCloudProviders: () => ipcRenderer.invoke('cloud:list-providers'),
  saveCloudProvider: (input: {
    id?: string
    preset?: CloudProviderPreset
    name?: string
    apiKey?: string
  }) => ipcRenderer.invoke('cloud:save-provider', input),
  deleteCloudProvider: (id: string) => ipcRenderer.invoke('cloud:delete-provider', id),
  fetchCloudModels: (providerId: string) => ipcRenderer.invoke('cloud:fetch-models', providerId),
  sendMessage: (prompt: string, options?: SendMessageOptions) =>
    ipcRenderer.invoke('llm:send-message', prompt, options),
  stopGeneration: () => ipcRenderer.invoke('llm:stop-generation'),
  resetChat: (systemPrompt?: string) => ipcRenderer.invoke('llm:reset-chat', systemPrompt),
  syncChatHistory: (
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    systemPrompt?: string
  ) => ipcRenderer.invoke('llm:sync-history', messages, systemPrompt),
  onToken: (callback: (token: string) => void) => {
    const listener = (_event: IpcRendererEvent, token: string): void => {
      callback(token)
    }
    ipcRenderer.on('llm:token', listener)
    return () => {
      ipcRenderer.removeListener('llm:token', listener)
    }
  },
  onDone: (callback: (payload: DonePayload) => void) => {
    const listener = (_event: IpcRendererEvent, payload: DonePayload): void => {
      callback(payload)
    }
    ipcRenderer.on('llm:done', listener)
    return () => {
      ipcRenderer.removeListener('llm:done', listener)
    }
  },
  onModelLoaded: (callback: (result: LoadModelResult) => void) => {
    const listener = (_event: IpcRendererEvent, result: LoadModelResult): void => {
      callback(result)
    }
    ipcRenderer.on('llm:model-loaded', listener)
    return () => {
      ipcRenderer.removeListener('llm:model-loaded', listener)
    }
  },
  getSystemStats: () => ipcRenderer.invoke('system:get-stats'),
  openModelSearch: () => ipcRenderer.invoke('window:open-model-search'),
  searchHFModels: (query: string, sort?: HFSortOption, cursor?: string | null) =>
    ipcRenderer.invoke('hf:search-models', query, sort, cursor),
  getHFModelDetails: (repoId: string) => ipcRenderer.invoke('hf:get-model-details', repoId),
  listDownloadedModels: () => ipcRenderer.invoke('hf:list-downloaded'),
  deleteDownloadedModel: (modelPath: string) => ipcRenderer.invoke('hf:delete-model', modelPath),
  downloadHFModel: (url: string, filename: string) =>
    ipcRenderer.invoke('hf:download-model', url, filename),
  pauseHFDownload: (filename: string) => ipcRenderer.invoke('hf:pause-download', filename),
  cancelHFDownload: (filename: string) => ipcRenderer.invoke('hf:cancel-download', filename),
  onHFDownloadProgress: (callback: (progress: DownloadProgress) => void) => {
    const listener = (_event: IpcRendererEvent, progress: DownloadProgress): void => {
      callback(progress)
    }
    ipcRenderer.on('hf:download-progress', listener)
    return () => {
      ipcRenderer.removeListener('hf:download-progress', listener)
    }
  },
  exportChat: (payload: ExportChatPayload) => ipcRenderer.invoke('chat:export', payload)
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
