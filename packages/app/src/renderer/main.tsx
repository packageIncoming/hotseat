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

// Until then nothing is drawn, and the window has the theme's background by itself.
wear(await window.hotseat.theme())
createRoot(document.getElementById('root')!).render(<App />)
