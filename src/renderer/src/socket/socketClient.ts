// Сетевой слой на стороне UI: обёртка над socket.io-client.
// Держит единственный сокет вне React-дерева и прокидывает события в стор.

import { io, type Socket } from 'socket.io-client'
import type {
  Ack,
  ClientToServerEvents,
  DownloadResult,
  JoinResult,
  OutgoingAttachment,
  ServerToClientEvents
} from '@shared/protocol'
import { useStore } from '../state/store'

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>

let socket: ClientSocket | null = null

export interface ConnectParams {
  ip: string
  port: number
  nickname: string
  password?: string
}

/**
 * Устанавливает соединение и выполняет join.
 * Резолвится после успешного входа; реджектится с понятным сообщением об ошибке.
 */
export function connect(params: ConnectParams): Promise<JoinResult> {
  disconnect() // на всякий случай закрываем предыдущее соединение

  const { setStatus, setRooms, setUsers, addMessage, setRoomHistory, setTyping } =
    useStore.getState()
  setStatus('connecting', `Подключение к ${params.ip}:${params.port}…`)

  return new Promise<JoinResult>((resolve, reject) => {
    const s: ClientSocket = io(`http://${params.ip}:${params.port}`, {
      transports: ['websocket', 'polling'],
      timeout: 8000,
      reconnection: true,
      reconnectionAttempts: 5,
      forceNew: true
    })
    socket = s

    let joined = false

    // --- События сервера -> стор ---
    s.on('users:update', (users) => setUsers(users))
    s.on('rooms:update', (rooms) => setRooms(rooms))
    s.on('message:new', (message) => addMessage(message))
    s.on('room:history', ({ roomId, messages }) => setRoomHistory(roomId, messages))
    s.on('typing:update', ({ roomId, users }) => setTyping(roomId, users))
    s.on('server:error', ({ message }) => setStatus('error', message))

    // --- Подключение и вход ---
    s.on('connect', () => {
      s.emit('join', { nickname: params.nickname, password: params.password }, (result: JoinResult) => {
        if (result.ok) {
          joined = true
          setRooms(result.rooms ?? [])
          setStatus('connected', 'Подключено')
          resolve(result)
        } else {
          setStatus('error', result.error ?? 'Не удалось войти')
          s.disconnect()
          reject(new Error(result.error ?? 'Не удалось войти'))
        }
      })
    })

    // Не удалось установить соединение вовсе (Host недоступен / неверный порт).
    s.on('connect_error', (err) => {
      if (!joined) {
        setStatus('error', 'Host недоступен. Проверьте IP, порт и VPN-соединение.')
        s.disconnect()
        reject(err)
      }
    })

    // Потеря уже установленного соединения.
    s.on('disconnect', (reason) => {
      if (joined && reason !== 'io client disconnect') {
        setStatus('error', 'Соединение с Host потеряно')
      }
    })
  })
}

export function sendMessage(
  roomId: string,
  text: string,
  attachment?: OutgoingAttachment
): Promise<Ack> {
  return new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, error: 'Нет соединения' })
    socket.emit('message:send', { roomId, text, attachment }, (ack) => resolve(ack))
  })
}

/** Запрашивает бинарное содержимое вложения у Host (с проверкой доступа на сервере). */
export function downloadAttachment(attachmentId: string): Promise<DownloadResult> {
  return new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, error: 'Нет соединения' })
    socket.emit('file:download', { attachmentId }, (res) => resolve(res))
  })
}

/** Сообщает серверу о начале/остановке набора текста в комнате. */
export function sendTyping(roomId: string, isTyping: boolean): void {
  socket?.emit('typing', { roomId, isTyping })
}

export function createGroup(name: string, members: string[]): Promise<Ack> {
  return new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, error: 'Нет соединения' })
    socket.emit('room:create', { name, members }, (ack) => resolve(ack))
  })
}

export function requestHistory(roomId: string): void {
  socket?.emit('history:get', { roomId }, () => {})
}

export function disconnect(): void {
  if (socket) {
    socket.removeAllListeners()
    socket.disconnect()
    socket = null
  }
}
