import { ElectronAPI } from '@electron-toolkit/preload'

export interface LoadModelResult {
  modelPath: string
  modelName: string
}

export interface SendMessageOptions {
  temperature?: number
  systemPrompt?: string
}

export interface DonePayload {
  aborted: boolean
  error?: string
}

export interface SystemStats {
  cpuPercent: number
  ramUsedBytes: number
  ramTotalBytes: number
  ramPercent: number
}

export interface LocalLLMAPI {
  selectModel: () => Promise<string | null>
  loadModel: (path: string, systemPrompt?: string) => Promise<LoadModelResult>
  sendMessage: (prompt: string, options?: SendMessageOptions) => Promise<{ aborted: boolean }>
  stopGeneration: () => Promise<void>
  resetChat: (systemPrompt?: string) => Promise<void>
  onToken: (callback: (token: string) => void) => () => void
  onDone: (callback: (payload: DonePayload) => void) => () => void
  getSystemStats: () => Promise<SystemStats>
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: LocalLLMAPI
  }
}
