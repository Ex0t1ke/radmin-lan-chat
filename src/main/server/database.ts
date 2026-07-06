// Персистентный слой на SQLite (реализация sql.js — SQLite, скомпилированный в WASM).
//
// Почему sql.js, а не better-sqlite3:
//  - никакой нативной компиляции при `npm install` (важно на Windows без Build Tools);
//  - это настоящий SQLite, файл БД совместим с обычным .sqlite.
// База целиком держится в памяти и периодически (debounce) сбрасывается на диск.
// Бинарные вложения хранятся не в БД, а отдельными файлами в attachmentsDir;
// в БД лежит только путь и метаданные.

import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'fs'
import { dirname, join } from 'path'
import { randomUUID } from 'crypto'
import { LOBBY_ROOM_ID, LOBBY_ROOM_NAME, HISTORY_LIMIT } from '@shared/constants'
import type { ChatMessage, MessageType, Room } from '@shared/protocol'

export interface SavedAttachment {
  id: string
  path: string
  size: number
}

export interface InsertMessageInput {
  roomId: string
  sender: string
  text: string
  ts: number
  type?: MessageType
  attachment?: {
    id: string
    fileName: string
    mimeType: string
    size: number
    duration?: number
  }
}

export class ChatDatabase {
  private db!: Database
  private SQL!: SqlJsStatic
  private readonly dbPath: string
  private readonly attachmentsDir: string
  private saveTimer: NodeJS.Timeout | null = null

  constructor(dbPath: string, attachmentsDir: string) {
    this.dbPath = dbPath
    this.attachmentsDir = attachmentsDir
  }

  /** Загружает wasm, открывает/создаёт файл БД и применяет миграции. */
  async init(): Promise<void> {
    const distDir = dirname(require.resolve('sql.js'))
    const wasmBinary = readFileSync(join(distDir, 'sql-wasm.wasm'))
    this.SQL = await initSqlJs({ wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) })

    if (existsSync(this.dbPath)) {
      this.db = new this.SQL.Database(readFileSync(this.dbPath))
    } else {
      mkdirSync(dirname(this.dbPath), { recursive: true })
      this.db = new this.SQL.Database()
    }
    mkdirSync(this.attachmentsDir, { recursive: true })

    this.migrate()
  }

  private migrate(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS rooms (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        type       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_members (
        room_id  TEXT NOT NULL,
        nickname TEXT NOT NULL,
        PRIMARY KEY (room_id, nickname)
      );
      CREATE TABLE IF NOT EXISTS messages (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id       TEXT NOT NULL,
        sender        TEXT NOT NULL,
        text          TEXT NOT NULL,
        ts            INTEGER NOT NULL,
        type          TEXT NOT NULL DEFAULT 'text',
        attachment_id TEXT,
        file_name     TEXT,
        mime_type     TEXT,
        file_size     INTEGER,
        duration      INTEGER
      );
      CREATE TABLE IF NOT EXISTS attachments (
        id         TEXT PRIMARY KEY,
        room_id    TEXT NOT NULL,
        path       TEXT NOT NULL,
        file_name  TEXT NOT NULL,
        mime_type  TEXT NOT NULL,
        size       INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room_id, id);
    `)

    // Миграция для БД, созданных до появления файлов/голосовых.
    this.ensureColumn('messages', 'type', `TEXT NOT NULL DEFAULT 'text'`)
    this.ensureColumn('messages', 'attachment_id', 'TEXT')
    this.ensureColumn('messages', 'file_name', 'TEXT')
    this.ensureColumn('messages', 'mime_type', 'TEXT')
    this.ensureColumn('messages', 'file_size', 'INTEGER')
    this.ensureColumn('messages', 'duration', 'INTEGER')

    if (!this.roomExists(LOBBY_ROOM_ID)) {
      this.db.run(`INSERT INTO rooms (id, name, type, created_at) VALUES (?, ?, ?, ?)`, [
        LOBBY_ROOM_ID,
        LOBBY_ROOM_NAME,
        'lobby',
        Date.now()
      ])
    }
    this.scheduleSave()
  }

  /** Добавляет колонку, если её ещё нет (простая идемпотентная миграция). */
  private ensureColumn(table: string, column: string, definition: string): void {
    const res = this.db.exec(`PRAGMA table_info(${table})`)
    const existing = res.length ? res[0].values.map((row) => row[1] as string) : []
    if (!existing.includes(column)) {
      this.db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }

  // ---- Комнаты ----

  roomExists(id: string): boolean {
    const stmt = this.db.prepare(`SELECT 1 FROM rooms WHERE id = ?`)
    stmt.bind([id])
    const has = stmt.step()
    stmt.free()
    return has
  }

  getAllRooms(): Room[] {
    return this.queryRooms(`SELECT id, name, type FROM rooms ORDER BY created_at ASC`)
  }

  getRoomsForUser(nickname: string): Room[] {
    return this.queryRooms(
      `SELECT id, name, type FROM rooms
       WHERE type = 'lobby'
          OR id IN (SELECT room_id FROM room_members WHERE nickname = ?)
       ORDER BY created_at ASC`,
      [nickname]
    )
  }

  createGroup(name: string, members: string[]): Room {
    const id = randomUUID()
    const now = Date.now()
    this.db.run(`INSERT INTO rooms (id, name, type, created_at) VALUES (?, ?, 'group', ?)`, [
      id,
      name,
      now
    ])
    for (const member of members) {
      this.db.run(`INSERT OR IGNORE INTO room_members (room_id, nickname) VALUES (?, ?)`, [
        id,
        member
      ])
    }
    this.scheduleSave()
    return { id, name, type: 'group' }
  }

  isMember(roomId: string, nickname: string): boolean {
    if (roomId === LOBBY_ROOM_ID) return true
    const stmt = this.db.prepare(
      `SELECT 1 FROM room_members WHERE room_id = ? AND nickname = ?`
    )
    stmt.bind([roomId, nickname])
    const has = stmt.step()
    stmt.free()
    return has
  }

  // ---- Вложения ----

  /** Сохраняет байты вложения на диск и регистрирует запись в БД. */
  saveAttachment(
    roomId: string,
    fileName: string,
    mimeType: string,
    data: Buffer
  ): SavedAttachment {
    const id = randomUUID()
    const path = join(this.attachmentsDir, id)
    writeFileSync(path, data)
    this.db.run(
      `INSERT INTO attachments (id, room_id, path, file_name, mime_type, size, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, roomId, path, fileName, mimeType, data.length, Date.now()]
    )
    this.scheduleSave()
    return { id, path, size: data.length }
  }

  getAttachment(
    id: string
  ): { roomId: string; path: string; fileName: string; mimeType: string } | null {
    const stmt = this.db.prepare(
      `SELECT room_id, path, file_name, mime_type FROM attachments WHERE id = ?`
    )
    stmt.bind([id])
    if (!stmt.step()) {
      stmt.free()
      return null
    }
    const row = stmt.getAsObject() as Record<string, unknown>
    stmt.free()
    return {
      roomId: row.room_id as string,
      path: row.path as string,
      fileName: row.file_name as string,
      mimeType: row.mime_type as string
    }
  }

  // ---- Сообщения ----

  insertMessage(input: InsertMessageInput): ChatMessage {
    const type: MessageType = input.type ?? 'text'
    const att = input.attachment
    this.db.run(
      `INSERT INTO messages
        (room_id, sender, text, ts, type, attachment_id, file_name, mime_type, file_size, duration)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.roomId,
        input.sender,
        input.text,
        input.ts,
        type,
        att?.id ?? null,
        att?.fileName ?? null,
        att?.mimeType ?? null,
        att?.size ?? null,
        att?.duration ?? null
      ]
    )
    const id = this.lastInsertId()
    this.pruneRoom(input.roomId)
    this.scheduleSave()

    const message: ChatMessage = {
      id,
      roomId: input.roomId,
      sender: input.sender,
      text: input.text,
      ts: input.ts,
      type
    }
    if (att) {
      message.attachment = {
        id: att.id,
        fileName: att.fileName,
        mimeType: att.mimeType,
        size: att.size,
        duration: att.duration
      }
    }
    return message
  }

  getRecentMessages(roomId: string, limit = HISTORY_LIMIT): ChatMessage[] {
    const stmt = this.db.prepare(
      `SELECT id, room_id, sender, text, ts, type,
              attachment_id, file_name, mime_type, file_size, duration
       FROM messages WHERE room_id = ?
       ORDER BY id DESC LIMIT ?`
    )
    stmt.bind([roomId, limit])
    const rows: ChatMessage[] = []
    while (stmt.step()) {
      rows.push(this.rowToMessage(stmt.getAsObject() as Record<string, unknown>))
    }
    stmt.free()
    return rows.reverse()
  }

  private rowToMessage(row: Record<string, unknown>): ChatMessage {
    const message: ChatMessage = {
      id: row.id as number,
      roomId: row.room_id as string,
      sender: row.sender as string,
      text: row.text as string,
      ts: row.ts as number,
      type: (row.type as MessageType) ?? 'text'
    }
    if (row.attachment_id) {
      message.attachment = {
        id: row.attachment_id as string,
        fileName: row.file_name as string,
        mimeType: row.mime_type as string,
        size: (row.file_size as number) ?? 0,
        duration: (row.duration as number) ?? undefined
      }
    }
    return message
  }

  /** Держим не более HISTORY_LIMIT сообщений на комнату; чистим осиротевшие файлы. */
  private pruneRoom(roomId: string): void {
    // Находим сообщения-«лишние» с вложениями, чтобы удалить их файлы.
    const stmt = this.db.prepare(
      `SELECT attachment_id FROM messages
       WHERE room_id = ? AND attachment_id IS NOT NULL
         AND id NOT IN (
           SELECT id FROM messages WHERE room_id = ? ORDER BY id DESC LIMIT ?
         )`
    )
    stmt.bind([roomId, roomId, HISTORY_LIMIT])
    const orphanIds: string[] = []
    while (stmt.step()) {
      const row = stmt.getAsObject() as Record<string, unknown>
      if (row.attachment_id) orphanIds.push(row.attachment_id as string)
    }
    stmt.free()

    for (const attachmentId of orphanIds) {
      this.deleteAttachmentFile(attachmentId)
    }

    this.db.run(
      `DELETE FROM messages
       WHERE room_id = ?
         AND id NOT IN (
           SELECT id FROM messages WHERE room_id = ? ORDER BY id DESC LIMIT ?
         )`,
      [roomId, roomId, HISTORY_LIMIT]
    )
  }

  private deleteAttachmentFile(attachmentId: string): void {
    const attachment = this.getAttachment(attachmentId)
    if (attachment) {
      try {
        if (existsSync(attachment.path)) unlinkSync(attachment.path)
      } catch {
        // Файл мог быть удалён вручную — не критично.
      }
      this.db.run(`DELETE FROM attachments WHERE id = ?`, [attachmentId])
    }
  }

  private lastInsertId(): number {
    const res = this.db.exec(`SELECT last_insert_rowid() AS id`)
    return res[0].values[0][0] as number
  }

  private queryRooms(sql: string, params: (string | number)[] = []): Room[] {
    const stmt = this.db.prepare(sql)
    stmt.bind(params)
    const rooms: Room[] = []
    while (stmt.step()) {
      rooms.push(stmt.getAsObject() as unknown as Room)
    }
    stmt.free()
    return rooms
  }

  // ---- Сохранение на диск ----

  private scheduleSave(): void {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.save()
    }, 400)
  }

  save(): void {
    const data = this.db.export()
    writeFileSync(this.dbPath, Buffer.from(data))
  }

  close(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    try {
      this.save()
    } finally {
      this.db.close()
    }
  }
}
