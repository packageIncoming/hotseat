import type { ReactNode, Ref } from 'react'

// Every chair stands on y = 320 in a 240 by 320 box. Yours faces right and theirs face left.
const MINE = <path d="M20 36H66V168H128A92 92 0 0 1 220 260V320H174V260A46 46 0 0 0 128 214H66V320H20Z" />

const OURS: Record<string, ReactNode> = {
  direct: <path d="M174 20H220V320H174V214H66V320H20V168H174Z" />,
  nudge: (
    <>
      <path d="M94.8 17.5A108 108 0 1 1 20.2 158H113.4A78 78 0 0 0 94.8 17.5Z" />
      <path d="M100 220H144V278A64 34 0 0 1 192 320H52A64 34 0 0 1 100 278Z" />
    </>
  ),
  rude: <path d="M104 0L232 320H20V214H148Z" />,
}

const OTHERS: ReactNode[] = [
  // Bent steel tube
  <path d="M174 24H220V122A92 92 0 0 1 128 214H112A30 30 0 0 0 112 274H220V320H112A76 76 0 0 1 112 168H128A46 46 0 0 0 174 122Z" />,
  // Wooden stool
  <path fillRule="evenodd" d="M36 72H204A84 60 0 0 1 162 124L190 320H152L144 250H96L88 320H50L78 124A84 60 0 0 1 36 72ZM109 134L100 222H140L131 134Z" />,
  // Bucket seat
  <path d="M212 32V150A92 92 0 0 1 145 238L186 320H54L95 238A92 92 0 0 1 28 150H120A46 46 0 0 0 166 104V32Z" />,
  // Folding chair
  <path fillRule="evenodd" d="M182 24H220V192H208L144 256L208 320H156L118 282L80 320H32L94 256L32 192H20V150H182ZM84 192L118 230L156 192Z" />,
  // Office chair
  <path d="M152 54A34 34 0 0 1 220 54V190A30 30 0 0 1 190 220H144V274H204V302A18 18 0 0 1 168 304H76A18 18 0 0 1 40 302V274H100V220H54A30 30 0 0 1 24 190V166H152Z" />,
  // Lounger
  <>
    <path transform="translate(-24 4) rotate(13 190 214)" d="M168 14H214V230H16V184H168Z" />
    <path d="M80 206H126V274H178V320H28V274H80Z" />
  </>,
  // Armchair
  <path d="M112 92A54 54 0 0 1 220 92V288H204V320H168V288H72V320H36V288H20V186A34 34 0 0 1 88 186V210H112Z" />,
  // Rocking chair
  <path fillRule="evenodd" d="M170 24H216V262L238 250L240 296A230 230 0 0 1 0 296L2 250L34 268V160H170ZM80 206V285A200 200 0 0 0 170 283V206Z" />,
  // Bar stool
  <path d="M44 60H196V92A20 20 0 0 1 176 112H142V276H184V320H56V276H98V112H64A20 20 0 0 1 44 92Z" />,
]

// Under a dust sheet, so it could be anyone's.
const COVERED = (
  <path d="M144 72A41 41 0 0 1 226 72L236 320A19 13 0 0 0 198 320A19 13 0 0 0 160 320A19 13 0 0 0 122 320A19 13 0 0 0 84 320A19 13 0 0 0 46 320A19 13 0 0 0 8 320L18 196A34 34 0 0 1 52 164H104C130 164 142 130 144 72Z" />
)

function shapeOf(persona: string | null) {
  if (persona === null) return COVERED
  const ours = OURS[persona.toLowerCase()]
  if (ours) return ours
  let hash = 0
  for (const letter of persona) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193) >>> 0
  return OTHERS[(hash >>> 8) % OTHERS.length]
}

const Drawing = ({ of, className }: { of: ReactNode; className: string }) => (
  <svg className={`chair ${className}`} viewBox="0 0 240 320" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    {of}
  </svg>
)

// The same person always gets the same chair, since it comes from their id. Null is a surprise.
export function Chair({ persona, is }: { persona: string | null; is?: 'quiet' | 'live' }) {
  return <Drawing of={shapeOf(persona)} className={is ? `their-chair ${is}` : 'their-chair'} />
}

export const MyChair = () => <Drawing of={MINE} className="my-chair" />

// Your chair as a meter. Its feet are lit while the mic is on, and it fills from there by the `--level`
// set on it, 0 to 1. Off is only an outline.
export function Meter({ meter, off = false }: { meter: Ref<HTMLSpanElement>; off?: boolean }) {
  return (
    <span className={off ? 'level off' : 'level'} ref={meter}>
      <Drawing of={MINE} className="level-empty" />
      <Drawing of={MINE} className="level-full" />
    </span>
  )
}

// Chairs standing on the slab. It takes whatever room is left between the words above and the slab.
export const Floor = ({ children }: { children: ReactNode }) => <div className="floor">{children}</div>
