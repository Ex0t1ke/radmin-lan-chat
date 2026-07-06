import { useStore } from '../state/store'

// Экран выбора режима: Host или Client.
export function WelcomeScreen(): JSX.Element {
  const setMode = useStore((s) => s.setMode)
  const setScreen = useStore((s) => s.setScreen)

  const choose = (mode: 'host' | 'client') => {
    setMode(mode)
    setScreen(mode === 'host' ? 'host-setup' : 'client-join')
  }

  return (
    <div className="screen screen--centered">
      <div className="card welcome">
        <h1 className="welcome__title">Radmin LAN Chat</h1>
        <p className="welcome__subtitle">
          Локальный чат поверх Radmin VPN / LAN. Выберите режим:
        </p>

        <div className="welcome__actions">
          <button className="btn btn--primary btn--big" onClick={() => choose('host')}>
            🖥️ Host
            <span className="btn__hint">Поднять сервер чата</span>
          </button>
          <button className="btn btn--secondary btn--big" onClick={() => choose('client')}>
            🔌 Client
            <span className="btn__hint">Подключиться к Host</span>
          </button>
        </div>

        <p className="welcome__note">
          Убедитесь, что Radmin VPN установлен и все участники находятся в одной VPN-сети.
        </p>
      </div>
    </div>
  )
}
