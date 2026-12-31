import type { Topic } from './types.ts'

const RECENT = 3

// Written as the person would write it, since it goes into the pack maker's description box for
// them to read and change.
export function weakPointAsRequest({ name, kind, moments }: Topic): string {
  const slips = moments.filter((m) => m.outcome === 'slipped').map((m) => m.what)
  const often = slips.length > 1 ? 'I keep slipping on this' : 'I slipped on this'
  const force =
    kind === 'concept'
      ? 'Set it up so that I have to get this right in more than one place, and getting it wrong breaks something.'
      : 'Set it up so that leaving it out costs me something, more than once. Give me the chance to do it myself before anyone brings it up.'
  return [
    `${often}: ${name}. ${force}`,
    `What my reports said:\n${slips.slice(0, RECENT).map((what) => `- ${what}`).join('\n')}`,
    "Use a different problem from those. Nothing I'm shown should give away that this is what it's about.",
  ].join('\n\n')
}
