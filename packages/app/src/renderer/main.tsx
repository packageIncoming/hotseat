import { createRoot } from 'react-dom/client'
import type { Api } from '../shared/api.ts'
import { App } from './App.tsx'
import './look/look.css'
import { wear } from './themes/index.ts'

declare global {
  interface Window {
    hotseat: Api
  }
}

// Held down, Enter presses a button again and again, and by the second time another one can be in its place.
window.addEventListener(
  'keydown',
  (event) => {
    if (event.repeat && event.key === 'Enter' && (event.target as Element).closest('button, summary, input, select')) event.preventDefault()
  },
  true,
)

// Until then nothing is drawn, and the window has the theme's background by itself.
wear(await window.hotseat.theme())
createRoot(document.getElementById('root')!).render(<App />)
