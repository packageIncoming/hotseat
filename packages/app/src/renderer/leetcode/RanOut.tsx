import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Paste } from './LeetcodeSettings.tsx'
import { setAccount } from './useAccount.ts'

// Comes up where they are when LeetCode wants a new session: over the interview, or while they wait for the report.
export function RanOut() {
  const [asking, setAsking] = useState(false)
  useEffect(() => window.hotseat.leetcode.onSignedOut(() => setAsking(true)), [])
  return asking && <NewSession onClose={() => setAsking(false)} />
}

function NewSession({ onClose }: { onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Closing it gives the focus back to the code, and only while it is still on the page.
  useLayoutEffect(() => {
    const shown = dialog.current!
    shown.showModal()
    return () => shown.close()
  }, [])
  return (
    <dialog ref={dialog} className="leetcode-ran-out" aria-labelledby="ran-out" onCancel={onClose}>
      <h2 id="ran-out">Your LeetCode session has run out</h2>
      <p>Until there is a new one, LeetCode won't run or check your code. What it missed in this interview is checked before your report.</p>
      <Paste
        onConnected={(account) => {
          setAccount(account)
          onClose()
        }}
        onCancel={onClose}
      />
    </dialog>
  )
}
