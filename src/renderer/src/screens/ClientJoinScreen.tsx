import { useState } from 'react'
import { useStore } from '../state/store'
import { connect } from '../socket/socketClient'
import { isValidNickname, isValidPort, isValidIPv4 } from '@shared/validation'
import { DEFAULT_PORT } from '@shared/constants'

// Подключение в режиме Client по IP и порту Host.
export function ClientJoinScreen(): JSX.Element {
  const setScreen = useStore((s) => s.setScreen)
  const setNickname = useStore((s) => s.setNickname)
  const setConnectionInfo = useStore((s) => s.setConnectionInfo)

  const [nickname, setNick] = useState('')
  const [ip, setIp] = useState('')
  const [port, setPort] = useState(String(DEFAULT_PORT))
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleConnect = async () => {
    setError('')

    if (!isValidNickname(nickname)) {
      setError('Введите корректный никнейм (1–24 символа)')
      return
    }
    if (!isValidIPv4(ip)) {
      setError('Некорректный IP-адрес Host')
      return
    }
    if (!isValidPort(Number(port))) {
      setError('Некорректный порт (1–65535)')
      return
    }

    setBusy(true)
    try {
      setNickname(nickname.trim())
      setConnectionInfo(ip.trim(), Number(port))
      await connect({
        ip: ip.trim(),
        port: Number(port),
        nickname: nickname.trim(),
        password: password.trim() || undefined
      })
      setScreen('chat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось подключиться к Host')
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
        <h2>Режим Client</h2>

        <label className="field">
          <span>Никнейм</span>
          <input
            value={nickname}
            onChange={(e) => setNick(e.target.value)}
            placeholder="Например, Sam"
            maxLength={24}
          />
        </label>

        <label className="field">
          <span>IP-адрес Host</span>
          <input
            value={ip}
            onChange={(e) => setIp(e.target.value)}
            placeholder="26.x.x.x"
          />
        </label>

        <label className="field">
          <span>Порт Host</span>
          <input
            value={port}
            onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="4545"
            maxLength={5}
          />
        </label>

        <label className="field">
          <span>Пароль (если задан на сервере)</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="необязательно"
          />
        </label>

        {error && <div className="alert alert--error">{error}</div>}

        <button className="btn btn--primary btn--full" onClick={handleConnect} disabled={busy}>
          {busy ? 'Подключение…' : 'Connect'}
        </button>
      </div>
    </div>
  )
}
