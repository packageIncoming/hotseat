import type { CSSProperties } from 'react'

type Props = { files: string[]; out: string[]; onChange(out: string[]): void }

// Every file that can be sent, each folder in front of what is in it. Taking the tick off a folder leaves out all of it.
export function Files({ files, out, onChange }: Props) {
  const left = new Set(out)
  const folders = new Set(files.flatMap((path) => [...path.matchAll(/\//g)].map(({ index }) => path.slice(0, index + 1))))
  const inside = (row: string) => (row.endsWith('/') ? files.filter((path) => path.startsWith(row)) : [row])

  function turn(these: string[], on: boolean) {
    const turned = new Set(these)
    onChange([...out.filter((path) => !turned.has(path)), ...(on ? [] : these)])
  }

  return (
    <details className="make-files">
      <summary>See them all, and leave some out</summary>
      <ul>
        {[...folders, ...files].sort().map((row) => {
          const these = inside(row)
          const gone = these.filter((path) => left.has(path)).length
          const parts = row.split('/').filter(Boolean)
          return (
            <li key={row} style={{ '--depth': parts.length - 1 } as CSSProperties}>
              <label>
                <input
                  type="checkbox"
                  aria-label={row}
                  checked={gone < these.length}
                  ref={(box) => void (box && (box.indeterminate = gone > 0 && gone < these.length))}
                  onChange={() => turn(these, gone > 0)}
                />
                <code>{`${parts.at(-1)}${row.endsWith('/') ? '/' : ''}`}</code>
              </label>
            </li>
          )
        })}
      </ul>
    </details>
  )
}
