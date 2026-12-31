# The look

Two chairs facing each other. The h is yours. Theirs depends on who you picked. Everything else is quiet.

## Rules
- Colors only from the variables in `../themes/tokens.ts`, never a hex or a color name anywhere else, SVG and charts included. They are worked out from the theme, so a color that is missing gets added there.
- Yellow (`--highlight`) is what is picked. `--voice` is you talking. Neither is ever a button. Buttons and the action block are `--accent`.
- One Slab on a screen: the one thing to do there.
- Every screen but the session is a `Split`: choose or read on the left, see what you're getting on the right, do it on the slab.
- Red, amber and green are results only, always as a `Disc` with its word next to it.
- 16px text, `--small` for a second line, nothing under 13. Mono is for code and paths only, never for numbers.
- No boxes around things. Rows run edge to edge with a line between them. No pills, shadows, gradients, all caps, middle dots or icons.
- An error goes where the thing went wrong. Nothing that appears later may move what someone is using.

## Pieces, all from `look/index.ts`
| For | Use |
|---|---|
| A screen | `<Split nav={<Nav at="progress" />} side={...}>`. The left scrolls by itself. `wide` for the report. `Nav` knows where to go by itself: `home`, `calendar`, `interviewers`, `progress`, `settings`, and `at` is the one this screen belongs to |
| Unsaved changes | `useAskBeforeLeaving(changed ? (leave) => ... : null)`. Called when someone uses the navigation. Call `leave()` if they want to go anyway |
| Its heading | `<Title right={<button className="btn">}>`. Takes the focus on a new screen |
| The right side | `<div className="side-top">`, or `side-scroll` when it is long to read, then `Floor` if there are chairs, then `Slab` |
| The action | `<Slab title note onClick>`, or `form="id"` to submit a form. `is="wait"` when something is missing, `is="busy"` while it runs, with Cancel inside |
| Chairs | `<Floor><MyChair /><Chair persona={id} /></Floor>`. `persona={null}` is a surprise, under a sheet. Anywhere else they are 24 by 32 |
| Pick one of a few | `<Choices label options value onChange>`. Real radios. `note` is a second line, `fit` for short words, `hideLabel` for filters |
| Pick from a list | `<div className="list">` with `--columns` set, and `<PickRow>` for each line. `list-row` alone for a line that isn't picked. A button in a list: `className="list-row pickable"` with `aria-pressed` |
| A field | `<Field label hint problem>{(props) => <input {...props} />}</Field>`. Same for `textarea` and `select` |
| Files dropped in | `<div className="drop">`, and `over` while one is above it, with what goes there and a button to choose one |
| Forms | `<form className="form">`, and `side-by-side` for two short ones |
| Buttons | `className="btn"`. `btn main` only where there is no slab. `txt` for something small or somewhere to go. `buttons` around several |
| How it went | `<Disc full tone>`. 1 good: held, passed, caught it. 0.5 warn: was told. 0 bad: slipped, failed, never knew. No tone for a level: 0, 0.25, 0.75, 1. `<NotRun />` for a test that never ran |
| What a round is | `<Plan type statement pair assistant>`, 60 by 40. The name of a problem or scenario never shows before its first report, so a list says what kind of round it is and shows this. `list-head` splits a list into new and done |
| Length | `<Length minutes>` |
| A quote | `<Quote at>` for you, with `assistant` for what was typed to it or taken from it, `persona` for them, `code` for code. `at` is in milliseconds. `play` adds a button for words that were recorded |
| Wrong | `Problems` in `../parts.tsx`, or `problem` on a Field |
| Empty | `<Nothing title>` with a sentence and a button |
| Text | `muted` for quieter, `lead` for an opening line, `unseen` for screen readers only |
| Session | `<TimeBar>`, `<TimeLeft>`, `<Across>` (mic, your chair, what they are doing, their chair), or its parts `<MicSwitch>`, `<Meter>`, `<Sign>`. `<Trouble>` at the left of the bar |

Your own layout goes in a CSS file next to your screen.
