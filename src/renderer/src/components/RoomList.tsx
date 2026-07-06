import { useStore } from '../state/store'

// Список комнат (Lobby + группы) в сайдбаре.
export function RoomList(): JSX.Element {
  const rooms = useStore((s) => s.rooms)
  const activeRoomId = useStore((s) => s.activeRoomId)
  const setActiveRoom = useStore((s) => s.setActiveRoom)

  return (
    <div className="roomlist">
      <div className="sidebar__heading">Комнаты</div>
      <ul>
        {rooms.map((room) => (
          <li key={room.id}>
            <button
              className={`roomlist__item ${room.id === activeRoomId ? 'is-active' : ''}`}
              onClick={() => setActiveRoom(room.id)}
            >
              <span className="roomlist__icon">{room.type === 'lobby' ? '#' : '🔒'}</span>
              {room.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
