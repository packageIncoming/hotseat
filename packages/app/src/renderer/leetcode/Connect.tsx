import { useState, type ReactNode } from 'react'
import type { LeetcodeAccount } from '../../shared/leetcode.ts'
import { Field } from '../look/index.ts'
import { Problems, messageOf } from '../parts.tsx'

export function useConnect(onConnected: (account: LeetcodeAccount) => void) {
  const [session, setSession] = useState('')
  const [csrftoken, setCsrftoken] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const ready = session.trim() !== '' && csrftoken.trim() !== ''

  async function connect() {
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    try {
      const account = await window.hotseat.leetcode.connect(session.trim(), csrftoken.trim())
      setSession('')
      setCsrftoken('')
      onConnected(account)
    } catch (error) {
      setProblem(messageOf(error))
    }
    setBusy(false)
  }

  return { session, setSession, csrftoken, setCsrftoken, busy, problem, ready, connect }
}

type FormProps = {
  form: ReturnType<typeof useConnect>
  id?: string
  // The buttons, where there is no slab to do it.
  children?: ReactNode
}

export function ConnectForm({ form, id, children }: FormProps) {
  const hidden = { type: 'password', autoComplete: 'off', readOnly: form.busy }
  return (
    <form
      id={id}
      className="leetcode-connect"
      onSubmit={(event) => {
        event.preventDefault()
        void form.connect()
      }}
    >
      <p>
        When you say you're done, your code is submitted to LeetCode from your account, and shows up in your submissions there. LeetCode has no
        official way for other apps to do this, and its terms may not allow it.
      </p>
      <ol>
        <li>Sign in at leetcode.com in a browser.</li>
        <li>Press F12 and open Application. Firefox calls it Storage.</li>
        <li>Open Cookies, then https://leetcode.com.</li>
        <li>Copy the Value of LEETCODE_SESSION and the Value of csrftoken, and paste them here.</li>
      </ol>
      <div className="leetcode-values">
        <Field label="LEETCODE_SESSION">
          {(props) => <input {...props} {...hidden} value={form.session} onChange={(event) => form.setSession(event.target.value)} />}
        </Field>
        <Field label="csrftoken">
          {(props) => <input {...props} {...hidden} value={form.csrftoken} onChange={(event) => form.setCsrftoken(event.target.value)} />}
        </Field>
      </div>
      <Problems list={form.problem ? [form.problem] : []} />
      <p className="muted">Both are encrypted on this computer and sent only to leetcode.com.</p>
      {children}
    </form>
  )
}
