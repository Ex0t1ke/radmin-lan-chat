import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import type { ChatMessage } from '@shared/protocol'
import { loadAttachmentUrl, saveAttachmentToDisk } from '../socket/attachments'

// Стабильная ссылка на пустой список: селектор не должен возвращать новый [] каждый раз.
const EMPTY: ChatMessage[] = []

function formatTime(ts: number): string {
  const d = new Date(ts)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** Форматирует размер файла для отображения. */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}

// ---- Компонент сообщения с учётом типа ----

function MessageBody({ message, myNickname }: { message: ChatMessage; myNickname: string }): JSX.Element {
  const own = message.sender === myNickname
  const att = message.attachment

  const renderContent = () => {
    if (!att) {
      // Обычный текст
      return <div className="msg__text">{message.text}</div>
    }

    if (message.type === 'voice' && att) {
      return <AudioMessage attachmentId={att.id} mimeType={att.mimeType} />
    }

    if (message.type === 'file' && att) {
      return (
        <FileMessage
          attachmentId={att.id}
          fileName={att.fileName}
          mimeType={att.mimeType}
          size={att.size}
          caption={message.text}
        />
      )
    }

    // fallback: текст + метка
    return (
      <div>
        {message.text && <div className="msg__text">{message.text}</div>}
        {att && <div className="msg__att-meta">📎 {att.fileName} ({formatSize(att.size)})</div>}
      </div>
    )
  }

  return (
    <div className={`msg ${own ? 'msg--own' : ''}`}>
      <div className="msg__header">
        <span className="msg__sender">{message.sender}</span>
        <span className="msg__time">{formatTime(message.ts)}</span>
      </div>
      {renderContent()}
    </div>
  )
}

// ---- Файловое сообщение ----

function FileMessage({
  attachmentId,
  fileName,
  mimeType,
  size,
  caption
}: {
  attachmentId: string
  fileName: string
  mimeType: string
  size: number
  caption: string
}): JSX.Element {
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Пытаемся лениво загрузить картинку, если это изображение.
  const isImage = mimeType.startsWith('image/')
  const isAudio = mimeType.startsWith('audio/')

  useEffect(() => {
    if (isImage) {
      setLoading(true)
      loadAttachmentUrl(attachmentId)
        .then((u) => {
          if (u) setUrl(u)
          else setError('Не удалось загрузить')
        })
        .finally(() => setLoading(false))
    }
  }, [attachmentId, isImage])

  const handleDownload = () => {
    saveAttachmentToDisk(attachmentId, fileName)
  }

  return (
    <div className="msg__file">
      {/* Инлайн-превью для картинок */}
      {isImage && loading && <div className="msg__file-loading">Загрузка…</div>}
      {isImage && url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="msg__file-img-link">
          <img src={url} alt={fileName} className="msg__file-img" />
        </a>
      )}
      {isImage && error && <div className="msg__file-error">{error}</div>}

      {/* Аудио (голосовые) */}
      {isAudio && <AudioMessage attachmentId={attachmentId} mimeType={mimeType} />}

      {/* Подпись, если есть */}
      {caption && <div className="msg__text">{caption}</div>}

      {/* Метаданные и кнопка скачать */}
      <div className="msg__file-footer">
        <span className="msg__file-name">📎 {fileName} ({formatSize(size)})</span>
        <button className="btn btn--tiny btn--ghost" onClick={handleDownload}>
          Скачать
        </button>
      </div>
    </div>
  )
}

// ---- Голосовое сообщение (аудиоплеер) ----

function AudioMessage({ attachmentId, mimeType }: { attachmentId: string; mimeType: string }): JSX.Element {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    loadAttachmentUrl(attachmentId)
      .then((u) => {
        if (u) setUrl(u)
        else setError('Не удалось загрузить')
      })
  }, [attachmentId])

  if (error) return <div className="msg__file-error">{error}</div>
  if (!url) return <div className="msg__file-loading">Загрузка аудио…</div>

  return (
    <audio controls className="msg__audio" preload="metadata">
      <source src={url} type={mimeType} />
    </audio>
  )
}

// ---- Индикатор «печатает…» ----

function TypingIndicator(): JSX.Element | null {
  const activeRoomId = useStore((s) => s.activeRoomId)
  const typingUsers = useStore((s) => s.typingByRoom[s.activeRoomId] ?? EMPTY_TYPING)
  const myNickname = useStore((s) => s.nickname)

  const others = typingUsers.filter((n) => n !== myNickname)
  if (others.length === 0) return null

  let label: string
  if (others.length === 1) {
    label = `${others[0]} печатает…`
  } else if (others.length <= 3) {
    label = `${others.join(', ')} печатают…`
  } else {
    label = `${others.length} человек печатают…`
  }

  return <div className="msg__typing">{label}</div>
}

const EMPTY_TYPING: string[] = []

// ---- Главный компонент ----

export function MessageList(): JSX.Element {
  const activeRoomId = useStore((s) => s.activeRoomId)
  const messages = useStore((s) => s.messages[s.activeRoomId]) ?? EMPTY
  const myNickname = useStore((s) => s.nickname)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Автопрокрутка вниз при новых сообщениях / смене комнаты.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, activeRoomId])

  if (messages.length === 0) {
    return (
      <div className="messages messages--empty">
        Пока нет сообщений. Напишите первым 👋
      </div>
    )
  }

  return (
    <div className="messages">
      {messages.map((msg) => (
        <MessageBody key={msg.id} message={msg} myNickname={myNickname} />
      ))}
      <TypingIndicator />
      <div ref={bottomRef} />
    </div>
  )
}
