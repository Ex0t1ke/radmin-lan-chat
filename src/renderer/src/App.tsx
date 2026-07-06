import { useStore } from './state/store'
import { WelcomeScreen } from './screens/WelcomeScreen'
import { HostSetupScreen } from './screens/HostSetupScreen'
import { ClientJoinScreen } from './screens/ClientJoinScreen'
import { ChatScreen } from './screens/ChatScreen'

// Простой роутер по экранам из глобального состояния.
export function App(): JSX.Element {
  const screen = useStore((s) => s.screen)

  switch (screen) {
    case 'host-setup':
      return <HostSetupScreen />
    case 'client-join':
      return <ClientJoinScreen />
    case 'chat':
      return <ChatScreen />
    case 'welcome':
    default:
      return <WelcomeScreen />
  }
}
