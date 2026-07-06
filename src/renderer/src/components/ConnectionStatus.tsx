import { useStore } from '../state/store'

// Индикатор статуса соединения + пояснительное сообщение (в т.ч. о разрыве).
export function ConnectionStatus(): JSX.Element {
  const status = useStore((s) => s.status)
  const statusMessage = useStore((s) => s.statusMessage)

  const label: Record<string, string> = {
    disconnected: 'Отключено',
    connecting: 'Подключение…',
    connected: 'В сети',
    error: 'Ошибка'
  }

  return (
    <div className={`conn conn--${status}`}>
      <span className="conn__dot" />
      <span className="conn__label">{label[status] ?? status}</span>
      {statusMessage && <span className="conn__msg">— {statusMessage}</span>}
    </div>
  )
}
