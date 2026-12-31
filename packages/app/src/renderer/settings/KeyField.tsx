import type { InputHTMLAttributes } from 'react'
import type { KeyName } from '../../shared/api.ts'
import { Field } from '../look/index.ts'

type About = { name: KeyName; label: string; page: string; pays: string; needs: string }

// The prices are from December 30, 2026, and README.md says how they were worked out.
export const KEYS: About[] = [
  {
    name: 'anthropic',
    label: 'Anthropic key',
    page: 'platform.claude.com',
    pays: 'It pays for the thinking, about $2 to $7 for an hour of interview.',
    needs: "Buy API credit there first, $5 is enough to try it. A Claude plan isn't the same thing.",
  },
  {
    name: 'elevenlabs',
    label: 'ElevenLabs key',
    page: 'elevenlabs.io',
    pays: "It pays for hearing and speaking. The $6 a month plan is about 8 hours, and the free one doesn't work.",
    needs: 'Turn on Text to Speech, Speech to Text and Voices for the key.',
  },
]

type Props = {
  about: About
  value: string
  onType(value: string): void
  problem: string | null
  // It has already been saved.
  saved?: boolean
  input?: InputHTMLAttributes<HTMLInputElement>
}

export function KeyField({ about: { name, label, page, pays, needs }, value, onType, problem, saved, input }: Props) {
  const hint = (
    <>
      <button type="button" className="txt" onClick={() => void window.hotseat.showKeyPage(name)}>
        Make one at {page}
      </button>
      . {pays} {needs}
    </>
  )
  return (
    <Field label={label} problem={problem} hint={saved ? 'It works, and it is saved.' : hint}>
      {(props) => (
        <input
          {...props}
          {...input}
          type="password"
          autoComplete="off"
          spellCheck={false}
          readOnly={input?.readOnly || saved}
          value={value}
          onChange={(event) => onType(event.target.value)}
        />
      )}
    </Field>
  )
}
