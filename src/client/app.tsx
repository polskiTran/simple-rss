import { useAccess } from './authentication.js'
import { GateScreen } from './screens/gate-screens.js'
import { Shell } from './screens/shell.js'
import { useNavigation } from './routing.js'

export function App() {
  const navigation = useNavigation()
  const { access, adopt, recheck } = useAccess()
  if (access.kind === 'open' || access.kind === 'checking') {
    return <Shell navigation={navigation} onAccessChanged={adopt} />
  }
  return <GateScreen access={access} adopt={adopt} recheck={recheck} />
}
