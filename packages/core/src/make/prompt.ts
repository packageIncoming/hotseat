import { readFile } from 'node:fs/promises'
import { hasCode } from '../pack/schema.ts'
import { shipped } from '../shipped.ts'
import type { Draft } from './draft.ts'
import { LANGUAGES } from './languages.ts'
import type { PackRequest } from './types.ts'

export const readGuide = () => readFile(shipped('docs/writing-packs.md'), 'utf8')

export const writerSystem = (guide: string) => `You write mock interviews for an app. Someone picks the type, the length and the difficulty, says in their own words what they want to be asked about, and you write the whole interview as a folder of files. They will then sit it, out loud, with an interviewer that knows only what your files say. They never read the files themselves. So nobody catches a mistake after you, and nobody but the interviewer and the grader ever learns what is in them.

This is the guide for writing one. All of it applies.

<guide>
${guide}
</guide>

# How it works here

You can't run anything. The app writes your files to a folder and runs the checker, tries every hidden case on every reference, and tries your wrong solutions too. What fails comes back to you. Work each case through by hand anyway, line by line, against your own solution: a wrong expected value that the solution happens to share is caught by nobody.

You send files as a list. For each one:
- \`path\` starts at the top of the pack, as in \`stages/first.yaml\` or \`files/src/book.hpp\`. Plain letters, digits, dots, dashes and underscores.
- \`content\` is the whole file, exactly as it should be on disk. To take away a file you sent before, send its path with null.
- \`next\` is the path of the file that comes after it, or null if it is the last one of what you were asked for.

A reply that gets too long is cut off and lost. If what you were asked for comes to more than about two thousand lines, end the list early with \`next\` filled in, and you'll be asked to go on from there.

You also send wrong solutions, which the app uses to test your tests and then throws away. Each is in \`wrong/<stage-id>/<name>/\`, where the name says what is wrong with it. Its files are laid over \`reference/<stage-id>/\`, so send only the ones that differ.

# What was asked for

The type, format, length, difficulty and language are settled. If their text disagrees with them, the settings win.

The text can be one vague line or a page.
- If it's vague, choose. Pick one concrete problem or a few connected topics inside what they named, of the kind real interviews use, and go deep. Don't write a survey of the area, and don't take the first textbook exercise with that name, because they have probably done it.
- If it's detailed, what it says is fixed, including rules that you would have set differently. Your work is everything it left open.
- If it names something they are bad at or want to practise, at least one stage can't be finished without facing exactly that, in a way where the usual mistake shows up in a hidden case or in an answer. Never let on. Not in a title, not in what is said or shown, not in a check question or in an answer. Someone who asked to practise one thing knows it is in there somewhere. Finding where is the practice. The rubric does name it.

Size the interview by what a person can say and type while talking, not by what you could write. As a rough scale, with reading, questions and testing included, a prepared candidate finishes one to two lines of working code a minute, and gets to the bottom of one technical topic in eight to ten minutes. Then let the difficulty decide how much of the last stage most people reach.

# Exact

Two interviewers who read your files must say the same thing at every point where it matters. For each stage, go through what can come up and settle it:
- numbers: the unit, the range, whether zero and negative can happen, which way anything rounds and when, whether a sum or a product can overflow and what then
- nothing: empty input, something that was never there, something that is already gone
- the same: ties, duplicates, the same call twice
- order: whether input comes in order, what order output has
- refusals: which input is invalid, who checks it, what comes back, and what state is left behind
- lifetime: who owns what is handed over, how long something returned stays good
- size and speed: how many, how large, how often, what cost is acceptable, which threads call it

Then put each settled fact where it belongs. A rule everyone needs goes in what is shown or said. A gap you leave on purpose goes in \`answers\`, and the cases that depend on it say so in \`needs\`. Something that really doesn't matter is an answer that says either is fine, and no case may depend on it. The same fact must not read differently in two places.

What is said is heard once, by someone who can't scroll back. Keep \`say\` under about ninety words: the goal, what comes in, what goes out, and the one or two rules that shape it. When there is no \`statement\`, the exact names and types are in the starter file and the finer rules wait in \`answers\`.

Every hidden case follows from words the candidate was given. For each one, name to yourself the sentence that decides it. If you can't, the sentence is missing.

A technical round has no tests to lean on. There, \`expect\`, \`interviewer.md\` and the rubric have to name the facts themselves, and every fact has to be true. If you aren't certain of one, ask about something else.

A design round has no single right answer, and still has facts: what the system has to do, how much of it there is, and how machines, networks and stores behave. Settle the first two in \`answers\`, with every number, and check that they fit each other: how many times how often times how big has to give the total that you use later. \`expect\` and the rubric say what a good answer deals with and never which product or which box it has to have.

A behavioral round asks about things they have really done, so there are no rules, cases or right answers to settle. What has to be exact is what each question is after, what counts as having answered it, and which follow-up goes with which gap. If they tell you about themselves, such as a resume, a project or the job they want, ask about that by name. Don't add anything to it, and don't assume how it went.`

// Three replies in place of one, so that the code is written to a finished plan and the tests to
// finished code, and so that no single reply comes near the length where it would be cut off.
export function parts(request: PackRequest, toolchain: string | undefined): { step: 'planning' | 'solving' | 'writing'; ask: string }[] {
  const code = hasCode(request.type)
  const asked = `The interview to write:

type: ${request.type}
difficulty: ${request.difficulty}
minutes: ${request.minutes}
statement: ${request.statement}
pair: ${request.pair}${request.assistant ? '\nassistant: true' : ''}${request.language ? `\nlanguage: ${LANGUAGES[request.language].name}${toolchain ? `, and what is installed is ${toolchain}` : ''}` : ''}

What they want to be asked about, in their words:

<about>
${request.about.trim()}
</about>`

  const plan = {
    step: 'planning' as const,
    ask: `${asked}

Start with the plan, and send only \`interviewer.md\`. Everything else gets written from it. It has the final form that the guide describes, with every stage and its id, every rule, every number, and every point under "Exact" settled.${
      {
        coding: '',
        repo: '',
        technical: ' Write out the full right answer to every question and every follow-up you intend to ask.',
        design: ' Work out every number, and write down what a good answer to each question deals with, the usual weak spots in what people draw, and the question that puts them in the situation where it shows.',
        behavioral: ' For every question write out what it is after, the ways people leave it half answered, and the follow-up for each of those.',
      }[request.type]
    }`,
  }
  const solve = {
    step: 'solving' as const,
    ask: `Now the code. Send everything in \`files/\`, your solution for each stage in \`reference/\`, and two to four wrong solutions in \`wrong/\`.

A wrong solution is one a decent candidate would hand in believing it was right. It has one of the mistakes from your plan and nothing else wrong with it, and it builds. Between them they cover more than one stage if there is more than one.${
      request.assistant
        ? ' At least one is what a good assistant hands over when it only has the starter files and what is on the screen. The rule it is missing was said out loud, so it fails a case that has no `needs`.'
        : ''
    }

If writing the code shows that the plan is wrong somewhere, send \`interviewer.md\` again too.`,
  }
  const write = {
    step: 'writing' as const,
    ask: `Now the rest: \`pack.yaml\`, every file in \`stages/\`, ${code ? '`rubric.yaml` and everything in `tests/`' : 'and `rubric.yaml`'}.

They have to agree with what you already sent. If something there turns out to be wrong, send that file again too.`,
  }
  return code ? [plan, solve, write] : [plan, write]
}

const LONGEST = 4000
const cut = (text: string) => (text.length <= LONGEST ? text : `${text.slice(0, LONGEST / 2)}\n[...]\n${text.slice(-LONGEST / 2)}`)
const list = (items: string[]) => items.map((item) => `- ${cut(item)}`).join('\n')

export const goOn = (path: string) => `Go on from ${path}.`

export const failed = (problems: string[]) => `The files were put together and checked. This came back:

${list(problems)}

For each one, first work out which side is wrong: the solution, the test, or the words the candidate gets. Then send every file that has to change, whole, and only those. If a rule changes, it changes everywhere it is written down.`

export const doubted = (findings: string[]) => `The pack passes every check. Then someone who had never seen it read it, as if they had to give this interview in an hour. This is what they weren't sure about:

${list(findings)}

Fix each one that is real, and send every file that has to change, whole, and only those. If a rule changes, it changes everywhere it is written down. Where they are mistaken, leave it. If nothing has to change, send an empty list.`

export const READER = `You have just been handed a mock interview that someone else wrote. In an hour you give it to a candidate, out loud, and another interviewer gives the same one to someone else. All either of you knows is what is in these files. A third person grades both from the rubric, without \`interviewer.md\`.

A pack is a folder. \`pack.yaml\` has the settings and the opening and closing words. Each file in \`stages/\` has what is said when that stage starts (\`say\`), what is shown (\`statement\`, only in some packs), what the interviewer answers if asked (\`answers\`), the closing question and what a right reply to it contains (\`check\`), follow-up questions (\`probes\`) and the hidden cases. A case counts only if every answer in its \`needs\` was given, and it stops counting after the stage in \`until\`. \`files/\` is what the candidate starts with and can see from the first second. \`tests/\` is never shown to anyone.

Read all of it and look for places where the two of you would do something different, or where a candidate would be treated unfairly:

- A question a candidate is likely to ask that no file answers, or that two files answer differently.
- A hidden case whose expected result doesn't follow from what the candidate was shown and told, together with the answers it needs. Work each one out from the words first, then look at what the test expects.
- A solution that keeps every rule and would still fail a case, or not build with the tests.
- A rule that can be read two ways. Say both readings.
- A closing question whose right reply depends on something \`expect\` doesn't mention, or a rubric area where a transcript would fit two levels or none.
- Anything that gives the interview away too early: the title, the opening, a file name, a comment, a question, an answer or a case's \`try\` that points at a later stage, at a planted mistake, or at the fix.
- A fact about a language, a library, a machine or a protocol that isn't true.
- A stage that can't be done in the time it has, or is over in a quarter of it.
- Something the person asked for that the interview doesn't make them do.

Each finding says exactly where it is and what the two of you would do differently, in a few sentences. Leave out matters of taste, and don't suggest extra features. If the pack is exact, an empty list is the right answer.`

export function readAll(draft: Draft, request: PackRequest): string {
  const files = [...draft].filter(([path]) => !/^(wrong|reference)\//.test(path))
  return `The person asked for a ${request.difficulty} ${request.type} interview of ${request.minutes} minutes, about this, in their own words:

<about>
${request.about.trim()}
</about>

The pack:

${files.map(([path, content]) => `<file path="${path}">\n${content}\n</file>`).join('\n\n')}`
}
