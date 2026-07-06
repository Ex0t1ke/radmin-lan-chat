import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { connect } from '../socket/socketClient'
import { isValidNickname, isValidPort } from '@shared/validation'
import { DEFAULT_PORT } from '@shared/constants'
import type { NetInterface } from '../../../preload'

// Настройка и запуск режима Host.
export function HostSetupScreen(): JSX.Element {
  const setScreen = useStore((s) => s.setScreen)
  const setNickname = useStore((s) => s.setNickname)
  const setConnectionInfo = useStore((s) => s.setConnectionInfo)

  const [nickname, setNick] = useState('')
  const [interfaces, setInterfaces] = useState<NetInterface[]>([])
  const [selectedIp, setSelectedIp] = useState('')
  const [port, setPort] = useState(String(DEFAULT_PORT))
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Загружаем доступные IPv4-интерфейсы при монтировании.
  useEffect(() => {
    window.api.listInterfaces().then((list) => {
      setInterfaces(list)
      if (list.length > 0) setSelectedIp(list[0].address)
    })
  }, [])

  const handleAutoPort = async () => {
    setError('')
    const free = await window.api.findPort(Number(port) || DEFAULT_PORT)
    setPort(String(free))
  }

  const handleStart = async () => {
    setError('')

    if (!isValidNickname(nickname)) {
      setError('Введите корректный никнейм (1–24 символа)')
      return
    }
    if (!isValidPort(Number(port))) {
      setError('Некорректный порт (1–65535)')
      return
    }
    if (interfaces.length === 0) {
      setError('Не найдено ни одного сетевого интерфейса')
      return
    }

    setBusy(true)
    try {
      // 1. Запускаем сервер в main-процессе.
      const res = await window.api.startServer({
        nickname: nickname.trim(),
        port: Number(port),
        password: password.trim() || undefined
      })
      if (!res.ok) {
        setError(res.error ?? 'Не удалось запустить сервер')
        setBusy(false)
        return
      }

      // 2. Host подключается к собственному серверу как обычный клиент.
      setNickname(nickname.trim())
      setConnectionInfo(selectedIp, Number(port))
      await connect({
        ip: '127.0.0.1',
        port: Number(port),
        nickname: nickname.trim(),
        password: password.trim() || undefined
      })
      setScreen('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка запуска')
      await window.api.stopServer()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="screen screen--centered">
      <div className="card setup">
        <button className="link-back" onClick={() => setScreen('welcome')}>
          ← Назад
        </button>
        <h2>Режим Host</h2>

        <label className="field">
          <span>Никнейм</span>
          <input
            value={nickname}
            onChange={(e) => setNick(e.target.value)}
            placeholder="Например, Alex"
            maxLength={24}
          />
        </label>

        <label className="field">
          <span>IP-адрес для подключения других</span>
          <select value={selectedIp} onChange={(e) => setSelectedIp(e.target.value)}>
            {interfaces.length === 0 && <option value="">Интерфейсы не найдены</option>}
            {interfaces.map((iface) => (
              <option key={iface.address} value={iface.address}>
                {iface.address} — {iface.name}
              </option>
            ))}
          </select>
          <small className="field__hint">
            Обычно адрес Radmin VPN выглядит как 26.x.x.x
          </small>
        </label>

        <label className="field">
          <span>Порт</span>
          <div className="row">
            <input
              value={port}
              onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="4545"
              maxLength={5}
            />
            <button className="btn btn--secondary" onClick={handleAutoPort} disabled={busy}>
              Авто
            </button>
          </div>
        </label>

        <label className="field">
          <span>Пароль сервера (необязательно)</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="оставьте пустым, если не нужен"
          />
        </label>

        {error && <div className="alert alert--error">{error}</div>}

        <button className="btn btn--primary btn--full" onClick={handleStart} disabled={busy}>
          {busy ? 'Запуск…' : 'Start Host'}
        </button>
      </div>
    </div>
  )
}
