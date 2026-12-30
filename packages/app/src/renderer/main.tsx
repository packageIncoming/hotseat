import { createRoot } from 'react-dom/client'
import type { Api } from '../shared/api.ts'
import { App } from './App.tsx'
import './styles.css'

declare global {
  interface Window {
    hotseat: Api
  }
}

createRoot(document.getElementById('root')!).render(<App />)
