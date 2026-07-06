// Авторитетный сервер чата: Socket.IO поверх http.Server + SQLite-история.
//
// Модель доступа реализована через встроенные "rooms" Socket.IO:
// сокет присоединяется ТОЛЬКО к тем комнатам, к которым имеет доступ,
// поэтому сообщения группы физически не доставляются посторонним.

import { createServer, type Server as HttpServer } from 'http'
import { readFileSync } from 'fs'
import { Server as IOServer, type Socket } from 'socket.io'
import { ChatDatabase } from './database'
import { sanitizeText, sanitizeGroupName, isValidNickname } from '@shared/validation'
import { MAX_MESSAGE_LENGTH, MAX_FILE_SIZE, TYPING_TIMEOUT_MS } from '@shared/constants'
import type {
  Ack,
  ClientToServerEvents,
  CreateGroupPayload,
  DownloadResult,
  JoinPayload,
  JoinResult,
  OutgoingAttachment,
  Room,
  SendMessagePayload,
  ServerToClientEvents,
  User
} from '@shared/protocol'

export interface ChatServerOptions {
  host: string
  port: number
  hostNickname: string
  password?: string
  dbPath: string
  attachmentsDir: string
}

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>

export class ChatServer {
  private http!: HttpServer
  private io!: IOServer<ClientToServerEvents, ServerToClientEvents>
  private readonly db: ChatDatabase
  private readonly opts: ChatServerOptions

  private readonly nickToSocket = new Map<string, string>()
  private readonly socketToNick = new Map<string, string>()

  // Кто печатает в какой комнате: roomId -> (nickname -> таймер авто-сброса).
  private readonly typing = new Map<string, Map<string, NodeJS.Timeout>>()

  constructor(opts: ChatServerOptions) {
    this.opts = opts
    this.db = new ChatDatabase(opts.dbPath, opts.attachmentsDir)
  }

  async start(): Promise<void> {
    await this.db.init()
    this.http = createServer()
    this.io = new IOServer(this.http, {
      cors: { origin: '*' },
      // Разрешаем крупные бинарные сообщения (файлы/голосовые) с запасом.
      maxHttpBufferSize: MAX_FILE_SIZE + 1024 * 1024
    })
    this.registerHandlers()

    await new Promise<void>((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          reject(new Error(`Порт ${this.opts.port} уже занят`))
        } else if (err.code === 'EADDRNOTAVAIL') {
          reject(new Error(`Адрес ${this.opts.host} недоступен на этой машине`))
        } else {
          reject(err)
        }
      }
      this.http.once('error', onError)
      this.http.listen(this.opts.port, this.opts.host, () => {
        this.http.off('error', onError)
        resolve()
      })
    })
  }

  async stop(): Promise<void> {
    for (const roomMap of this.typing.values()) {
      for (const timer of roomMap.values()) clearTimeout(timer)
    }
    this.typing.clear()

    if (this.io) {
      this.io.emit('server:error', { message: 'Сервер остановлен' })
      this.io.disconnectSockets(true)
      await new Promise<void>((res) => this.io.close(() => res()))
    }
    if (this.http && this.http.listening) {
      await new Promise<void>((res) => this.http.close(() => res()))
    }
    this.db.close()
  }

  // ---- Вспомогательное ----

  private isHost(nickname: string): boolean {
    return nickname === this.opts.hostNickname
  }

  private canAccess(nickname: string, roomId: string): boolean {
    return this.isHost(nickname) || this.db.isMember(roomId, nickname)
  }

  private visibleRooms(nickname: string): Room[] {
    return this.isHost(nickname)
      ? this.db.getAllRooms()
      : this.db.getRoomsForUser(nickname)
  }

  private connectedUsers(): User[] {
    return [...this.socketToNick.values()].map((nickname) => ({ nickname }))
  }

  private broadcastUsers(): void {
    this.io.emit('users:update', this.connectedUsers())
  }

  private sendRoomsTo(socket: AppSocket, nickname: string): void {
    socket.emit('rooms:update', this.visibleRooms(nickname))
  }

  private sendHistory(socket: AppSocket, roomId: string): void {
    socket.emit('room:history', {
      roomId,
      messages: this.db.getRecentMessages(roomId)
    })
  }

  // ---- Регистрация обработчиков ----

  private registerHandlers(): void {
    this.io.on('connection', (socket: AppSocket) => {
      socket.on('join', (payload, cb) => this.handleJoin(socket, payload, cb))
      socket.on('message:send', (payload, cb) => this.handleMessage(socket, payload, cb))
      socket.on('room:create', (payload, cb) => this.handleCreateGroup(socket, payload, cb))
      socket.on('history:get', (payload, cb) => this.handleHistory(socket, payload, cb))
      socket.on('file:download', (payload, cb) => this.handleDownload(socket, payload, cb))
      socket.on('typing', (payload) => this.handleTyping(socket, payload))
      socket.on('disconnect', () => this.handleDisconnect(socket))
    })
  }

  private handleJoin(
    socket: AppSocket,
    payload: JoinPayload,
    cb: (result: JoinResult) => void
  ): void {
    const nickname = typeof payload?.nickname === 'string' ? payload.nickname.trim() : ''

    if (!isValidNickname(nickname)) {
      cb({ ok: false, error: 'Некорректный никнейм' })
      return
    }
    if (this.opts.password && payload.password !== this.opts.password) {
      cb({ ok: false, error: 'Неверный пароль' })
      return
    }
    if (this.nickToSocket.has(nickname)) {
      cb({ ok: false, error: 'Такой никнейм уже используется' })
      return
    }

    this.nickToSocket.set(nickname, socket.id)
    this.socketToNick.set(socket.id, nickname)

    const rooms = this.visibleRooms(nickname)
    for (const room of rooms) socket.join(room.id)

    cb({ ok: true, rooms })

    for (const room of rooms) this.sendHistory(socket, room.id)
    this.broadcastUsers()
  }

  private handleMessage(
    socket: AppSocket,
    payload: SendMessagePayload,
    cb: (res: Ack) => void
  ): void {
    const nickname = this.socketToNick.get(socket.id)
    if (!nickname) {
      cb({ ok: false, error: 'Вы не подключены' })
      return
    }

    const roomId = payload?.roomId
    if (!roomId || !this.db.roomExists(roomId)) {
      cb({ ok: false, error: 'Комната не найдена' })
      return
    }
    if (!this.canAccess(nickname, roomId)) {
      cb({ ok: false, error: 'Нет доступа к этой комнате' })
      return
    }

    // Печатать перестали — сбрасываем статус для этой комнаты.
    this.clearTyping(roomId, nickname)

    if (payload.attachment) {
      this.handleAttachmentMessage(nickname, roomId, payload, cb)
      return
    }

    // Обычное текстовое сообщение.
    const text = sanitizeText(payload?.text)
    if (!text) {
      cb({ ok: false, error: 'Пустое сообщение' })
      return
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      cb({ ok: false, error: 'Сообщение слишком длинное' })
      return
    }

    const message = this.db.insertMessage({ roomId, sender: nickname, text, ts: Date.now() })
    this.io.to(roomId).emit('message:new', message)
    cb({ ok: true })
  }

  private handleAttachmentMessage(
    nickname: string,
    roomId: string,
    payload: SendMessagePayload,
    cb: (res: Ack) => void
  ): void {
    const att = payload.attachment as OutgoingAttachment
    const data = att?.data

    if (!data || !(data instanceof ArrayBuffer) || data.byteLength === 0) {
      cb({ ok: false, error: 'Пустое вложение' })
      return
    }
    if (data.byteLength > MAX_FILE_SIZE) {
      cb({ ok: false, error: 'Файл слишком большой' })
      return
    }

    const kind = att.kind === 'voice' ? 'voice' : 'file'
    const fileName = sanitizeText(att.fileName).slice(0, 200) || 'file'
    const mimeType =
      typeof att.mimeType === 'string' && att.mimeType
        ? att.mimeType.slice(0, 120)
        : 'application/octet-stream'
    const caption = sanitizeText(payload.text).slice(0, MAX_MESSAGE_LENGTH)

    const saved = this.db.saveAttachment(roomId, fileName, mimeType, Buffer.from(data))

    const message = this.db.insertMessage({
      roomId,
      sender: nickname,
      text: caption,
      ts: Date.now(),
      type: kind,
      attachment: {
        id: saved.id,
        fileName,
        mimeType,
        size: saved.size,
        duration: kind === 'voice' ? Math.max(1, Math.round(Number(att.duration) || 0)) : undefined
      }
    })

    this.io.to(roomId).emit('message:new', message)
    cb({ ok: true })
  }

  private handleDownload(
    socket: AppSocket,
    payload: { attachmentId: string },
    cb: (res: DownloadResult) => void
  ): void {
    const nickname = this.socketToNick.get(socket.id)
    if (!nickname) {
      cb({ ok: false, error: 'Вы не подключены' })
      return
    }
    const attachment = this.db.getAttachment(payload?.attachmentId)
    if (!attachment) {
      cb({ ok: false, error: 'Вложение не найдено' })
      return
    }
    // Скачивать может только тот, у кого есть доступ к комнате вложения.
    if (!this.canAccess(nickname, attachment.roomId)) {
      cb({ ok: false, error: 'Нет доступа к вложению' })
      return
    }
    try {
      const buffer = readFileSync(attachment.path)
      cb({
        ok: true,
        data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
        fileName: attachment.fileName,
        mimeType: attachment.mimeType
      })
    } catch {
      cb({ ok: false, error: 'Не удалось прочитать файл' })
    }
  }

  private handleCreateGroup(
    socket: AppSocket,
    payload: CreateGroupPayload,
    cb: (res: Ack) => void
  ): void {
    const nickname = this.socketToNick.get(socket.id)
    if (!nickname) {
      cb({ ok: false, error: 'Вы не подключены' })
      return
    }
    if (!this.isHost(nickname)) {
      cb({ ok: false, error: 'Только Host может создавать группы' })
      return
    }

    const name = sanitizeGroupName(payload?.name)
    if (!name) {
      cb({ ok: false, error: 'Некорректное название группы' })
      return
    }

    const members = Array.isArray(payload?.members)
      ? [...new Set(payload.members.filter((m) => typeof m === 'string' && m.trim()))]
      : []

    const room = this.db.createGroup(name, members)

    socket.join(room.id)
    this.sendRoomsTo(socket, nickname)

    for (const member of members) {
      const sid = this.nickToSocket.get(member)
      if (!sid) continue
      const memberSocket = this.io.sockets.sockets.get(sid) as AppSocket | undefined
      if (!memberSocket) continue
      memberSocket.join(room.id)
      this.sendRoomsTo(memberSocket, member)
      this.sendHistory(memberSocket, room.id)
    }

    cb({ ok: true })
  }

  private handleHistory(
    socket: AppSocket,
    payload: { roomId: string },
    cb: (res: Ack) => void
  ): void {
    const nickname = this.socketToNick.get(socket.id)
    if (!nickname) {
      cb({ ok: false, error: 'Вы не подключены' })
      return
    }
    const roomId = payload?.roomId
    if (!roomId || !this.db.roomExists(roomId)) {
      cb({ ok: false, error: 'Комната не найдена' })
      return
    }
    if (!this.canAccess(nickname, roomId)) {
      cb({ ok: false, error: 'Нет доступа к этой комнате' })
      return
    }
    this.sendHistory(socket, roomId)
    cb({ ok: true })
  }

  // ---- Индикатор «печатает» ----

  private handleTyping(socket: AppSocket, payload: { roomId: string; isTyping: boolean }): void {
    const nickname = this.socketToNick.get(socket.id)
    if (!nickname) return
    const roomId = payload?.roomId
    if (!roomId || !this.canAccess(nickname, roomId)) return

    if (payload.isTyping) {
      const roomMap = this.typing.get(roomId) ?? new Map<string, NodeJS.Timeout>()
      this.typing.set(roomId, roomMap)
      const existing = roomMap.get(nickname)
      if (existing) clearTimeout(existing)
      // Авто-сброс на случай, если стоп-событие потеряется.
      roomMap.set(
        nickname,
        setTimeout(() => {
          roomMap.delete(nickname)
          this.broadcastTyping(roomId)
        }, TYPING_TIMEOUT_MS)
      )
      this.broadcastTyping(roomId)
    } else {
      this.clearTyping(roomId, nickname)
    }
  }

  private clearTyping(roomId: string, nickname: string): void {
    const roomMap = this.typing.get(roomId)
    if (!roomMap) return
    const timer = roomMap.get(nickname)
    if (timer) {
      clearTimeout(timer)
      roomMap.delete(nickname)
      this.broadcastTyping(roomId)
    }
  }

  private clearTypingEverywhere(nickname: string): void {
    for (const [roomId, roomMap] of this.typing.entries()) {
      if (roomMap.has(nickname)) {
        const timer = roomMap.get(nickname)
        if (timer) clearTimeout(timer)
        roomMap.delete(nickname)
        this.broadcastTyping(roomId)
      }
    }
  }

  private broadcastTyping(roomId: string): void {
    const roomMap = this.typing.get(roomId)
    const users = roomMap ? [...roomMap.keys()] : []
    this.io.to(roomId).emit('typing:update', { roomId, users })
  }

  private handleDisconnect(socket: AppSocket): void {
    const nickname = this.socketToNick.get(socket.id)
    if (nickname) {
      this.clearTypingEverywhere(nickname)
      this.nickToSocket.delete(nickname)
      this.socketToNick.delete(socket.id)
    }
    this.broadcastUsers()
  }
}
