import { useState } from 'react'
import { useStore } from '../state/store'
import { disconnect } from '../socket/socketClient'
import { RoomList } from '../components/RoomList'
import { UserList } from '../components/UserList'
import { MessageList } from '../components/MessageList'
import { MessageInput } from '../components/MessageInput'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { CreateGroupModal } from '../components/CreateGroupModal'

// Главный экран: сайдбар (комнаты + Host-панель), центр (сообщения), справа — пользователи.
export function ChatScreen(): JSX.Element {
  const mode = useStore((s) => s.mode)
  const rooms = useStore((s) => s.rooms)
  const activeRoomId = useStore((s) => s.activeRoomId)
  const hostIp = useStore((s) => s.hostIp)
  const hostPort = useStore((s) => s.hostPort)
  const status = useStore((s) => s.status)
  const reset = useStore((s) => s.reset)

  const [showCreateGroup, setShowCreateGroup] = useState(false)
  const [copied, setCopied] = useState(false)

  const isHost = mode === 'host'
  const connectionString = hostPort ? `${hostIp}:${hostPort}` : ''
  const activeRoom = rooms.find((r) => r.id === activeRoomId)

  const copyConnection = async () => {
    await navigator.clipboard.writeText(connectionString)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const leave = async () => {
    disconnect()
    if (isHost) await window.api.stopServer()
    reset()
  }

  const disconnected = status === 'error'

  return (
    <div className="chat">
      {/* Левый сайдбар */}
      <aside className="chat__sidebar">
        <div className="chat__brand">Radmin LAN Chat</div>

        {isHost && (
          <div className="host-panel">
            <div className="host-panel__label">Строка подключения</div>
            <div className="host-panel__conn">
              <code>{connectionString}</code>
              <button className="btn btn--tiny" onClick={copyConnection}>
                {copied ? '✓' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        <RoomList />

        {isHost && (
          <button
            className="btn btn--secondary btn--full"
            onClick={() => setShowCreateGroup(true)}
          >
             + Создать группу
          </button>
        )}

        <button className="btn btn--ghost btn--full leave-btn" onClick={leave}>
          {isHost ? 'Остановить сервер и выйти' : 'Отключиться'}
        </button>
      </aside>

      {/* Центральная область */}
      <main className="chat__main">
        <header className="chat__header">
          <div className="chat__room-title">
            {activeRoom ? (
              <>
                {activeRoom.type === 'lobby' ? '#' : '🔒'} {activeRoom.name}
              </>
            ) : (
              'Комната'
            )}
          </div>
          <ConnectionStatus />
        </header>

        {disconnected && (
          <div className="alert alert--banner">
            Соединение с Host потеряно. Сообщения не отправляются.{' '}
            <button className="link-inline" onClick={leave}>
              Вернуться на главный экран
            </button>
          </div>
        )}

        <MessageList />
        <MessageInput />
      </main>

      {/* Правый сайдбар — пользователи */}
      <aside className="chat__users">
        <UserList />
      </aside>

      {showCreateGroup && <CreateGroupModal onClose={() => setShowCreateGroup(false)} />}
    </div>
  )
}
