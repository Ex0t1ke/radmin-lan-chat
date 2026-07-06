// Единый протокол обмена между Socket.IO-сервером (Host) и клиентами.
// Импортируется и в main-процессе (сервер), и в renderer (UI),
// поэтому типы гарантированно совпадают на обеих сторонах.

export type RoomType = 'lobby' | 'group'
export type MessageType = 'text' | 'file' | 'voice'

export interface Room {
  id: string
  name: string
  type: RoomType
}

export interface User {
  nickname: string
}

/** Метаданные вложения (файл или голосовое). Сами байты передаются отдельно. */
export interface Attachment {
  id: string
  fileName: string
  mimeType: string
  size: number
  /** Длительность голосового сообщения в секундах (только для type = 'voice'). */
  duration?: number
}

export interface ChatMessage {
  id: number
  roomId: string
  sender: string
  text: string
  /** Unix-время в миллисекундах (timestamp сообщения). */
  ts: number
  type: MessageType
  attachment?: Attachment
}

/** Вложение, отправляемое клиентом: метаданные + бинарные данные. */
export interface OutgoingAttachment {
  fileName: string
  mimeType: string
  kind: 'file' | 'voice'
  duration?: number
  /** Бинарное содержимое — Socket.IO передаёт ArrayBuffer нативно. */
  data: ArrayBuffer
}

// ---- Полезные нагрузки запросов клиента ----

export interface JoinPayload {
  nickname: string
  password?: string
}

export interface JoinResult {
  ok: boolean
  error?: string
  rooms?: Room[]
}

export interface SendMessagePayload {
  roomId: string
  text: string
  /** Если задано — сообщение является файлом или голосовым. */
  attachment?: OutgoingAttachment
}

export interface CreateGroupPayload {
  name: string
  members: string[]
}

export interface Ack {
  ok: boolean
  error?: string
}

export interface DownloadResult {
  ok: boolean
  error?: string
  data?: ArrayBuffer
  fileName?: string
  mimeType?: string
}

// ---- Карты событий Socket.IO (типобезопасность на клиенте и сервере) ----

export interface ServerToClientEvents {
  'users:update': (users: User[]) => void
  'rooms:update': (rooms: Room[]) => void
  'message:new': (message: ChatMessage) => void
  'room:history': (payload: { roomId: string; messages: ChatMessage[] }) => void
  'server:error': (payload: { message: string }) => void
  /** Список ников, которые сейчас печатают в комнате. */
  'typing:update': (payload: { roomId: string; users: string[] }) => void
}

export interface ClientToServerEvents {
  join: (payload: JoinPayload, cb: (result: JoinResult) => void) => void
  'message:send': (payload: SendMessagePayload, cb: (res: Ack) => void) => void
  'room:create': (payload: CreateGroupPayload, cb: (res: Ack) => void) => void
  'history:get': (payload: { roomId: string }, cb: (res: Ack) => void) => void
  /** Скачивание бинарного содержимого вложения (с проверкой доступа к комнате). */
  'file:download': (payload: { attachmentId: string }, cb: (res: DownloadResult) => void) => void
  /** Уведомление о наборе текста в комнате. */
  typing: (payload: { roomId: string; isTyping: boolean }) => void
}
