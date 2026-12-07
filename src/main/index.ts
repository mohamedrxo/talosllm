import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { llmService, type SendMessageOptions } from './llm'
import { getSystemStats } from './systemStats'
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
  ipcMain.handle('hf:search-models', async (_event, query: string, sort?: HFSortOption) => {
    return await huggingFaceService.searchModels(query, sort)
  })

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
