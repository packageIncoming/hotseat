import { useState } from 'react'
import Markdown from 'react-markdown'

// Nothing in the window navigates or loads from the web, so links are shown as plain text.
export const TextOnly = ({ children }: { children: string }) => <Markdown components={{ a: ({ children }) => <>{children}</>, img: () => null }}>{children}</Markdown>

export function Problems({ list }: { list: string[] }) {
  if (list.length === 0) return null
  return (
    <ul className="problems" role="alert">
      {list.map((problem) => (
        <li key={problem}>
          {problem.replace(/\n\$ .*/g, '')}
          {[...problem.matchAll(/\n\$ (.*)/g)].map(([, command]) => (
            <Command key={command}>{command!}</Command>
          ))}
        </li>
      ))}
    </ul>
  )
}

// To be run somewhere else.
function Command({ children }: { children: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="command">
      <code>{children}</code>
      <button type="button" className="txt" onClick={() => void navigator.clipboard.writeText(children).then(() => setCopied(true))}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
