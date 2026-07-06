import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { sendMessage, sendTyping } from '../socket/socketClient'
import { MAX_FILE_SIZE, MAX_MESSAGE_LENGTH } from '@shared/constants'
import { isValidMessage } from '@shared/validation'
import { VoiceRecorder } from './VoiceRecorder'

// Тип для предпросмотра вложения перед отправкой.
interface PendingAttachment {
  file: File
  kind: 'file' | 'voice'
  duration?: number
}

/**
 * Поле ввода + кнопки: текст, файл, голосовое, отправка.
 * Также отправляет события typing (начало / пауза) на сервер.
 */
export function MessageInput(): JSX.Element {
  const activeRoomId = useStore((s) => s.activeRoomId)
  const status = useStore((s) => s.status)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [pendingAttach, setPendingAttach] = useState<PendingAttachment | null>(null)
  const [showVoice, setShowVoice] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const disabled = status !== 'connected'

  // Debounced typing: отправляем isTyping=true сразу, false — через 3 с бездействия.
  const typingTimer = useRef<NodeJS.Timeout | null>(null)

  // Очистка таймера при размонтировании — не шлём typing в старую комнату.
  useEffect(() => {
    return () => {
      if (typingTimer.current) {
        clearTimeout(typingTimer.current)
        sendTyping(activeRoomId, false)
      }
    }
  }, [activeRoomId])

  const handleTextChange = useCallback(
    (value: string) => {
      setText(value.slice(0, MAX_MESSAGE_LENGTH))
      if (disabled) return

      // Первый символ после паузы — шлём isTyping=true
      if (!typingTimer.current) {
        sendTyping(activeRoomId, true)
      }
      // Сброс таймера: если пользователь не пишет 3 с — шлём isTyping=false
      if (typingTimer.current) clearTimeout(typingTimer.current)
      typingTimer.current = setTimeout(() => {
        sendTyping(activeRoomId, false)
        typingTimer.current = null
      }, 3000)
    },
    [activeRoomId, disabled]
  )

  const submit = async () => {
    setError('')

    if (pendingAttach) {
      // Отправка файла / голосового
      const file = pendingAttach.file
      const buffer = await file.arrayBuffer()

      if (buffer.byteLength > MAX_FILE_SIZE) {
        setError(`Файл слишком большой (макс. ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} МБ)`)
        return
      }

      const ack = await sendMessage(activeRoomId, text, {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        kind: pendingAttach.kind,
        duration: pendingAttach.duration,
        data: buffer
      })

      if (ack.ok) {
        setText('')
        setPendingAttach(null)
      } else {
        setError(ack.error ?? 'Не удалось отправить')
      }
      return
    }

    // Текстовое сообщение
    if (!isValidMessage(text)) return

    const ack = await sendMessage(activeRoomId, text)
    if (ack.ok) {
      setText('')
    } else {
      setError(ack.error ?? 'Не удалось отправить')
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  // ---- Выбор файла ----
  const pickFile = () => {
    fileRef.current?.click()
  }

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_FILE_SIZE) {
      setError(`Файл слишком большой (макс. ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} МБ)`)
      return
    }
    setPendingAttach({ file, kind: 'file' })
    setError('')
    // Сброс, чтобы тот же файл можно было выбрать повторно.
    if (fileRef.current) fileRef.current.value = ''
  }

  const removePending = () => {
    setPendingAttach(null)
    setError('')
  }

  // ---- Голосовая запись ----
  const handleVoiceRecorded = (data: ArrayBuffer, duration: number) => {
    const file = new File([data], `voice-${Date.now()}.webm`, { type: 'audio/webm' })
    setPendingAttach({ file, kind: 'voice', duration })
    setShowVoice(false)
  }

  return (
    <div className="composer">
      {error && <div className="alert alert--error alert--inline">{error}</div>}

      {/* Предпросмотр вложения перед отправкой */}
      {pendingAttach && (
        <div className="composer__attach-preview">
          {pendingAttach.kind === 'voice' ? (
            <span>🎤 Голосовое сообщение ({pendingAttach.duration ?? '?'} с)</span>
          ) : (
            <span>📎 {pendingAttach.file.name} ({(pendingAttach.file.size / 1024).toFixed(1)} КБ)</span>
          )}
          <button className="btn btn--tiny btn--ghost" onClick={removePending}>
            ✕
          </button>
        </div>
      )}

      {/* Панель записи голоса */}
      {showVoice && <VoiceRecorder onRecorded={handleVoiceRecorded} onCancel={() => setShowVoice(false)} />}

      <div className="composer__row">
        {/* Кнопка прикрепить файл */}
        <button
          className="btn btn--ghost composer__action"
          onClick={pickFile}
          disabled={disabled || showVoice}
          title="Прикрепить файл"
        >
          📎
        </button>

        {/* Кнопка записать голос */}
        <button
          className="btn btn--ghost composer__action"
          onClick={() => setShowVoice(true)}
          disabled={disabled || showVoice || !!pendingAttach}
          title="Записать голосовое сообщение"
        >
          🎤
        </button>

        <input
          ref={fileRef}
          type="file"
          style={{ display: 'none' }}
          onChange={onFileSelected}
        />

        <textarea
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            disabled
              ? 'Нет соединения…'
              : pendingAttach
                ? 'Добавьте подпись (необязательно)…'
                : 'Сообщение (Enter — отправить)'
          }
          disabled={disabled}
          rows={1}
        />
        <button className="btn btn--primary" onClick={submit} disabled={disabled}>
          Отправить
        </button>
      </div>
      {!pendingAttach && (
        <div className="composer__counter">
          {text.length}/{MAX_MESSAGE_LENGTH}
        </div>
      )}
    </div>
  )
}
