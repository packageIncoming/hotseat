import type { ReactNode } from 'react'

export function Problems({ list }: { list: string[] }) {
  if (list.length === 0) return null
  return (
    <ul className="problems" role="alert">
      {list.map((problem) => (
        <li key={problem}>{problem}</li>
      ))}
    </ul>
  )
}

export function Page({ title, left, right, children }: { title: string; left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <header className="page-head">
        {left}
        <h1>{title}</h1>
        <div className="grow" />
        {right}
      </header>
      {children}
    </div>
  )
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
