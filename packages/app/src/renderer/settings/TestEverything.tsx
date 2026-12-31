import type { Role } from '@hotseat/core'
import { useEffect, useRef, useState } from 'react'
import { createPlayer, loudness, NOT_PLAYING, SPEECH, startMic, VOICE_RATE } from '../audio/index.ts'
import { Disc, NotRun, Slab } from '../look/index.ts'
import { messageOf, Problems } from '../parts.tsx'
import { ROLES } from './Models.tsx'
import type { SectionProps } from './section.ts'

type Id = 'mic' | 'voice' | 'hearing' | Role | 'code' | 'folders' | 'leetcode'
type Line = { is: 'waiting' | 'running' | 'good' | 'warn' | 'bad' | 'skipped'; say: string }

const NAMES: [Id, string][] = [
  ['mic', 'Microphone'],
  ['voice', "The interviewer's voice"],
  ['hearing', 'Understanding speech'],
  ...ROLES.map(({ role, label }): [Id, string] => [role, `${label} model`]),
  ['code', 'C++ code'],
  ['folders', 'Folders'],
  ['leetcode', 'LeetCode'],
]
const WORD = { waiting: 'Not tested', running: 'Testing', good: 'Works', warn: 'Works, but look', bad: "Doesn't work", skipped: 'Skipped' }
const LISTEN_MS = 10_000
const good = (say: string): Line => ({ is: 'good', say })
const bad = (say: string): Line => ({ is: 'bad', say })

export const TestEverythingNow = () => 'Microphone, voice, models, code and folders'

export function TestEverything({ settings }: SectionProps) {
  const [lines, setLines] = useState<Partial<Record<Id, Line>>>({})
  const [is, setIs] = useState<'new' | 'running' | 'done'>('new')
  const [copied, setCopied] = useState(false)
  const going = useRef<AbortController>(null)

  function stop() {
    if (!going.current) return
    going.current.abort()
    going.current = null
    void window.hotseat.check.stop()
  }
  useEffect(() => stop, [])

  async function start() {
    const quit = (going.current = new AbortController())
    const { signal } = quit
    setIs('running')
    setCopied(false)
    setLines({})
    const show = (id: Id, line: Line) => !signal.aborted && setLines((before) => ({ ...before, [id]: line }))
    async function step(id: Id, say: string, work: () => Promise<Line>) {
      show(id, { is: 'running', say })
      const line = await work().catch((error) => bad(messageOf(error)))
      show(id, line)
      return line.is !== 'bad'
    }
    const { check, leetcode } = window.hotseat

    async function sound() {
      await step('mic', 'Say something now, a few words are enough.', () => listen(settings.mic, signal))
      let sample = new Uint8Array()
      const spoke = await step('voice', 'Listen for a short sentence.', async () => {
        sample = new Uint8Array(await window.hotseat.sampleVoice(settings.voiceId))
        await play(sample, settings.speaker, signal)
        return good("It said a short sentence. If you didn't hear it, turn the volume up or pick other speakers under Sound.")
      })
      if (!spoke && sample.length === 0) return show('hearing', { is: 'skipped', say: 'There was no voice to try it with.' })
      await step('hearing', 'ElevenLabs listens to that sentence.', async () => {
        await check.hearing(sample)
        return good('ElevenLabs understood that sentence.')
      })
    }
    await Promise.all([
      sound(),
      ...ROLES.map(({ role }) =>
        step(role, `Asking ${settings.models[role]}`, async () => {
          const odd = await check.role(role)
          return odd ? { is: 'warn', say: `${odd} You can go on like this.` } : good(`${settings.models[role]} answers everything it gets asked.`)
        }),
      ),
      step('code', 'Building a small program', async () => {
        await check.code()
        return good('A small program was built, run, stopped and tested.')
      }),
      step('folders', 'Writing in each', async () => {
        await check.folders()
        return good('Interviews, interviewers and settings can be saved.')
      }),
      step('leetcode', 'Asking LeetCode', async () => {
        const account = await leetcode.account()
        if (account.session === 'none') return { is: 'skipped', say: "It isn't connected. You only need it for LeetCode problems." }
        if (account.session === 'on') return good('You are signed in.')
        return bad(account.session === 'expired' ? 'Your session ran out. Connect it again under LeetCode.' : account.problem)
      }),
    ])
    if (signal.aborted) return
    going.current = null
    setIs('done')
  }

  function giveUp() {
    stop()
    setLines((before) => Object.fromEntries(Object.entries(before).map(([id, line]) => [id, line.is === 'running' ? { is: 'skipped', say: 'You stopped it.' } : line])))
    setIs('done')
  }

  async function copy() {
    const text = NAMES.map(([id, name]) => `${name}: ${WORD[lines[id]?.is ?? 'waiting']}. ${lines[id]?.say ?? ''}`.trim())
    await navigator.clipboard.writeText(await window.hotseat.check.clean([`Hotseat test, ${new Date().toLocaleString()}, ${navigator.platform}`, ...text].join('\n')))
    setCopied(true)
  }

  const wrong = Object.values(lines).filter((line) => line.is === 'bad').length
  const all = Object.values(lines).every((line) => line.say !== 'You stopped it.')
  return (
    <>
      <div className="side-scroll">
        <h2>Test everything</h2>
        <p className="muted">
          Tries each thing an interview needs, for real, so you find out now and not in the middle of one. Wear your headset, and say
          something when it asks you to. It takes up to a minute and costs about 15 cents on your Anthropic key and 100 ElevenLabs credits,
          more if you picked a more expensive model.
        </p>
        <ul className="tests">
          {NAMES.map(([id, name]) => {
            const { is, say } = lines[id] ?? { is: 'waiting', say: '' }
            return (
              <li key={id}>
                {is === 'good' ? <Disc full={1} tone="good" /> : is === 'warn' ? <Disc full={0.5} tone="warn" /> : is === 'bad' ? <Disc full={0} tone="bad" /> : is === 'skipped' ? <NotRun /> : <Disc full={0} />}
                <div>
                  <h3>{name}</h3> <span className="muted">{WORD[is]}</span>
                  {is === 'bad' ? <Problems list={[say]} /> : say && <p className="hint">{say}</p>}
                </div>
              </li>
            )
          })}
        </ul>
        {is === 'done' && (
          <button type="button" className="btn" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy the result'}
          </button>
        )}
      </div>
      {is === 'running' ? (
        <Slab title="Testing" note={lines.mic?.is === 'running' ? lines.mic.say : 'A minute at most.'} is="busy">
          <button type="button" className="btn" onClick={giveUp}>
            Stop
          </button>
        </Slab>
      ) : (
        <Slab
          title={is === 'new' ? 'Test everything' : 'Test again'}
          note={
            is === 'new' || !all
              ? 'Nothing of it is saved.'
              : wrong === 0
                ? 'All of it works.'
                : wrong === 1
                  ? "One thing doesn't work. What to do is above."
                  : `${wrong} things don't work. What to do is above.`
          }
          onClick={() => void start()}
        />
      )}
    </>
  )
}

const until = (signal: AbortSignal, ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
    signal.addEventListener('abort', () => resolve(), { once: true })
  })

async function listen(mic: SectionProps['settings']['mic'], signal: AbortSignal): Promise<Line> {
  let hear = () => {}
  const heard = new Promise<boolean>((resolve) => (hear = () => resolve(true)))
  const stop = await startMic((pcm) => loudness(pcm) >= SPEECH && hear(), mic)
  const spoke = await Promise.race([heard, until(signal, LISTEN_MS)])
  stop()
  return spoke
    ? good('It hears you.')
    : bad("No voice came from it. If you did say something, check that it isn't muted, on the headset and in your computer's sound settings, or pick another one under Sound.")
}

async function play(sample: Uint8Array, speaker: SectionProps['settings']['speaker'], signal: AbortSignal) {
  if (signal.aborted) return
  let heardAll = () => {}
  const played = new Promise<boolean>((resolve) => (heardAll = () => resolve(true)))
  const player = createPlayer(() => heardAll(), speaker)
  try {
    const silent = await player.ready
    if (silent) throw new Error(silent)
    if (signal.aborted) return
    player.push('test', sample)
    player.end('test')
    const seconds = sample.length / 2 / VOICE_RATE
    if (!(await Promise.race([played, until(signal, seconds * 1000 + 3000)])) && !signal.aborted) throw new Error(NOT_PLAYING)
  } finally {
    player.stop()
  }
}
