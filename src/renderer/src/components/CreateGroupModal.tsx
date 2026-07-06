import { useState } from 'react'
import { useStore } from '../state/store'
import { createGroup } from '../socket/socketClient'
import { sanitizeGroupName } from '@shared/validation'

interface Props {
  onClose: () => void
}

// Модалка создания группы (только для Host): название + выбор участников.
export function CreateGroupModal({ onClose }: Props): JSX.Element {
  const users = useStore((s) => s.users)
  const myNickname = useStore((s) => s.nickname)

  const [name, setName] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Кандидаты — все подключённые, кроме самого Host (он и так видит все группы).
  const candidates = users.filter((u) => u.nickname !== myNickname)

  const toggle = (nick: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(nick) ? next.delete(nick) : next.add(nick)
      return next
    })
  }

  const submit = async () => {
    setError('')
    if (!sanitizeGroupName(name)) {
      setError('Введите название группы')
      return
    }
    setBusy(true)
    const ack = await createGroup(name.trim(), [...selected])
    setBusy(false)
    if (ack.ok) {
      onClose()
    } else {
      setError(ack.error ?? 'Не удалось создать группу')
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Новая группа</h3>

        <label className="field">
          <span>Название</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например, Team A"
            maxLength={40}
            autoFocus
          />
        </label>

        <div className="field">
          <span>Участники</span>
          {candidates.length === 0 ? (
            <div className="modal__empty">Нет других подключённых пользователей</div>
          ) : (
            <div className="member-picker">
              {candidates.map((u) => (
                <label key={u.nickname} className="member-picker__item">
                  <input
                    type="checkbox"
                    checked={selected.has(u.nickname)}
                    onChange={() => toggle(u.nickname)}
                  />
                  {u.nickname}
                </label>
              ))}
            </div>
          )}
        </div>

        {error && <div className="alert alert--error">{error}</div>}

        <div className="modal__actions">
          <button className="btn btn--secondary" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button className="btn btn--primary" onClick={submit} disabled={busy}>
            {busy ? 'Создание…' : 'Создать'}
          </button>
        </div>
      </div>
    </div>
  )
}
