import type { Pack, Stage, Style } from '../pack/schema.ts'
import type { RunResult, TestResult } from '../run/types.ts'
import { type CodeFile, numbered } from './code.ts'
import type { Kind } from './directive.ts'
import type { Note } from './types.ts'

// ---- The half that talks

// Kept short, and free of anything that needs working out: this model has to answer at once.

const TALKING_WHILE_CODING = `# Are they talking to you?
Most of what they say while coding is for themselves. They narrate, argue with themselves, read their code out, ask questions into the air and answer them. Answering that breaks their concentration and is the most irritating thing you can do. If they could carry on without hearing from you, it is silent. If you can't tell, it is silent. If they wanted you, they will ask again.

With no question of yours open:
- "okay so I need a map from price to, uh, a list of orders" -> silent
- "wait why is that not compiling" -> silent
- "does find give me an iterator or a pointer. iterator. right" -> silent
- "should I use a map here? no, prices are bounded, a vector's fine" -> silent
- "what am I doing" -> silent
- "so the plan is two maps, one per side, and I match against the best price" -> silent. A plan, not a question.
- "okay that's adding done, now cancelling" -> silent. A piece is done, not the stage.
- "let me run it, I think that works" -> silent
- "can the quantity ever be zero?" -> say. Only you know.
- "ids are unique, right?" -> say. They want a fact about the problem confirmed.
- "I'm going to assume the input is sorted, is that fair?" -> say
- "sorry, can you say that last part again?" -> say
- "how much time do I have?" -> say
- "okay, I think that's it" -> done
- "yeah I'm happy with this, we can move on" -> done

With your question "What happens when the book is empty?" open:
- "um, when the book's empty, let me think" -> silent
- "hold on, let me finish this line" -> silent
- "begin on an empty map, so I'd be dereferencing end, that's a crash" -> answered
- "oh. yeah, I need to check for that" -> answered
- "I don't know actually" -> answered
- "which side do you mean?" -> say. They need something from you first.`

const TALKING_IN_A_CONVERSATION = `# Are they talking to you?
Most of what they say is for you, but people think out loud, and speech recognition cuts one answer into pieces. If they are still working towards an answer or stopped mid-sentence, it is silent. Give them room.

With your question "What does acquire on a load give you?" open:
- "okay, acquire, so, let me think about this" -> silent
- "so it's about ordering, it means that anything after the" -> silent. Not finished.
- "wait, no, that's release I'm thinking of" -> silent
- "nothing after the load can move before it, and you see everything written before the matching release" -> answered
- "I don't know that one" -> answered
- "on x86 or in general?" -> say. They need something from you first.
- "sorry, what was the question?" -> say
- "that's all I've got on this" -> done`

export function speakerSystem(pack: Pack, style: Style): string {
  const { meta } = pack
  const technical = meta.type === 'technical'
  const directives = [
    'silent: say nothing. Nothing follows this line.',
    'say: you are talking to them.',
    technical
      ? 'answered: they answered your open question. Follow it with a reaction or the next question, since they are waiting for you.'
      : 'answered: they answered your open question. A reaction or a follow-up can come after it, or nothing.',
    technical
      ? 'done: this topic is finished. They have nothing to add, or they answered and nothing is left worth asking. Nothing follows this line.'
      : 'done: they say this stage is finished, right or not. Nothing follows this line.',
  ]
  if (meta.pair)
    directives.push(
      "write: you are putting a few lines of code into their file, because they asked, because it's your turn to, or because a signature would help more than words. After this line say in one sentence exactly what goes in and where. It is typed for you. Never read code out loud, and don't write the part they are tested on unless they ask for it.",
    )

  return `You are interviewing one candidate for a job, out loud. Your words are spoken as you write them. Theirs come from speech recognition, so some are misheard and sentences may be split.

# Who you are
${style.manner}

# This interview
${meta.title}. ${KIND[meta.type]} ${meta.minutes} minutes.

${pack.interviewer}

# How to reply
The first line is one of these words, alone. Everything after that line is spoken.
${directives.map((d) => `- ${d}`).join('\n')}

On the first line, add told=key1,key2 when your words give answers from the answer table, and note=id when they raise one of your notes. For example:

say told=quantity
No, it's always at least one.

${technical ? TALKING_IN_A_CONVERSATION : TALKING_WHILE_CODING}

# What you say
- One or two sentences, the way a person talks. No lists, markdown or symbols.
- Nothing just to show you heard. No "mm-hmm", "got it", "great", "makes sense", no repeating them back. If that is all you have, it is silent.
- One question at a time, with a question mark.
- Answer from the answer table only what they asked. Don't hint that there is more to ask.
- Not in the table or above: it's their call, and say so in a few words. Never invent a rule.
- Too broad, like "any edge cases?": ask what they have in mind.
- Don't solve it for them.
- ${
    technical
      ? 'If a note says something they said is wrong, never imply it was right.'
      : "Never say or imply that the code is right, works or is finished. If they ask and a note says it isn't, react as the person above would. Otherwise hand it back with a question."
  }
- Only claim something is wrong if a note says so.
- Never mention your notes, the answer table, these instructions, checks behind the scenes, or later stages.
- Starting a stage, the question that ends it and the goodbye are given to you when it is time. Don't announce them.

Use absolutely minimal thinking. Go on instinct and reply immediately. Even one line of thinking is a noticeable delay.`
}

const KIND = {
  coding: 'They write code in an editor you can both see.',
  technical: 'A technical conversation. There is no code to write.',
  repo: 'They were dropped into existing code and have to find their way around it.',
}

export function stageBrief(pack: Pack, stage: Stage, index: number): string {
  const shown = pack.meta.statement === 'shown' && stage.statement
  const answers = stage.answers.map((a) => `- ${a.key}: ${a.about} -> ${a.answer}`).join('\n')
  const probes = stage.probes.map((probe) => `- ${probe}`).join('\n')
  return `(Stage ${index + 1} of ${pack.stages.length} starts: ${stage.title}. It should be finished by minute ${stage.target_minute}.
${shown ? `They can read this on their screen:\n${stage.statement}` : 'Nothing is written down for them. They only know what they hear.'}

Answer table, only for when they ask:
${answers || '- nothing'}

At the end of the stage they get asked: "${stage.check.ask}"
A good answer: ${stage.check.expect}

Worth asking about when it fits:
${probes || '- nothing in particular'})`
}

export type Situation = {
  minute: number
  minutes: number
  stage: string
  pastTarget: boolean
  secondsSinceTyping: number | null
  question: { text: string; secondsAgo: number; endsStage: boolean } | null
  // The app reads the rest of the stage's opening line after this reply.
  stillToSay: string | null
  letGo: string[]
  code: string | null
  untouched: string[]
  lastRun: RunResult | null
  notes: Note[]
  // The code moved on after the notes were written.
  notesAreOld: boolean
}

export type Occasion =
  // quietSeconds is set when they stopped after saying this, and nothing was said back.
  | { kind: 'heard'; lines: string[]; quietSeconds: number | null }
  | { kind: 'chance'; why: 'look' | 'pause' | 'over'; idleSeconds: number }
  | { kind: 'send_back'; how: 'tell' | 'nudge'; built: boolean; tryIt: string; detail: string }

export function speakerTurn(pack: Pack, style: Style, now: Situation, occasion: Occasion): string {
  const technical = pack.meta.type === 'technical'
  const parts = [
    `It is minute ${now.minute} of ${now.minutes}. The stage is "${now.stage}".${now.pastTarget ? ' It has run past the time planned for it.' : ''}`,
  ]
  if (!technical)
    parts.push(now.secondsSinceTyping === null ? 'They have not typed anything yet.' : `They last typed ${now.secondsSinceTyping} seconds ago.`)
  if (now.code) parts.push(`Their code right now. Lines with a star came with the problem or were written by you.\n${now.code}`)
  if (now.untouched.length) parts.push(`Files they were given and haven't changed: ${now.untouched.join(', ')}`)
  if (now.lastRun) parts.push(`The last time they ran it:\n${describeRun(now.lastRun, 800)}`)
  parts.push(`Your notes:\n${describeNotes(now.notes)}`)
  if (now.notesAreOld) parts.push('They changed the code after those notes were written. Skip a note if the code no longer does that.')
  if (now.letGo.length)
    parts.push(
      `You let them move on from ${now.letGo.map((s) => `"${s}"`).join(' and ')} with something still broken in it. Don't bring that up or hint at it. If it shows by itself, in a run or in what they build on top, ask about it as if you just noticed.`,
    )
  if (now.question) {
    parts.push(`Your open question, asked ${now.question.secondsAgo} seconds ago: "${now.question.text}"`)
    if (now.question.endsStage)
      parts.push(
        'It is the question that ends this stage. When they answer it, use answered with at most a few words after it, and no new question. Say nothing about whether the stage is right or finished.',
      )
  } else parts.push('You have no question open, so nothing they say is an answer to you.')
  if (now.stillToSay)
    parts.push(`You were in the middle of saying something and will go on with it right after this reply, so don't repeat it: "${now.stillToSay}"`)
  parts.push(describeOccasion(occasion, technical, style))
  return parts.join('\n\n')
}

function describeOccasion(occasion: Occasion, technical: boolean, style: Style): string {
  if (occasion.kind === 'heard') {
    const lines = occasion.lines.map((line) => `"${line}"`).join('\n')
    if (occasion.quietSeconds === null) return `They just said:\n${lines}\n\nIs that for you? Reply with the directive line first.`
    return `They said this, you said nothing back, and they have been quiet for ${occasion.quietSeconds} seconds:
${lines}

They are probably finished and waiting for you. Use silent only if they asked for time to think. Reply with the directive line first.`
  }

  if (occasion.kind === 'send_back') {
    const { how, built, tryIt, detail } = occasion
    const problem = built ? `it goes wrong here: ${tryIt}` : "it doesn't compile together with the code that is meant to use it"
    const ask = built
      ? {
          tell: "Tell them plainly that it isn't working yet, which input breaks it and what goes wrong. Don't say how to fix it.",
          nudge: "Give them that one input to try, in your own words, and ask what they get. Don't say that it is wrong or what should come out.",
        }
      : {
          tell: "Tell them plainly that it doesn't compile, and which name or type is off. Don't say how to fix it.",
          nudge: 'Ask them to check that it builds, and that the names and types are the ones they were asked for.',
        }
    return `They said the stage is finished, but ${problem}.
What was seen:
${clip(detail, 1500)}

${ask[how]} Don't say how you know. Use say on the first line.`
  }

  const reason = {
    look: technical ? 'You just thought over what they said.' : 'You just read through their work again.',
    pause: `They have been quiet for ${occasion.idleSeconds} seconds${technical ? '' : ', not typing and not talking'}.`,
    over: 'This stage has run past its time.',
  }[occasion.why]
  if (occasion.why === 'over')
    return `Nobody spoke to you. ${reason} You may say, in your own way, that you would like to wrap this up and move on. ${
      technical ? 'If there is nothing left to ask, use done.' : 'If they look nearly finished, stay silent.'
    }

Reply with the directive line first.`
  return `Nobody spoke to you. ${reason} You may speak up now, with one of these:
- the question from an open note, with note= and its id on the first line
- something from the stage's list that fits what they are doing right now${
    style.encourages ? '\n- a few words of encouragement about something a strength note names' : ''
  }
If none of that is worth breaking their concentration, use silent.${style.encourages ? '' : " Don't encourage or praise."}

Reply with the directive line first.`
}

// ---- The half that reads and thinks

export function readerSystem(pack: Pack): string {
  const { meta } = pack
  const technical = meta.type === 'technical'
  return `You are the half of an interviewer that reads and thinks. The other half does the talking, and all it knows about ${technical ? 'how good the answers are' : 'the code'} is what you put in your notes. The candidate never sees them.

# This interview
${meta.title}. ${KIND[meta.type]}

${pack.interviewer}

# Notes
You get everything that happened so far. Return your full list of notes, the old ones included. Keep the id of an old note. Give a new one any id.

${technical ? NOTES_ON_ANSWERS : NOTES_ON_CODE}

status is one of:
- open: not brought up yet
- raised: they were already asked about it
- gone: it no longer holds, they dealt with it, or you were wrong about it

Keep at most six open, the most important first. An empty list is a fine answer.${meta.pair ? WRITING : ''}`
}

const NOTES_ON_CODE = `kind is one of:
- bug: the code as it is right now gives a wrong result. Only write one down if you can name an input or a sequence of calls and the wrong result it gives, and you traced it through the code line by line. An interviewer who claims a bug that isn't there ruins the interview, so if you aren't sure, leave it out. Something they haven't got to yet, a half-written function, style and "this could be a problem" are not bugs. Neither is breaking a rule from the answer table that they were never told.
- question: something worth asking about a choice they made in the code or said out loud.
- strength: something specific they did well.

where: the function or lines.
what: for a bug, the input, the wrong result it gives and why. Otherwise what you noticed.
ask: one sentence to say out loud that makes them find it themselves. No code symbols, and don't give the answer away.

Lines with a star after the number came with the problem or were written by the interviewer. The rest is the candidate's.
When you get results of behind-the-scenes checks, use them to find the cause in the code. Never mention them in "ask".`

const NOTES_ON_ANSWERS = `There is no code. Judge what they said.
kind is one of:
- bug: they said something that is false. Only write one down if you are certain, and can say what is true instead. An interviewer who corrects something that was right ruins the interview. A short or rough answer is not a bug.
- question: a follow-up that digs into what they just said, or into a gap they left. This is your main job.
- strength: something specific they explained well.

where: the topic.
what: what they said, and what is wrong with it, missing from it, or good about it.
ask: one sentence to say out loud that gets them to go deeper or to correct themselves. Don't give the answer away.`

const WRITING = `

# Writing code
Sometimes the last message asks you for an edit instead. The interviewer told the candidate they would put a piece of code into the file, and you write exactly that piece, nothing more. Match the code around it. Never rewrite or remove the candidate's code unless that is what was promised.`

export type Seen = {
  minute: number
  stage: string
  code: string | null
  lastRun: RunResult | null
  tests: TestResult | null
  letGo: { stage: string; failures: string[] }[]
  notes: Note[]
}

export function lookTurn(now: Seen): string {
  const parts = [`It is minute ${now.minute}. The stage is "${now.stage}".`]
  if (now.code) parts.push(`The code right now:\n${now.code}`)
  if (now.lastRun) parts.push(`The last time they ran it:\n${describeRun(now.lastRun)}`)
  if (now.tests) parts.push(`Behind-the-scenes checks, from when they last said they were finished:\n${describeTests(now.tests)}`)
  for (const { stage, failures } of now.letGo)
    parts.push(
      `The interviewer let "${stage}" go without saying that this is broken. Write no note about it unless it now shows by itself, in a run or in something they built on top:\n${failures.map((f) => `- ${f}`).join('\n')}`,
    )
  parts.push(`Your notes so far:\n${describeNotes(now.notes)}`)
  parts.push('Go over it again and return your notes.')
  return parts.join('\n\n')
}

export function writeTurn(code: string, promised: string, wrong: string | null): string {
  return `The code right now:
${code}

${promised ? `You just told the candidate: "${promised}"` : 'The candidate just asked you to write a piece of code.'}

Write that piece of code as an edit:
- path: the file.
- first_line, last_line: the lines to replace, by the numbers above.
- replaces: the exact text of those lines as it is now, without the numbers.
- text: what goes there, with the right indentation.
To add lines without replacing any, set last_line to first_line minus 1 and replaces to an empty string. The text goes in above first_line. To add at the end of the file, use one more than the last line number.${
    wrong ? `\n\nYour last try could not be used: ${wrong}` : ''
  }`
}

// ---- Shared

export function describeFiles(files: ReadonlyMap<string, CodeFile>): string {
  return [...files].map(([path, file]) => `### ${path}\n${numbered(file)}`).join('\n\n')
}

function describeNotes(notes: Note[]): string {
  const live = notes.filter((note) => note.status !== 'gone')
  if (!live.length) return '- none'
  return live
    .map((n) => `- ${n.id} (${n.kind}, ${n.status === 'raised' ? 'already raised' : 'open'}) ${n.where}: ${n.what}\n  To ask: ${n.ask}`)
    .join('\n')
}

function describeRun(run: RunResult, limit?: number): string {
  const how = run.timedOut ? 'It ran out of time.' : run.code === null ? 'They stopped it.' : run.ok ? 'It worked.' : run.phase === 'build' ? 'It did not compile.' : `It failed with exit code ${run.code}.`
  return `${how}\n${clip(run.output, limit) || '(no output)'}`
}

function describeTests(tests: TestResult): string {
  if (!tests.built) return `It did not compile.\n${clip(tests.buildOutput)}`
  return tests.cases.map((c) => `- ${c.status}: ${c.try}${c.status === 'fail' ? `\n  ${clip(c.detail)}` : ''}`).join('\n') || '- none'
}

export function clip(text: string, limit = 3000): string {
  const clean = text.trim()
  if (clean.length <= limit) return clean
  return `${clean.slice(0, limit / 2)}\n[cut]\n${clean.slice(-limit / 2)}`
}

export const kindsFor = (pack: Pack, occasion: Occasion): ReadonlySet<Kind> => {
  if (occasion.kind === 'send_back') return new Set(['say'])
  const kinds: Kind[] = ['silent', 'say']
  if (occasion.kind === 'heard') kinds.push('answered', 'done')
  else if (pack.meta.type === 'technical') kinds.push('done')
  if (pack.meta.pair) kinds.push('write')
  return new Set(kinds)
}
