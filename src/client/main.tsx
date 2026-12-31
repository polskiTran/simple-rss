import './zod-without-eval.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.js'
import { applyAppearance, storedAppearance } from './appearance.js'
import { applyReadingTextSize, applyUiTextSize, READING_TEXT_SIZE, UI_TEXT_SIZE } from './text-size.js'
import './styles.css'

applyAppearance(storedAppearance())
applyUiTextSize(UI_TEXT_SIZE.read())
applyReadingTextSize(READING_TEXT_SIZE.read())

if (import.meta.env.DEV) {
  ;(await import('./dev/worst-case.js')).install()
  ;(await import('./dev/agentation.js')).install()
}

const container = document.getElementById('root')
if (!container) {
  throw new Error('Missing #root element')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
