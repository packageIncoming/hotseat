// The session screen in outline, so that a choice can be seen before it is made. A line is how far it
// is indented and how long it is, both in percent.
type Line = [indent: number, length: number]

const PROBLEM: Line[] = [[0, 86], [0, 94], [0, 58]]
const FILES: Line[] = [[0, 80], [12, 60], [12, 68], [0, 72], [12, 50]]
const BEFORE: Line[] = [[0, 38], [0, 56], [7, 44], [7, 62]]
const AFTER: Line[] = [[7, 30], [0, 8], [0, 48], [7, 66], [7, 34], [14, 40], [7, 22], [0, 8]]

const Lines = ({ of }: { of: Line[] }) =>
  of.map(([indent, length], i) => <i key={i} style={{ marginLeft: `${indent}%`, width: `${length}%` }} />)

export function Picture({ shown, files, pair }: { shown: boolean; files: boolean; pair: boolean }) {
  return (
    <div className={shown || files ? 'picture beside' : 'picture'} aria-hidden="true">
      {(shown || files) && (
        <div className="picture-left">
          {shown && (
            <div className="picture-problem">
              <b>The problem</b>
              <Lines of={PROBLEM} />
            </div>
          )}
          {files && (
            <div>
              <b>Their files</b>
              <Lines of={FILES} />
            </div>
          )}
        </div>
      )}
      <div className="picture-code">
        <b>Your code</b>
        <Lines of={BEFORE} />
        {pair && <span>What they type</span>}
        <Lines of={AFTER} />
      </div>
      <div className="picture-out">
        <b>What it prints</b>
      </div>
    </div>
  )
}
