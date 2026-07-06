import { useStore } from '../state/store'

// Список подключённых пользователей. Свой ник помечается «(вы)».
export function UserList(): JSX.Element {
  const users = useStore((s) => s.users)
  const myNickname = useStore((s) => s.nickname)

  return (
    <div className="userlist">
      <div className="sidebar__heading">В сети — {users.length}</div>
      <ul>
        {users.map((user) => (
          <li key={user.nickname} className="userlist__item">
            <span className="userlist__dot" />
            {user.nickname}
            {user.nickname === myNickname && <span className="userlist__you"> (вы)</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
