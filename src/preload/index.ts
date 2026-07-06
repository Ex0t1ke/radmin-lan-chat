// Безопасный мост между renderer и main. Renderer не имеет прямого доступа
// к Node — только к перечисленным здесь методам через window.api.

import { contextBridge, ipcRenderer } from 'electron'

export interface NetInterface {
  name: string
  address: string
}

export interface StartServerOptions {
  nickname: string
  port: number
  password?: string
}

export interface StartServerResult {
  ok: boolean
  port?: number
  error?: string
}

const api = {
  listInterfaces: (): Promise<NetInterface[]> => ipcRenderer.invoke('net:list-interfaces'),
  findPort: (startPort?: number): Promise<number> =>
    ipcRenderer.invoke('net:find-port', startPort),
  startServer: (opts: StartServerOptions): Promise<StartServerResult> =>
    ipcRenderer.invoke('server:start', opts),
  stopServer: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('server:stop')
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
