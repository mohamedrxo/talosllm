import { ElectronAPI } from '@electron-toolkit/preload'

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

declare global {
  interface Window {
    electron: ElectronAPI
    api: LocalLLMAPI
  }
}
