import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { LeetcodeAccount } from '../../shared/leetcode.ts'
import { Problems, messageOf } from '../parts.tsx'
import { ConnectForm, useConnect } from './Connect.tsx'
import { setAccount, useAccount } from './useAccount.ts'
import './leetcode.css'

export function LeetcodeNow() {
  const { account, problem } = useAccount()
  if (!account) return problem && 'Trouble reading it'
  return {
    none: 'Not connected. Only for problems from LeetCode',
    expired: 'The session has run out',
    on: 'username' in account && account.username,
    unchecked: "Couldn't check the session",
  }[account.session]
}

export function LeetcodeSettings() {
  const { account, problem, load } = useAccount()
  return (
    <div className="side-scroll leetcode-settings">
      <h2>LeetCode</h2>
      {account ? <Connection key={account.session} account={account} onCheck={load} /> : <Problems list={problem ? [problem] : []} />}
    </div>
  )
}

function Connection({ account, onCheck }: { account: LeetcodeAccount; onCheck(): void }) {
  const [replacing, setReplacing] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const replace = useRef<HTMLButtonElement>(null)

  // The form is about to go, and the focus with it.
  function close() {
    flushSync(() => setReplacing(false))
    replace.current?.focus()
  }

  async function disconnect() {
    setProblem(null)
    await window.hotseat.leetcode.disconnect().then(
      () => setAccount({ session: 'none' }),
      (error) => setProblem(messageOf(error)),
    )
  }

  if (account.session === 'none' || account.session === 'expired') {
    return (
      <>
        <p>
          {account.session === 'none'
            ? 'Any problem on LeetCode can be an interview. That needs the session from your browser, and nothing else does.'
            : `The session of ${account.username} has run out. Paste a new one.`}
        </p>
        <Paste onConnected={setAccount} />
      </>
    )
  }
  return (
    <>
      <p>
        Connected as <b>{account.username}</b>
        {account.session === 'on' && account.premium && ', with Premium'}.{account.session === 'unchecked' && ` ${account.problem}`}
      </p>
      <Problems list={problem ? [problem] : []} />
      {replacing ? (
        <Paste
          onConnected={(now) => {
            setAccount(now)
            close()
          }}
          onCancel={close}
        />
      ) : (
        <div className="buttons">
          {account.session === 'unchecked' && (
            <button className="btn" onClick={onCheck}>
              Check again
            </button>
          )}
          <button ref={replace} className="btn" onClick={() => setReplacing(true)}>
            Replace
          </button>
          <button className="btn" onClick={() => void disconnect()}>
            Disconnect
          </button>
        </div>
      )}
    </>
  )
}

export function Paste({ onConnected, onCancel }: { onConnected(account: LeetcodeAccount): void; onCancel?(): void }) {
  const form = useConnect(onConnected)
  return (
    <ConnectForm form={form}>
      <div className="buttons">
        <button className="btn main" disabled={!form.ready} aria-disabled={form.busy}>
          {form.busy ? 'Asking LeetCode' : 'Connect'}
        </button>
        {onCancel && (
          <button type="button" className="btn" disabled={form.busy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </ConnectForm>
  )
}
