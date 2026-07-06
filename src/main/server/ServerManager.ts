// Управляет жизненным циклом единственного экземпляра ChatServer в main-процессе.
// Renderer дергает start/stop через IPC.

import { join } from 'path'
import { app } from 'electron'
import { ChatServer } from './ChatServer'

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

export class ServerManager {
  private server: ChatServer | null = null

  isRunning(): boolean {
    return this.server !== null
  }

  async start(opts: StartServerOptions): Promise<StartServerResult> {
    if (this.server) await this.stop()

    // История чата и вложения хранятся в пользовательской директории приложения.
    const userData = app.getPath('userData')
    const dbPath = join(userData, 'chat-history.sqlite')
    const attachmentsDir = join(userData, 'attachments')

    const server = new ChatServer({
      host: '0.0.0.0', // слушаем на всех интерфейсах, включая адаптер Radmin VPN
      port: opts.port,
      hostNickname: opts.nickname,
      password: opts.password,
      dbPath,
      attachmentsDir
    })

    try {
      await server.start()
      this.server = server
      return { ok: true, port: opts.port }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  async stop(): Promise<{ ok: boolean }> {
    if (this.server) {
      await this.server.stop()
      this.server = null
    }
    return { ok: true }
  }
}
