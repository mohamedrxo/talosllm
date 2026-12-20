import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { writeFileSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/talos-icon-nobg.png?asset'
import { llmService, type SendMessageOptions } from './llm'
import { getSystemStats } from './systemStats'
import {
  deleteCloudProvider,
  fetchCloudModels,
  listCloudProviders,
  saveCloudProvider,
  type CloudProviderPreset
} from './cloudProviders'
import { huggingFaceService, type HFSortOption } from './huggingface'

let mainWindow: BrowserWindow | null = null
let modelSearchWindow: BrowserWindow | null = null

function createWindow(): void {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 1160,
    height: 760,
    minWidth: 880,
    minHeight: 580,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    if (modelSearchWindow && !modelSearchWindow.isDestroyed()) {
      modelSearchWindow.close()
    }
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function openModelSearchWindow(): void {
  if (modelSearchWindow && !modelSearchWindow.isDestroyed()) {
    if (modelSearchWindow.isMinimized()) {
      modelSearchWindow.restore()
    }
    modelSearchWindow.focus()
    return
  }

  modelSearchWindow = new BrowserWindow({
    width: 1080,
    height: 740,
    minWidth: 820,
    minHeight: 560,
    title: 'Model Search',
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  modelSearchWindow.on('ready-to-show', () => {
    modelSearchWindow?.show()
  })

  modelSearchWindow.on('closed', () => {
    modelSearchWindow = null
  })

  modelSearchWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const url = new URL(process.env['ELECTRON_RENDERER_URL'])
    url.searchParams.set('window', 'model-search')
    modelSearchWindow.loadURL(url.toString())
  } else {
    modelSearchWindow.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { window: 'model-search' }
    })
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.talosllm.app')
  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC handlers for local LLM
  ipcMain.handle('dialog:select-model', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Select a GGUF Model',
      properties: ['openFile'],
      filters: [{ name: 'GGUF Models', extensions: ['gguf'] }]
    }
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return result.filePaths[0]
  })

  ipcMain.handle('llm:load-model', async (_event, modelPath: string, systemPrompt?: string) => {
    const result = await llmService.loadModel(modelPath, systemPrompt)
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('llm:model-loaded', result)
      }
    }
    return result
  })

  ipcMain.handle(
    'llm:load-cloud-model',
    async (
      _event,
      providerId: string,
      modelId: string,
      modelName?: string,
      systemPrompt?: string
    ) => {
      const result = await llmService.loadCloudModel(providerId, modelId, modelName, systemPrompt)
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('llm:model-loaded', result)
        }
      }
      return result
    }
  )

  ipcMain.handle('cloud:list-providers', async () => {
    return await listCloudProviders()
  })

  ipcMain.handle(
    'cloud:save-provider',
    async (
      _event,
      input: {
        id?: string
        preset?: CloudProviderPreset
        name?: string
        apiKey?: string
      }
    ) => {
      return await saveCloudProvider(input)
    }
  )

  ipcMain.handle('cloud:delete-provider', async (_event, id: string) => {
    await deleteCloudProvider(id)
  })

  ipcMain.handle('cloud:fetch-models', async (_event, providerId: string) => {
    return await fetchCloudModels(providerId)
  })

  ipcMain.handle(
    'llm:send-message',
    async (event, prompt: string, options: SendMessageOptions = {}) => {
      try {
        const result = await llmService.sendMessage(prompt, options, (token) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('llm:token', token)
          }
        })

        if (!event.sender.isDestroyed()) {
          event.sender.send('llm:done', {
            aborted: result.aborted,
            tokenCount: result.tokenCount,
            tokensPerSecond: result.tokensPerSecond,
            durationSeconds: result.durationSeconds
          })
        }
        return result
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown generation error'
        if (!event.sender.isDestroyed()) {
          event.sender.send('llm:done', { aborted: false, error: message })
        }
        throw error
      }
    }
  )

  ipcMain.handle('llm:stop-generation', () => {
    llmService.stopGeneration()
  })

  ipcMain.handle('llm:reset-chat', async (_event, systemPrompt?: string) => {
    await llmService.resetChat(systemPrompt)
  })

  ipcMain.handle(
    'llm:sync-history',
    async (
      _event,
      messages: Array<{ role: 'user' | 'assistant'; content: string }>,
      systemPrompt?: string
    ) => {
      await llmService.syncChatHistory(messages, systemPrompt)
    }
  )

  ipcMain.handle('system:get-stats', () => {
    return getSystemStats()
  })

  ipcMain.handle('window:open-model-search', () => {
    openModelSearchWindow()
  })

  // Hugging Face model discovery & download handlers
  ipcMain.handle(
    'hf:search-models',
    async (_event, query: string, sort?: HFSortOption, cursor?: string | null) => {
      return await huggingFaceService.searchModels(query, sort, cursor)
    }
  )

  ipcMain.handle('hf:get-model-details', async (_event, repoId: string) => {
    return await huggingFaceService.getModelDetails(repoId)
  })

  ipcMain.handle('hf:list-downloaded', () => {
    return huggingFaceService.listDownloadedModels()
  })

  ipcMain.handle('hf:delete-model', (_event, modelPath: string) => {
    huggingFaceService.deleteDownloadedModel(modelPath)
  })

  ipcMain.handle('hf:download-model', async (event, url: string, filename: string) => {
    return await huggingFaceService.downloadModel(url, filename, (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('hf:download-progress', progress)
      }
    })
  })

  ipcMain.handle('hf:pause-download', (_event, filename: string) => {
    huggingFaceService.pauseDownload(filename)
  })

  ipcMain.handle('hf:cancel-download', (_event, filename: string) => {
    huggingFaceService.cancelDownload(filename)
  })

  ipcMain.handle(
    'chat:export',
    async (
      event,
      payload: {
        format: 'md' | 'txt' | 'pdf'
        title: string
        messages: Array<{ role: 'user' | 'assistant'; content: string; modelName?: string }>
      }
    ) => {
      const win = BrowserWindow.fromWebContents(event.sender) ?? mainWindow
      if (!win) return { canceled: true }

      const safeTitle =
        payload.title
          .replace(/[^a-z0-9-_ ]/gi, '_')
          .trim()
          .slice(0, 60) || 'chat'

      const ext = payload.format
      const filterName =
        ext === 'md' ? 'Markdown' : ext === 'txt' ? 'Text File' : 'PDF Document'

      const result = await dialog.showSaveDialog(win, {
        title: `Export Chat as ${filterName}`,
        defaultPath: `${safeTitle}.${ext}`,
        filters: [{ name: filterName, extensions: [ext] }]
      })

      if (result.canceled || !result.filePath) {
        return { canceled: true }
      }

      if (ext === 'md') {
        const lines = [`# ${payload.title}`, '']
        for (const m of payload.messages) {
          const speaker =
            m.role === 'user' ? 'User' : (m.modelName?.replace(/\.gguf$/i, '') ?? 'Assistant')
          lines.push(`### ${speaker}`, '', m.content.trim(), '')
        }
        writeFileSync(result.filePath, lines.join('\n'), 'utf-8')
      } else if (ext === 'txt') {
        const lines = payload.messages.map((m) => {
          const speaker = m.role === 'user' ? 'User' : 'Assistant'
          return `${speaker}:\n${m.content.trim()}`
        })
        writeFileSync(result.filePath, lines.join('\n\n---\n\n'), 'utf-8')
      } else {
        const escapeHtml = (str: string): string =>
          str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')

        const bodyHtml = payload.messages
          .map((m) => {
            const speaker =
              m.role === 'user'
                ? 'User'
                : escapeHtml(m.modelName?.replace(/\.gguf$/i, '') ?? 'Assistant')
            return `<div class="msg ${m.role}"><div class="role">${speaker}</div><pre>${escapeHtml(m.content.trim())}</pre></div>`
          })
          .join('')

        const html = `<!doctype html><html><head><meta charset="utf-8"><style>
          body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:32px;color:#111;line-height:1.5}
          h1{font-size:20px;margin:0 0 20px;border-bottom:1px solid #ddd;padding-bottom:8px}
          .msg{margin-bottom:16px;padding:12px 14px;border-radius:8px;background:#f7f8fa}
          .msg.user{background:#eef2ff}
          .role{font-size:12px;font-weight:700;color:#444;margin-bottom:6px}
          pre{white-space:pre-wrap;word-break:break-word;font-family:inherit;margin:0;font-size:13px}
        </style></head><body><h1>${escapeHtml(payload.title)}</h1>${bodyHtml}</body></html>`

        const pdfWin = new BrowserWindow({ show: false })
        try {
          await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
          const pdfBuffer = await pdfWin.webContents.printToPDF({ printBackground: true })
          writeFileSync(result.filePath, pdfBuffer)
        } finally {
          pdfWin.close()
        }
      }

      return { canceled: false, filePath: result.filePath }
    }
  )

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('will-quit', () => {
  huggingFaceService.cancelAllDownloads()
  void llmService.dispose()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
