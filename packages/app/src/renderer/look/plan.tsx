import type { PackCard } from '@hotseat/core'

const lines = (x: number, y: number, bars: [indent: number, width: number][], className: string) =>
  bars.map(([indent, width], i) => <rect key={i} className={className} x={x + indent} y={y + i * 6} width={width} height="2.5" />)

// A small picture of the screen you would sit down to. It tells interviews apart in a list that
// can't say what they are about.
export function Plan({ type, statement, pair, assistant }: Pick<PackCard, 'type' | 'statement' | 'pair' | 'assistant'>) {
  const files = type === 'repo'
  const code = files || type === 'coding'
  const board = type === 'design'
  const shown = code && statement === 'shown'
  const left = shown || files ? 20 : 0
  return (
    <svg className="plan" viewBox="0 0 60 40" aria-hidden="true">
      {board && (
        <>
          <rect className="plan-back" width="60" height="40" />
          <rect className="plan-line" x="6" y="7" width="16" height="10" />
          <rect className="plan-line" x="38" y="7" width="16" height="10" />
          <rect className="plan-line" x="38" y="25" width="16" height="9" rx="3.5" />
          <path className="plan-line" d="M22 10.8H33V8.4L38 12L33 15.6V13.2H22ZM44.8 17H47.2V20.5H49.6L46 25L42.4 20.5H44.8Z" />
        </>
      )}
      {!code && !board && (
        <>
          <path className="plan-line" d="M7 6H12V20.5H18A11 11 0 0 1 28 31V38H23V31A5.5 5.5 0 0 0 17.5 25.5H12V38H7Z" />
          <path className="plan-theirs" d="M56 4H51V20.5H36V38H41V25.5H51V38H56Z" />
        </>
      )}
      {code && <rect className="plan-back" x={left} width={60 - left} height="40" />}
      {code && lines(left + 5, 6, [[0, 14], [0, 22], [4, 17], [4, 24], [4, 12], [0, 6]], 'plan-line')}
      {code && pair && <rect className="plan-theirs" x={left + 5} y="16.5" width={50 - left} height="5.5" />}
      {code && assistant && <rect className="plan-problem" x="44" width="16" height="40" />}
      {code && assistant && lines(47, 6, [[0, 10], [0, 7], [0, 10]], 'plan-words')}
      {shown && <rect className="plan-problem" width="18" height={files ? 17 : 40} />}
      {shown && lines(4, 6, files ? [[0, 10], [0, 7]] : [[0, 10], [0, 10], [0, 6]], 'plan-words')}
      {files && lines(0, shown ? 22 : 6, shown ? [[0, 14], [4, 10], [4, 12]] : [[0, 14], [4, 10], [4, 12], [0, 12], [4, 9]], 'plan-line')}
    </svg>
  )
}
