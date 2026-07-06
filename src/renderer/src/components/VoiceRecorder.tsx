import { useEffect, useRef, useState } from 'react'
import { MAX_VOICE_DURATION_SEC } from '@shared/constants'

interface Props {
  onRecorded: (data: ArrayBuffer, duration: number) => void
  onCancel: () => void
}

/**
 * Компонент записи голосового сообщения через MediaRecorder API.
 * Показывает таймер и кнопки «отправить» / «отменить».
 */
export function VoiceRecorder({ onRecorded, onCancel }: Props): JSX.Element {
  const [seconds, setSeconds] = useState(0)
  const [recording, setRecording] = useState(true)
  const [error, setError] = useState('')
  const chunksRef = useRef<Blob[]>([])
  const recorderRef = useRef<MediaRecorder | null>(null)
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    let cancelled = false

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
        recorderRef.current = recorder
        chunksRef.current = []

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data)
        }

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
          blob.arrayBuffer().then((buf) => {
            if (!cancelled) onRecorded(buf, seconds)
          })
        }

        recorder.start(100) // собираем чанки каждые 100 мс для надёжности

        timerRef.current = setInterval(() => {
          setSeconds((s) => {
            const next = s + 1
            if (next >= MAX_VOICE_DURATION_SEC) {
              stop()
            }
            return next
          })
        }, 1000)
      })
      .catch((err) => {
        console.error('getUserMedia error:', err)
        setError(
          err.name === 'NotAllowedError'
            ? 'Доступ к микрофону запрещён. Разрешите в настройках браузера.'
            : 'Не удалось получить доступ к микрофону.'
        )
      })

    return () => {
      cancelled = true
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function stop(): void {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    const r = recorderRef.current
    if (r && r.state !== 'inactive') {
      r.stop()
    }
  }

  function handleSend(): void {
    setRecording(false)
    stop()
  }

  function handleCancel(): void {
    const r = recorderRef.current
    if (r && r.state !== 'inactive') {
      r.stream?.getTracks().forEach((t) => t.stop())
      r.stop()
    }
    onCancel()
  }

  function formatTime(s: number): string {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  if (error) {
    return (
      <div className="voice-recorder voice-recorder--error">
        <span className="voice-recorder__error">{error}</span>
        <button className="btn btn--tiny" onClick={onCancel}>
          OK
        </button>
      </div>
    )
  }

  return (
    <div className="voice-recorder">
      <div className="voice-recorder__indicator">
        <span className="voice-recorder__dot" />
        <span className="voice-recorder__timer">{formatTime(seconds)}</span>
      </div>
      {recording ? (
        <button className="btn btn--tiny btn--primary" onClick={handleSend}>
          Готово
        </button>
      ) : (
        <span className="voice-recorder__sending">Отправка…</span>
      )}
      <button className="btn btn--tiny btn--ghost" onClick={handleCancel} disabled={!recording}>
        Отмена
      </button>
    </div>
  )
}
