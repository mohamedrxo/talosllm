import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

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

// Custom APIs for renderer
const api: LocalLLMAPI = {
  selectModel: () => ipcRenderer.invoke('dialog:select-model'),
  loadModel: (path: string, systemPrompt?: string) =>
    ipcRenderer.invoke('llm:load-model', path, systemPrompt),
  sendMessage: (prompt: string, options?: SendMessageOptions) =>
    ipcRenderer.invoke('llm:send-message', prompt, options),
  stopGeneration: () => ipcRenderer.invoke('llm:stop-generation'),
  resetChat: (systemPrompt?: string) => ipcRenderer.invoke('llm:reset-chat', systemPrompt),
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
  getSystemStats: () => ipcRenderer.invoke('system:get-stats')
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
