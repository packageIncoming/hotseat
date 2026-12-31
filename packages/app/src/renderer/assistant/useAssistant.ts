import type { Change, Decision, SessionUpdate } from '@hotseat/core'
import { useReducer, useRef, type RefObject } from 'react'
import type { Pad } from '../editor/pad.ts'

// Lost is one whose lines aren't in the file any more, or never were.
export type Offered = { change: Change; is: 'open' | 'lost' | Decision }

export type Exchange = { id: string; question: string; answer: (string | Offered)[]; done: boolean; problem: string | null }

type Settled = { type: 'settled'; id: string; is: Offered['is'] }

function reduce(all: Exchange[], update: SessionUpdate | Settled): Exchange[] {
  const change = (id: string, make: (one: Exchange) => Partial<Exchange>) => all.map((one) => (one.id === id ? { ...one, ...make(one) } : one))
  switch (update.type) {
    case 'asked':
      return [...all, { id: update.id, question: update.text, answer: [], done: false, problem: null }]
    case 'assistant':
      return change(update.to, ({ answer }) => ({ answer: withPart(answer, update.part) }))
    case 'assistant_done':
      return change(update.to, () => ({ done: true, problem: update.problem }))
    case 'settled':
      return all.map((one) => ({
        ...one,
        answer: one.answer.map((part) => (typeof part !== 'string' && part.change.id === update.id ? { ...part, is: update.is } : part)),
      }))
    default:
      return all
  }
}

function withPart(answer: Exchange['answer'], part: string | Change): Exchange['answer'] {
  if (typeof part !== 'string') return [...answer, { change: part, is: part.fits ? 'open' : 'lost' }]
  const last = answer.at(-1)
  return typeof last === 'string' ? [...answer.slice(0, -1), last + part] : [...answer, part]
}

// The interviewer counts typing to the assistant as typing, and doesn't need to hear of every letter.
const EVERY_MS = 500

export function useAssistant(pad: RefObject<Pad | null>) {
  const [exchanges, dispatch] = useReducer(reduce, [])
  const told = useRef(0)
  const settle = (id: string, is: Offered['is']) => dispatch({ type: 'settled', id, is })

  return {
    exchanges,
    // Every update of the session goes through here.
    hear(update: SessionUpdate) {
      if (update.type === 'assistant_done') pad.current?.wasShown(update.code)
      dispatch(update)
      if (update.type === 'assistant' && typeof update.part !== 'string' && update.part.fits && !pad.current?.offer(update.part)) settle(update.part.id, 'lost')
    },
    ask: (text: string) => window.hotseat.session.ask(text),
    stop: () => window.hotseat.session.stopAssistant(),
    drafting() {
      if (performance.now() - told.current < EVERY_MS) return
      told.current = performance.now()
      window.hotseat.session.drafting()
    },
    show: (id: string) => pad.current?.showOffer(id),
    take({ id, now }: Change, text = now) {
      if (!pad.current?.take(id, text)) return settle(id, 'lost')
      const how = text.join('\n') === now.join('\n') ? 'accepted' : 'edited'
      window.hotseat.session.decide({ id, how, text: text.join('\n') })
      settle(id, how)
    },
    reject({ id }: Change) {
      pad.current?.drop(id)
      window.hotseat.session.decide({ id, how: 'rejected', text: '' })
      settle(id, 'rejected')
    },
  }
}
