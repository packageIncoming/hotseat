import { useEffect, useState } from 'react'
import './rematch.css'

const NEEDED = 2

type Props = { on: boolean; onChange(on: boolean): void; disabled: boolean }

export function RematchSwitch({ on, onChange, disabled }: Props) {
  const [so, setSo] = useState<{ weak: number; sessions: number } | null>(null)
  useEffect(() => {
    const load = async () => {
      const known = await window.hotseat.progressSoFar()
      // The newest report may still have to be read for them.
      const { weak, sessions } = known.weak.length < NEEDED && known.unread.length > 0 ? await window.hotseat.progress() : known
      setSo({ weak: weak.length, sessions: sessions.length })
    }
    // Without them it stays off, and the Progress page says what is wrong.
    load().catch(() => setSo({ weak: 0, sessions: 0 }))
  }, [])

  const ready = so !== null && so.weak >= NEEDED
  // Sessions can be deleted while it is on.
  useEffect(() => {
    if (on && so && !ready) onChange(false)
  }, [on, so])

  const note =
    so === null || ready
      ? "They go after your weak spots and don't say which. The report does."
      : so.sessions === 0
        ? 'They need two weak points to go after. One graded interview usually shows that many.'
        : `They need two weak points to go after. Your ${so.sessions === 1 ? 'report shows' : `${so.sessions} reports show`} ${so.weak === 1 ? 'one' : 'none'} so far.`
  return (
    <label className="rematch-switch">
      <input type="checkbox" checked={on && ready} disabled={disabled || !ready} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <b>They've read your scorecards</b>
        <small>{note}</small>
      </span>
    </label>
  )
}
