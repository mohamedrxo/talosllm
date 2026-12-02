import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { llmService, type SendMessageOptions } from './llm'
import { getSystemStats } from './systemStats'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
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

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')
  console.log('hello worls');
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
    return await llmService.loadModel(modelPath, systemPrompt)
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
          event.sender.send('llm:done', { aborted: result.aborted })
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

  ipcMain.handle('system:get-stats', () => {
    return getSystemStats()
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
  void llmService.dispose()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
