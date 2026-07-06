// Точка входа Electron main-процесса: создаёт окно, регистрирует IPC,
// корректно останавливает сервер чата при выходе.

import { app, BrowserWindow, session, shell } from 'electron'
import { join } from 'path'
import { registerIpc } from './ipc/registerIpc'
import { ServerManager } from './server/ServerManager'

const serverManager = new ServerManager()

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1150,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: 'Radmin LAN Chat',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())

  // Внешние ссылки открываем в системном браузере, а не внутри окна.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // electron-vite подставляет URL dev-сервера в dev-режиме.
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // Разрешаем доступ к микрофону для записи голосовых сообщений (getUserMedia).
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media')
  })
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media')

  registerIpc(serverManager)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Останавливаем сервер (сброс БД на диск, закрытие сокетов) перед выходом.
app.on('before-quit', async (event) => {
  if (serverManager.isRunning()) {
    event.preventDefault()
    await serverManager.stop()
    app.exit(0)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
