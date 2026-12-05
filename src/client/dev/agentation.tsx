import { Agentation } from 'agentation'
import { createRoot } from 'react-dom/client'

export function install() {
  if (navigator.webdriver) return
  const host = document.createElement('div')
  document.body.append(host)
  createRoot(host).render(<Agentation />)
}
