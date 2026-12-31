import type { CSSProperties, ReactNode, Ref } from 'react'
import { Chair, Meter } from './chairs.tsx'
import { clock } from './parts.tsx'

export type Doing = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'typing'

const SOON = 10 * 60
const LAST = 5 * 60
const near = (left: number) => (left <= LAST ? 'last' : left <= SOON ? 'soon' : '')

// Seconds. The line across the top of the window, which gets shorter.
export const TimeBar = ({ left, total }: { left: number; total: number }) => (
  <div className={`time-bar ${near(left)}`} style={{ '--left': total > 0 ? left / total : 0 } as CSSProperties} aria-hidden="true" />
)

export const TimeLeft = ({ left }: { left: number }) => (
  <span className={`time-left ${near(left)}`}>
    {left > 0 ? (
      <>
        <b>{clock(left)}</b> left
      </>
    ) : (
      <b>Time's up</b>
    )}
  </span>
)

const DOING: Record<Doing, string> = {
  connecting: 'is connecting',
  listening: 'is listening',
  thinking: 'is thinking',
  speaking: 'is speaking',
  typing: 'is typing',
}

// Gone is one that was unplugged or taken away.
export type Mic = 'on' | 'off' | 'gone'

type SignProps = {
  doing: Doing
  // Null when it is a surprise.
  name: string | null
  mic: Mic
}

type AcrossProps = SignProps & {
  persona: string | null
  onMic(): void
  // Set `--level` on this, 0 to 1.
  meter: Ref<HTMLSpanElement>
}

// Your chair, a sign that says what is going on, and their chair.
export const Across = ({ persona, onMic, meter, ...sign }: AcrossProps) => (
  <div className="across">
    <MicSwitch mic={sign.mic} onClick={onMic} />
    <Meter meter={meter} off={sign.mic !== 'on'} />
    <Sign {...sign} />
    <Chair persona={persona} is={isTheirTurn(sign.doing) ? 'live' : 'quiet'} />
  </div>
)

export const isTheirTurn = (doing: Doing) => doing === 'speaking' || doing === 'typing'

// A click leaves the focus where it is, which is mostly the code.
export const MicSwitch = ({ mic, onClick }: { mic: Mic; onClick(): void }) => (
  <button
    className="btn mic-switch"
    disabled={mic === 'gone'}
    aria-pressed={mic === 'on'}
    onMouseDown={(event) => event.preventDefault()}
    onClick={onClick}
  >
    {{ on: 'Mic on', off: 'Mic off', gone: 'No mic' }[mic]}
  </button>
)

// It points the way the words travel, so the state shows in its shape and fill as well as its words.
export function Sign({ doing, name, mic }: SignProps) {
  // Whoever talks and isn't heard has to see it, whatever the interviewer is up to.
  const deaf = mic !== 'on' && !isTheirTurn(doing)
  const says = `${name ?? 'Your interviewer'} ${deaf ? "can't hear you" : DOING[doing]}`
  return (
    <span className={`sign ${deaf ? 'deaf' : doing}`}>
      <span>{says}</span>
      {/* A screen reader that said the rest too would talk over the interviewer in every turn. */}
      <span className="unseen" role="status">
        {deaf || doing === 'typing' ? says : ''}
      </span>
    </span>
  )
}

// At the left of the bar, hanging over what is below, so that nothing ever moves.
export const Trouble = ({ children }: { children: ReactNode }) => (
  <div className="trouble" role="alert">
    {children}
  </div>
)
