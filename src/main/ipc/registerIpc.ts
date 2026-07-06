// Регистрация IPC-обработчиков: сетевые утилиты и управление сервером.
// Renderer вызывает их через безопасный мост window.api (см. preload).

import { ipcMain } from 'electron'
import { listIPv4Interfaces, findFreePort } from '../utils/network'
import { ServerManager, type StartServerOptions } from '../server/ServerManager'
import { DEFAULT_PORT } from '@shared/constants'

export function registerIpc(manager: ServerManager): void {
  ipcMain.handle('net:list-interfaces', () => {
    return listIPv4Interfaces()
  })

  ipcMain.handle('net:find-port', async (_event, startPort?: number) => {
    return findFreePort(startPort ?? DEFAULT_PORT)
  })

  ipcMain.handle('server:start', async (_event, opts: StartServerOptions) => {
    return manager.start(opts)
  })

  ipcMain.handle('server:stop', async () => {
    return manager.stop()
  })
}
