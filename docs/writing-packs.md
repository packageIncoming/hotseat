# Writing a pack

A pack is one prepared interview: the problem, its stages, what the interviewer knows, how it is
scored, and the hidden tests. It is a folder of plain files. The app adds nothing of its own, so
anything you leave vague is decided by a model in the middle of the interview. Leave nothing vague.

## The spoiler rule

Whoever writes a pack never shows its contents to the person who will take it. Tell them the
type, the language, the length and the difficulty. Nothing else, not even the title, a hint or a
summary of what you changed.

- The candidate learns the title from the first report, and sees it in the list from then on. Nothing
  spoken or shown calls the interview by it: not the opening, not a `say`, not a heading in a `statement`.
- The title and the folder name must not give the problem away either, since the folder is on the
  candidate's disk. "Call counter" is fine. "Sliding window with late data" is not.
- File names and comments in `files/` are visible from the first second. They must not mention
  later stages.
- Real packs never go in this repo. They go in `~/Hotseat/packs/<folder>`, or wherever the app's
  settings point. The packs in the repo are `packs/warm-up`, which is for trying the app out,
  `packs/front-of-house`, which has an assistant, and `packs/small-numbers`, `packs/the-busy-hour` and
  `packs/the-other-end`, which are system design. Don't open those four before you sit them. The rest are
  behavioral ones, because everybody knows their questions.

## Order of work

1. Write the solution to every stage first, as real code or as full written answers.
2. Write down every question a candidate could ask, and the answer.
3. Write the tests against your own solutions. Then write two or three wrong solutions that a
   decent candidate might write, and make sure the tests fail them.
4. Write the stage files, `interviewer.md` and the rubric.
5. Run the checker until it says ok.
6. Go through the list under "Check it".

## The folder

```
<folder>/
  pack.yaml            what kind of interview, how long, how to build and run
  interviewer.md       everything the interviewer needs to know
  rubric.yaml          how it is scored
  stages/<id>.yaml     one file for each stage listed in pack.yaml
  files/               what the candidate starts with
  tests/               hidden tests
  reference/<id>/      your solution up to the end of that stage
```

`files/`, `tests/` and `reference/` are for coding and repo packs only. Nothing else may be at the
top of the folder, except names that start with a dot.

## Who sees what

| | Candidate | Interviewer | Grader |
|---|---|---|---|
| type, language, minutes, difficulty | before the start | yes | yes |
| `title` | with the first report | never | yes |
| `interviewer.md` | never | yes | **no** |
| a stage's `statement` | when the stage starts, if it has one | yes | if the stage was reached |
| a stage's `title` | in the report | yes | if the stage was reached |
| `say` | hears it | yes | if the stage was reached |
| `answers` | hears one when they ask | yes | if the stage was reached |
| `check` | hears `ask` | yes | if the stage was reached |
| `probes` | hears them as questions | yes | **no** |
| `files/` | all of it, from the start | all of it | as part of the code |
| `tests/` and `reference/` | never | never, only the results | only the results |
| `rubric.yaml` | area names and levels, in the report | no | yes |

Two things follow from this. The grader never reads `interviewer.md`, so anything it needs to judge
an answer must be in the rubric or in `check.expect`. And the report lists every answer the
candidate never asked for, so each one has to make sense read on its own. Stages that weren't
reached stay out of the report, so the pack can be taken again.

## How a stage goes

1. The interviewer says `say`, word for word. If statements are shown, `statement` appears.
2. The candidate works. The interviewer answers questions from `answers`, and may use a probe or
   something it saw in the code when the candidate pauses. It also looks at the code once when the
   stage passes its `target_minute`.
3. The candidate says they are done. Passing tests never ends a stage by itself.
4. The hidden cases run. Only the interviewer knows how they went.
5. The interviewer asks `check.ask`.
6. If the code is broken, the interviewer the candidate picked decides what happens: say so, hand over a failing
   input, or accept it and move on. If it isn't, the next stage starts.

## pack.yaml

| Field | | What to write |
|---|---|---|
| `title` | text | A few plain words that don't give the problem away. The candidate first sees it in the report. |
| `type` | `coding`, `technical`, `repo`, `design` or `behavioral` | Coding: a problem from a small start. Repo: dropped into code that already exists. Technical: talking only, nothing typed. Design: a system, talked through and drawn on a whiteboard. Behavioral: talking only, about things the candidate has done. |
| `projects` | `true`, optional | Only for the behavioral interviews that the app makes from somebody's resume. Leave it out, and `walk`, a stage's `chunks` and `code.json` too. |
| `difficulty` | `easy`, `medium` or `hard` | Easy: a prepared candidate finishes with time left. Medium: finishes just in time. Hard: most strong candidates don't finish the last stage. |
| `minutes` | whole number, 5 to 180 | The whole interview. It ends at this time no matter what. |
| `statement` | `shown` or `spoken` | Shown: every stage has a written `statement`, on the left of the screen. Spoken: no stage has one, and the candidate has only what they hear. |
| `pair` | `true` or `false` | Whether the interviewer may type in the file. Always false for technical, design and behavioral. |
| `assistant` | `true` or `false`, optional | Coding and repo only. Whether the candidate has an AI assistant to type to. See "Allowing an assistant". |
| `pace` | number, 0.25 to 5, optional, 1 if left out | Multiplies how long the interviewer waits before speaking up. At 1 a normal interviewer waits for a 10 second pause, and 90 seconds between comments. Use about 2 when there is a lot to read or think about in silence, 1.5 for design and behavioral, and about 0.5 for quick back and forth. |
| `key_terms` | list of text, at most 100 | Words the speech recognizer would get wrong: type names, function names, trade terms. Write them as they are said or spelled, without angle brackets. |
| `opening` | text | Spoken first. A greeting, how long it takes, and what is on the screen. Don't describe the problem here, since the first stage's `say` does that. |
| `closing` | text | Spoken after the last stage, whether that is early or just in time, so it has to fit both and can't say that time is up. No verdict on how it went. |
| `stages` | list of ids | The order they run in. |
| `code` | set of fields | Coding and repo only. See below. |
| `tests` | set of fields | Coding and repo only. See below. |

An id is lowercase letters, digits, `-` and `_`, starting with a letter or a digit. This goes for
stages, answer keys, case names and rubric areas. An answer key or a case name can be used only once in
the whole pack, not once in each stage.

`code`:

| Field | What to write |
|---|---|
| `open` | The file in `files/` that is open at the start. |
| `build` | A bash command that builds what the Run button runs. It is stopped after 120 seconds. |
| `run` | A bash command that runs it. It is stopped after 30 seconds. |
| `cxxflags` | Optional. Replaces the default flags, `-std=c++20 -O1 -g -Wall -Wextra -fsanitize=address,undefined`. |

`tests`:

| Field | What to write |
|---|---|
| `build` | A bash command that builds the hidden tests. It runs once, and is stopped after 120 seconds. |
| `run` | A bash command with `{case}` in it. It runs once for each case, with the case's name put in. |
| `timeout_seconds` | 1 to 60, optional, 10 if left out. The limit for each case. Cases run one after another, so code that hangs in all of them makes the candidate wait this long times the number of cases. 2 or 3 is usually plenty. Your own solutions have to be done in half of it. |

Commands run in the folder that holds the candidate's files, with `$CXXFLAGS` set. For the hidden
tests, `tests/` is copied into that folder too. Only `g++` is sure to be there. If you use `make` or
`cmake`, the candidate has to install it. On a Mac, `g++` is Apple's clang: `bits/stdc++.h` doesn't
exist there, and leaks aren't reported. Include the standard headers you use.

### Other languages

Use only what comes with the language. Nothing can be downloaded while a pack builds. These commands
work with the candidate's file and its `main` at the top of `files/`:

| | `code.build` and `code.run` | `tests.build` and `tests.run` |
|---|---|---|
| Python | `python3 -m compileall -q .`<br>`python3 main.py` | `python3 -m compileall -q .`<br>`PYTHONPATH=. python3 tests/cases.py {case}` |
| JavaScript | `node --check main.mjs`<br>`node main.mjs` | `node --check tests/cases.mjs`<br>`node tests/cases.mjs {case}` |
| Java | `javac -d out *.java`<br>`java -cp out Main` | `javac -d out *.java tests/*.java`<br>`java -cp out Cases {case}` |
| Go | `go build -o main .`<br>`./main` | `go build -o cases ./tests`<br>`./cases {case}` |
| Rust | `rustc --edition 2021 main.rs -o main`<br>`./main` | `true`<br>`rustc --edition 2021 tests/{case}.rs -o {case} && ./{case}` |

In Go the candidate's code is a package in a folder of its own, with a `go.mod` at the top, since a test
can't import `main`. In Rust each case is a program of its own that names the candidate's file with
`#[path = "../name.rs"]`, and `timeout_seconds` has to leave time to compile it.

## stages/\<id\>.yaml

| Field | | What to write |
|---|---|---|
| `title` | text | Only in the report. On screen the parts have no names. |
| `target_minute` | number | Minutes from the start of the interview by which this stage should be done. Each one later than the last, none past `minutes`. |
| `say` | text | Spoken word for word when the stage starts. |
| `statement` | markdown | Needed in every stage when `statement: shown`, and not allowed when it's `spoken`. The screen can't show tables, pictures or HTML. |
| `answers` | list | `key`, `about`, `answer`. Can be an empty list, `[]`. |
| `check` | `ask` and `expect` | The question asked when the candidate says the stage is done. |
| `probes` | list of text | Questions to ask when something in particular happens. Can be `[]`. |
| `cases` | list, optional | `name`, `try`, and optionally `needs` and `until`. |

`opening`, `closing`, `say`, `answer`, `ask` and `try` are read out loud by a voice. Write them the
way a person talks. No code, no symbols, no lists, no brackets. "A vector of ints", not
`vector<int>`. "Minus one", not `-1`. Read each one aloud before you keep it.

## Designing the stages

Two to five stages. The first should be finished by nearly everyone, in about a third of the time.

A good later stage makes an early choice hurt. That's what real rounds do, and it's what separates
people. Ways to do it:

- **Break an assumption the candidate made without saying so.** Times arrive in order, then they
  don't. Ids are never reused, then they are.
- **Change a rule that was easy to scatter.** Whoever put it in one place changes one line.
- **Ask for the thing their data structure can't do.** Look up by id, then best price, then cancel.
- **Raise the size.** What was fine for a hundred is too slow for a million.

Say the new rule without saying what it breaks. "Calls can arrive late now" is right. "You'll need a
different container now" is not.

For each stage, write down the choice in an earlier stage that makes it easy and the one that makes
it painful. If you can't, the stage is only more work, and you should replace it. Put both in
`interviewer.md`.

When a stage changes a rule that an earlier case checks, give that case `until`. When a stage adds a
function, see "New functions in later stages" below.

## Answers

Everything the candidate was not told, and would need to ask, is an answer. If they ask something
that isn't there, the interviewer has to make it up, so list more than you think you need.

- `key` names the gap: `ties`, `empty_input`.
- `about` says what the question is, in a form that reads well in the report: "Who wins when two
  orders have the same price".
- `answer` is what the interviewer says, in one or two sentences. A complete, final answer. Not "up
  to you", unless the tests really accept any choice.

Cover: empty input, ties, duplicates, ids that don't exist, invalid values and who checks them,
units, ranges and sizes, rounding, overflow, ordering, what is left behind after a call that was
refused, how long something returned stays valid, whether calls can come from several threads, and what
matters more, memory or speed.

An answer that is right for one question can be wrong for the one next to it. "The messages are always
valid" tells someone not to ask about the one that isn't. And if a candidate could ask early about
something that a later stage brings up, give the early stage an answer that is true and gives nothing
away, such as "You don't need that for now".

Leave two to four gaps on purpose that change the behavior and that a careful person would notice.
In a shown pack, everything else belongs in the statement. In a spoken pack more is left out, and
`say` gives the goal without the details.

## check

`ask` is asked every time, in these words, whether the code works or not. So it can't assume the code
is right, and it can't give away that it isn't. It should be a question that someone who copied the
solution would get wrong. Good ones name a concrete situation: "Someone cancels an order that already
filled. Walk me through what happens."

`expect` is what a right answer contains, written so that a stranger could mark it. Name the facts
that must be there. If the right answer depends on what they built, say what it is for each design.
The grader reads this. `ask` has to ask for everything that `expect` wants. And if a right answer leans
on something they only know if they asked, `expect` says what is right for someone who didn't.

## probes

Each probe starts with when to use it, then the question: "If they used a list for the orders at one
price, ask what a cancel in the middle costs." The interviewer reads the code as it is written, so
the condition can be about the code. Two to five for each stage. No probe may tell them the answer.

## Hidden cases and tests

A case counts from the stage it is in to the last stage, or to `until` if it's there.

- `name` is what goes in place of `{case}`.
- `try` is the input in words, as in "cancel an order that was never there". One interviewer
  hands it to the candidate and asks what they get. So it describes the input, never the expected
  result and never the fix.
- `needs` lists the answers the case depends on. If the candidate was never given one of them, the
  case is skipped instead of failed. For every case, ask: could someone who asked nothing get this
  right from what was said and shown? If not, it `needs` an answer. The key must belong to the same
  stage or an earlier one.
- `until` is the last stage where the case is still right.

Rules for the tests:

- **Exit code 0 is a pass. Anything else is a fail.** So is a crash or running out of time. Each case
  is its own process with nothing on standard input, and one crashing doesn't affect the rest.
- **Print what was expected and what came back**, with the input, on a failure. The interviewer and
  the grader read it. If there's a lot of output, only its start and end are kept.
- **End each test in the test.** It passes when `main` in `tests/` comes to its end, or calls exit with
  0 itself. When the candidate's code ends the program, the case fails, whatever the exit code.
- **Check behavior, not one implementation.** Use only the functions the candidate was told about.
  Never look at private members, internal types, a container's order, or the exact text of an error
  message that nobody specified. If two answers are both allowed, accept both.
- **Use only names the candidate was given**, in a starter file or letter by letter in the
  statement. A candidate who picks their own name for a class can't be tested. In a spoken pack the
  starter file should have the signatures.
- **Test one rule in each case.** Six to fifteen cases for a whole pack is usual. A case that checks
  three rules can't tell anyone which one is broken.
- **Don't measure time.** The sanitizers make everything several times slower. To catch a slow
  solution, pick a size where the slow one takes at least ten times `timeout_seconds` and yours takes
  under a tenth of it. Or count what makes it slow: an `operator new` of your own in the test program counts
  allocations, and an element or a comparator that counts copies and comparisons shows a scan or a copy
  where there should be none. A count is the same on every computer.
- **Don't wait for a race to happen.** It passes on most runs. ThreadSanitizer reports one even when the
  result came out right, also when an atomic with too weak an order hands over plain data. It can't be in
  one program with the address sanitizer, so build a second one without `$CXXFLAGS`:
  `g++ -std=c++20 -O1 -g -pthread -fsanitize=thread tests/threads.cpp -o threads`. Then let `tests.run` go by
  the name: `case {case} in race_*) ./threads {case};; *) ./cases {case};; esac`. It doesn't understand
  `atomic_thread_fence`, so rule that out in what the candidate is told. Some computers have two cores: a
  thread that waits calls `std::this_thread::yield()`, and ten thousand items are plenty.
- **Leave nothing behind.** Cases share a folder and run one after another. A case that writes a file
  uses its own file name.
- Memory errors and leaks end the program with a failing exit code. Undefined behavior such as signed
  overflow is printed, but the program goes on and can still pass. If it should fail, set `cxxflags`
  to the defaults plus `-fno-sanitize-recover=all`.
- The candidate may add files. If your build command names every source file, new ones are left out.
  Prefer a header, or a pattern such as `src/*.cpp`.
- `tests/` belongs to the hidden tests. Anything the candidate puts there is left out of the test
  build, and `files/tests/` is not allowed.

### New functions in later stages

All cases are built with one command, at every stage. If a test calls a function that the candidate
only writes in stage three, the build fails in stages one and two and every case fails with it. Ask
whether the function exists, inside a template:

```cpp
template <class Counter>
void forget_removes_one() {
    if constexpr (requires(Counter c) { c.forget(10L); }) {
        Counter counter;
        // ...
    } else {
        fail("there is no forget that takes a time");
    }
}
```

This also turns a wrong signature into one failed case with a clear reason, instead of a build error.
In Python ask with `hasattr`, in JavaScript import the whole module and look for the name, in Java use
reflection, and in Go make it a method and assert to an interface that has it. Rust can't ask, which is
why its cases are separate programs.
Don't put the later function in the starter file, since that tells the candidate what is coming.

## reference/

`reference/<id>/` holds your solution to everything up to and including that stage. Its files are
laid over `files/`, so include only the ones that differ. Every stage where a case applies needs one,
even when nothing had to change. It must pass every case that applies at that stage. The last one
must also build and run with `code.build` and `code.run`, with exit code 0.

Write it the way a strong candidate would in the time they have, not as a polished library.

## interviewer.md

Plain markdown, for a model that has never seen the problem and has to talk about it like someone who
has run it many times. Include:

1. The whole problem in one paragraph, all stages, with every rule.
2. The good solutions, more than one if there are, with what each costs.
3. For each stage, the early choice that makes it easy and the one that makes it painful.
4. The mistakes to expect. For each: how it looks in the code, an input that shows it, and what goes
   wrong.
5. What to leave alone: things that look odd but are fine, and choices that don't matter.
6. If `pair: true`: when it is the interviewer's turn to type, what it writes, and what it must never
   write for them. Its lines are marked, and the candidate gets no credit for them.
7. If `assistant: true`: what "Allowing an assistant" below asks for.
8. For a repo, technical, design or behavioral pack, everything in "The five types" below.

Don't write how to behave. How patient, how rude and what to do with a broken solution come from the
interviewer that the candidate picks. A pack has to work with all of them.

## rubric.yaml

Three to ten areas, usually five to seven. Each has an `id`, a `name`, a `weight`, and the four
`levels`: `miss`, `thin`, `solid`, `strong`. Levels are worth 0, 2, 5 and 10, so `solid` is the middle and
a 10 takes `strong` everywhere. The score is the average by weight. A weight is any number above zero, and
only its size next to the others matters.

Two graders reading the same transcript must pick the same level. To get there:

- **Write things that can be seen or counted.** Something was said, asked, run, or is in the code.
  "Asked about ties before writing the match loop", not "asked good questions".
- **No words of degree.** Not "clear", "good", "deep", "mostly", "well". If you need one, you haven't
  said what you would see.
- **Each level adds one fact to the one below it.** Then the grader can go up the list and stop.
- **Leave no gap and no overlap.** For any transcript exactly one level fits. Try it on three: someone
  who did nothing, someone average, someone great.
- **`miss` covers "it never came up".** Someone who ran out of time has to land somewhere. What the app, the
  network or the interviewer kept from coming up is left out of the score, and the rubric needn't say so.
- **One judgment moves one level.** With two questions, "fewer than half" is none of them, so `thin` can't
  happen, and one answer more or less jumps from `miss` to `solid`. Say what half an answer is worth.
- **`strong` must be possible in the time**, by a person, without knowing it is on the list. It is for what an
  interviewer hires on the spot. In every rubric the grader takes these as given: what came only after a hint
  or a second question, or in the middle of a ramble that the interviewer had to stop, is worth `solid` at
  most, and what is false is worth nothing. So a level needn't repeat them.
- **Say how much the hidden tests count.** "Every case of the first two stages passed" is easy to
  agree on.
- **Judge one thing once.** The same bug shouldn't cost points in three areas.
- **Say what happens to skipped cases.** "Every case that wasn't skipped", not "every case".
- **Say whether an assumption counts as a question.** Many people say "I'll assume it's sorted" and go on.
- **Don't let a probe take the credit away.** If a level counts only what they brought up themselves, the
  probe about the same thing says to wait until they are done.
- **Ask everyone for what you count.** A fact that no `say`, `check` or probe asks for only rewards luck.
- **Stand alone.** The grader doesn't have `interviewer.md`. If a level needs a fact, put it in the
  level.

A bad level and a better one:

```yaml
# Two graders will disagree.
solid: Communicated clearly and explained most decisions.

# They won't.
solid: >-
  Said which container they were using and why before writing it, and answered the closing question
  of every stage they reached with something the code really does.
```

The app follows each area from one interview to the next by its `id`, so use these ids and names, as
many as fit. Make up another only for something that none of them covers.

| `id` | `name` | What it is about |
|---|---|---|
| `correctness` | Correctness | Whether the code works. |
| `clarifying` | Asking about gaps | What they asked, and whether it was before they built on a guess. |
| `design` | Design and cost | What they chose to build it with, and whether they know what that costs. |
| `language` | Using the language | In C++: ownership, copies, undefined behavior, iterators that stop being valid. |
| `testing` | Checking their own work | What they ran or walked through without being told to. |
| `change` | Handling the change | What a new rule did to what they already had. |
| `explaining` | Explaining | Whether what they say matches what is there. |
| `reading` | Finding their way in the code | Repo: how they got to the right place. |
| `diagnosis` | Finding the cause | Repo: the real cause, or only what it looked like. |
| `knowledge` | Knowing the facts | Technical: what they had right the first time. |
| `reasoning` | Working it out | Technical: what they could get to from there. |
| `numbers` | Numbers | Design: what they worked out, and whether it decided anything. |
| `structure` | A design that holds together | Design: whether everything it has to do has a place, and one request gets all the way through. |
| `tradeoffs` | Tradeoffs | Design: the other way they could have done it, and a reason from this system. |
| `failure` | Failure and growth | Design: what happens when a part is gone, slow or ten times as busy. |
| `depth` | Going deep | Design: how far down they get in the one part that is hard. |
| `on_question` | Answering what was asked | Behavioral: whether the story is about the thing in the question. |
| `specific` | Being specific | Behavioral: numbers, dates, names of things, what people said. |
| `own_part` | Your own part | Behavioral: what they did themselves, apart from what the team did. |
| `other_side` | The other person's side | Behavioral: what the other people wanted, and why. |
| `result` | How it ended | Behavioral: what came of it, and how they know. |
| `reflection` | What you took from it | Behavioral: what they did in another way since. |
| `length` | Length and order | Behavioral: how long the first telling takes, and whether it goes in order. |
| `follow_ups` | Follow-up questions | Behavioral: whether an answer has something new in it. |
| `prompting` | Asking the assistant | Assistant: what they told it, and in what size of steps. |
| `reviewing` | Reading what came back | Assistant: what they looked at, asked or ran before they built on it. |
| `owning` | Knowing every line | Assistant: whether they can say what the lines they kept do. |
| `catching` | Catching its mistakes | Assistant: what was wrong in what they took, and who found it. |
| `steering` | Staying in charge | Assistant: who decided how it is built. |

## The five types

**coding.** A small start and a problem that grows. The starter file has the signatures and compiles
as it is. `code.run` runs a small `main` that is the candidate's to change.

**repo.** The candidate lands in code they have never seen, with very little said. That's the point of
it, so usually `statement: spoken`, and the first `say` is how a colleague would describe a ticket:
what's wrong or wanted, and no hint of where.

- `files/` is the whole repo. It must read like real code that someone else left: several files,
  naming that is consistent but not perfect, a README that is a little out of date, some tests of its
  own (not in a folder named `tests/`). A few hundred to a few thousand lines, more than can be read
  in the time. The limit is 600 KB, text files only.
- Anything planted has to be a mistake people really make. No comment may point at it.
- `code.run` runs the repo's own tests or its program, so the candidate has a way to see what happens.
  With the last reference it must exit with 0.
- `interviewer.md` also has a map of the repo: each file and what it does, the path one request takes
  through it, where each planted problem is, and what fixing it properly looks like next to a patch
  that only hides it.
- `answers` holds what a colleague would know: who calls this, what the numbers mean, what must not
  change.
- `reference/<id>/` has only the files you changed.

**technical.** Talking only. No `code`, no `tests`, no `files/`, `tests/` or `reference/`, no `cases`,
and `pair: false`.

- Each stage is one topic or one part of a design. `say` is its first question, `probes` are how you
  go deeper, and `check.ask` is the question that closes it.
- They only hear a question and never see it. So `check.ask` is one situation and one question, in under
  forty words, and it never takes back a fix that they have probably just given.
- Go down, not across. Three topics to the bottom beat ten on the surface.
- `interviewer.md` has the full right answer to every question and probe, with the numbers, plus the
  usual wrong answers and the follow-up that exposes each. The interviewer goes by this, so check
  every fact against a source, especially about the C++ standard, memory ordering, caches and
  networks. Say which version of the standard you mean.
- `answers` holds the limits of the question: which platform, which standard, how many messages a
  second.
- With `statement: shown` you can put a snippet or a system's requirements on the screen to talk about.
- Rubric levels name the facts: "Said that a data race is undefined behavior even if the variable is an
  int", not "understands data races".

**design.** A system, talked through and drawn. The candidate has a whiteboard with four kinds of box
(client, service, store, queue), arrows with labels, text and a pen. No `code`, no `tests`, no `files/`,
`tests/` or `reference/`, no `cases`, `pair: false`, and `pace: 1.5`, since people go quiet while they draw.
`packs/the-busy-hour` is a whole one, for when you have sat it yourself.

The interviewer and the grader get the whiteboard in words: what each box is called, what points to what,
what is written next to it. So a level can count what is on it, and never how neat it is or where it stands.

There is no single right design. There are facts, though, and you settle them: what the system has to do,
how much of it there is, and how machines, networks and stores behave.

- `answers` hold what it has to do and every number: how many, how often, how uneven, how big, how fast, how
  long it's kept, what may be lost or come twice. They belong to the first stage, where people should ask.
  Check that they fit each other. How many times how often has to give the total that a later stage uses.
- Four to six stages. First what it has to do, with the numbers. Then a first drawing from end to end, done
  after about a third of the time. From there each stage pushes on one thing: ten times as much, a machine
  that is gone, two things at once that don't agree, something slow on the other side, what it costs. One of
  them goes to the bottom of the part that is hard.
- A stage that pushes is a situation, not a topic. "The payment company doesn't answer. What does this person
  see?" is right. "Talk about fault tolerance" is not. You don't know what they drew, so name what the system
  does and never a box.
- `check.ask` has to make sense for any design. Good ones ask for a moment to be followed through the drawing,
  or for a number that comes from it.
- `check.expect` has the sums with their results and how far off is fine, what a good answer deals with in
  whatever way it does, and what is wrong no matter how it was drawn. It never asks for one product or one box.
- The condition of a probe is something on the whiteboard or something they said: "If two services write to
  the same store, ask which of them decides." A probe asks what happens. It never names what is missing.
- `interviewer.md` has every number worked out, one design that holds, and at least one other with what it
  costs instead. Then the weak spots that people draw, each with the situation where it shows. Then what makes
  a later stage easy or hard. If times matter, a table of how long things take, checked against a source.
  Under "leave alone", put products, languages and anything that is only another way.
- In the rubric, a level for a drawing says at which moment it counts, such as the end of the first drawing. A
  level for a reason or a number asks for their words, since a box doesn't show that they know why. If a level
  needs to know what is real, such as how long something takes, the sizes are in the level. If it counts what they
  got to before being asked, it says that the opening and the closing question don't count as asking. Use what the closing questions
  ask for, so that everybody gets the chance.

**behavioral.** Talking only, about things the candidate has really done. No `code`, no `tests`, no
`files/`, `tests/` or `reference/`, no `cases`, `pair: false`, `statement: spoken` and `pace: 1.5`.
`packs/two-ways` is a whole one.

There is no answer key. Nobody can check what a person says about their own life, so no file says what a
right answer is, or calls one wrong. What has to be exact is what each question is after, how you can tell
that it was answered, and which follow-up goes with which gap.

- Each stage is one question. Give it seven to nine minutes when it asks for a story: a few seconds to
  think, two or three minutes to tell it, two to four follow-ups of under a minute each, and the closing
  question. Four or five minutes are enough for one that doesn't, such as why they want this kind of work.
  So 30 minutes hold four stories at most.
- `say` asks for one thing that happened, in words anybody understands. One question, not two. Don't say
  what you hope to hear: "Tell me about a time you showed ownership" tells them what to claim. Ask about the
  situation, and let them show it.
- `answers` holds what people ask back: does it have to be from a job, how recent, is a small one enough,
  can they use the same story twice, what if they never had one. Someone with no job yet must be able to
  answer every question. These aren't listed in the report, since nobody has to ask them.
- `probes` name a gap in what was told and the question that goes there: "If somebody else decided, ask what
  that person got to hear from them." Cover the usual ones: it's all "we", there was no other option, no
  end, no way to tell that it worked, a word like "handled" or "aligned" where something happened. No probe
  may hint at what would be good to say.
- `check.ask` closes the question, in the same words for everyone, so it asks for the part that people
  leave out by themselves: how somebody else would tell it, what they have done differently since, how the
  same thing went the last time. The app asks it, so nothing in `interviewer.md` tells the interviewer to.
  It is asked no matter what, so it has to make sense after any story: one that went badly, one where they
  did nothing, and also after "I've never had that".
- `check.expect` is what should have come up by the end of the question, in the story or in a follow-up,
  and then what the closing question should bring. Say what doesn't count: "That it went fine, with nothing
  behind it, is not enough." Say what an honest "it never came up again" is worth.
- `interviewer.md` says what the round is for, how the time splits, and for each question what it is after,
  the ways people leave it half answered, and the follow-up for each. Under "leave alone", put what must not
  be held against anyone. It has no example of a good answer, since an interviewer who has one in mind steers
  people to it.
- Difficulty is how far from a prepared story the questions are. Easy: the ones everybody prepares for.
  Medium: they have to pick a story and bend it. Hard: few people have one ready, or the follow-ups stay on
  one story until there is nothing left to say about it.
- In the rubric, count over the questions that were reached: none, fewer than half, at least half, every
  one. Questions they never got to because they took too long count as reached. The grader knows two terms. The first telling is what they say to the question of a stage until the
  interviewer asks something else. A follow-up is every question after that, and an answer to one counts
  when it has something new in it. A level is about how a thing
  was told, never about whether what they did was right or impressive. Make sure that every fact a level needs
  is asked for somewhere, by a closing question or a probe.
- Don't use a company's own list of values or principles, and don't copy questions from a list on the web.

## Allowing an assistant

With `assistant: true` the candidate has an AI assistant next to the code, as in most editors now. They type
to it, it answers, and it offers changes that they take or turn down. It is a good one, nobody tells it to
make mistakes, and using it as much as they like is fine. What the round is about is whether they stay the
one who knows what is going on.

| It sees | It doesn't see |
|---|---|
| `files/` with everything they changed, and what the last run printed | any `statement`, anything said out loud, the answers, the tests, this pack |

So it gets the rules from the candidate or not at all, and a round is only worth sitting when that matters.
Build it like this:

- **Say the rules that count out loud.** For every stage, at least one rule that decides a case is in `say`
  and nowhere else: not in a `statement`, which can be pasted, and not in the starter files. With
  `statement: spoken` that happens by itself, so prefer it.
- **Don't lean on `needs` for this.** A case that `needs` an answer is skipped for someone who never asked, so
  it never catches the one who took the code as it came. Gaps in `answers` still belong in the pack, and the
  rubric says what guessing at one costs.
- **Take a problem that has a usual solution, and rules that aren't the usual ones.** Left without the rules, a
  model writes the usual one. It builds, it reads well, and it is wrong here. The rules have to be ones that a
  real team could have, and nothing may point at them.
- **Never fool anybody.** No comment that lies, no trap in a file name, nothing written for the assistant to
  trip over. In a repo, a README that is a little out of date is as true to life as in any other.
- **Let a later stage undo something it decided.** An assistant picks a container or a signature without being
  asked. Have the next rule depend on that choice.
- **More in the same time.** Typing is no longer what takes long. Reading, asking and explaining are. Count on
  about twice the code of a pack without one, and on as much talk.
- `check.ask` is about code that is there, asked so that someone who only took it can't answer: "Walk me
  through what yours does when the same one comes twice."
- `probes` start from what the assistant likes to write: "If they took a lookup that adds the key when it's
  missing, ask what is in there after a lookup for a stranger."
- `interviewer.md` also says, for each stage, what the assistant writes when it isn't told the rule, and which
  input shows it. Don't write that they shouldn't have used it.

The rubric needs the five areas `prompting`, `reviewing`, `owning`, `catching` and `steering`, next to one to
five others. Their levels count things like in any other area:

- `prompting`: the rules they passed on in the request where they mattered, and whether a request asked for
  one piece or for all of it.
- `reviewing`: changes they took after saying, asking, running or changing something about them, against
  changes they took with nothing.
- `owning`: questions about lines they kept that they answered with what the line really does.
- `catching`: things that were wrong in what they took. Give `strong` to someone who got nothing wrong back,
  because they had passed on every rule, and say so in the level.
- `steering`: who named the container, the signatures and the order of work first, they or the assistant. That
  they took over its idea and gave a reason of their own counts as theirs.
- Say in each of the five where someone lands who never typed to it or took nothing from it. In `owning` and
  `steering`, the lines they wrote themselves count like the ones they took, so they can still get all of it.
- No area gives points for using it little or takes them for using it a lot. In `correctness` and the like, say
  that the whole program counts, whoever wrote the line.

Then try it. Give a strong model your starter files, with whatever is on the screen, and ask it to do the stage.
What comes back has to fail at least one case that has no `needs`. If it passes them all, the round tests nothing.

## Check it

In the folder that Hotseat was cloned into, run:

```
npm run check-pack -- "$HOME/Hotseat/packs/<folder>"
```

It reads every file, lists every problem it finds, builds the tests against each reference, runs each
case that applies at each stage, and prints how many ran. It says `ok` and exits with 0, or lists what
is wrong and exits with 1. The app refuses any pack that doesn't pass. Look at the counts too: if a
stage ran fewer cases than you meant, a case is in the wrong stage or has the wrong `until`.

This runs the pack's code on your computer without asking first, so don't check one from somebody you don't trust.

It can't tell you if the pack is good. Check these yourself:

- The starter files build with `code.build`, and fail the first stage's cases.
- Each wrong solution you wrote fails the case it should, and none that have nothing to do with it.
- A second right solution, built differently from yours, passes everything.
- Every rule a case depends on is in a `say`, a `statement`, or an answer the case `needs`.
- Nothing the candidate can see before a stage starts gives that stage away: title, folder name, file
  names, comments, the opening, earlier statements.
- Everything spoken sounds normal out loud.
- Someone could run this interview from `interviewer.md` and the stage files alone, without asking you
  anything.

## Common failures

| What goes wrong | Why |
|---|---|
| Every case fails in stage one | The tests call something that only exists later. See "New functions in later stages". |
| A candidate is failed for a rule nobody told them | The case is missing `needs`. |
| A right answer fails | The test checks how it was done, or a tie that was never settled. |
| An old case fails after the rules change | It's missing `until`. |
| The interviewer invents a rule | There was no answer for that question. |
| The interviewer reads symbols out loud | Code in `say`, `answer`, `ask` or `try`. |
| Everybody scores the same | The rubric uses words like "good", or the first stage takes the whole hour. |
| The interviewer and the pack disagree | `interviewer.md` says how to behave. Take that out. |
| YAML errors on ordinary sentences | A colon followed by a space in plain text. Use `>-` and put the text on the next line, indented. |

## A complete small example

This pack passes the checker as it is. It is spoken, so no stage has a `statement`. For one that is
shown, see `packs/warm-up`.

`pack.yaml`

```yaml
title: Call counter
type: coding
difficulty: easy
minutes: 25
statement: spoken
pair: false
key_terms:
  - CallCounter
  - multiset
  - deque
  - upper bound
opening: >-
  Hi, good to meet you. We've got about twenty five minutes and one problem that grows a little as we
  go. There's a small header open in front of you. Talk to me while you work.
closing: >-
  That's all I had. Thanks, I enjoyed that. You'll get your report in a minute.
stages:
  - window
  - late
code:
  open: call_counter.hpp
  build: g++ $CXXFLAGS main.cpp -o main
  run: ./main
tests:
  build: g++ $CXXFLAGS tests/cases.cpp -o cases
  run: ./cases {case}
  timeout_seconds: 3
```

`stages/window.yaml`

```yaml
title: Count recent calls
target_minute: 11
say: >-
  We're counting phone calls. Record gets the time of a call, in whole seconds. Count gets the current
  time, and tells you how many calls came in during the last sixty seconds. Both are in the header,
  empty. How would you do it?
answers:
  - key: edge
    about: Whether a call exactly sixty seconds ago still counts
    answer: No. Exactly sixty seconds ago is already too old.
  - key: order
    about: Whether calls are recorded in time order
    answer: Yes, for now they always arrive in order. Two calls can have the same time.
  - key: now_order
    about: Whether the current time passed to count can go backwards
    answer: No. It never goes backwards, and it's never earlier than the last call.
  - key: size
    about: How many calls to expect
    answer: Up to a million calls a day, and count is called about as often as record.
check:
  ask: Say it runs for a month. What happens to the memory it uses?
  expect: >-
    It has to match their code. If old calls are thrown away, memory stays at about one minute of
    calls. If they are kept, it grows with every call ever recorded, and they should say that and how
    they would fix it.
probes:
  - If count goes through every call ever recorded, ask how long it takes at the end of the day.
  - If they drop old calls inside count, ask what happens if nobody calls count for a week.
cases:
  - name: counts_recent
    try: record three calls a few seconds apart and count right after
  - name: drops_old
    try: record a call, then count two minutes later
  - name: same_time
    try: record two calls in the same second
  - name: edge
    try: record a call and count exactly sixty seconds later
    needs: [edge]
```

`stages/late.yaml`

```yaml
title: Late calls and forgetting
target_minute: 23
say: >-
  Two changes. Calls can show up late now, so record might get a time that's older than one you've
  already seen. And I need one more function, called forget. It takes a time, removes one call recorded
  at that time, and returns true if there was one to remove.
answers:
  - key: how_late
    about: How late a call can arrive
    answer: Up to ten minutes. If it's already too old when it arrives, it just never counts.
  - key: forget_old
    about: What forget returns for a call that is already too old to count
    answer: Either is fine. Nobody will ever ask for those.
check:
  ask: Three calls arrive in the order ten, thirty, twenty. Walk me through what's stored after each one.
  expect: >-
    They name what their container holds after each call, and it matches the code. A sorted container
    ends as ten, twenty, thirty. An unsorted one ends as ten, thirty, twenty, and then they also say how
    count still gets the right number.
probes:
  - If they still take old calls off the front of a deque, ask what is at the front after a late call.
  - If forget erases by value from a multiset, ask what happens when two calls have the same time.
cases:
  - name: late_call
    try: record a call at one hundred, then one at eighty, then count at one hundred and forty five
  - name: late_too_old
    try: record a call at five hundred, then a late one from two minutes before it, then count
  - name: forget_one
    try: record two calls in the same second, forget one, then count
  - name: forget_missing
    try: forget a call that was never recorded
```

`rubric.yaml`

```yaml
areas:
  - id: correctness
    name: Correctness
    weight: 4
    levels:
      miss: Fewer than three of the first stage's cases ever passed.
      thin: At least three first stage cases passed, and none from the second stage.
      solid: At least three first stage cases passed, and one to three from the second stage.
      strong: At least three first stage cases passed, and all four from the second stage.
  - id: clarifying
    name: Asking about gaps
    weight: 2
    levels:
      miss: >-
        Asked none of these. Whether exactly sixty seconds ago counts, whether calls arrive in order,
        how many calls there are.
      thin: Asked exactly one of the three.
      solid: Asked two or three of them, at least one only after writing code that depends on it.
      strong: Asked two or three of them, each before writing the code that depends on it.
  - id: design
    name: Design and cost
    weight: 2
    levels:
      miss: Never said what container they were using.
      thin: Named the container, but gave no right cost for any operation on it.
      solid: Named the container and gave the right cost of record or of count, not both.
      strong: Named the container and gave the right cost of both record and count.
  - id: change
    name: Handling the change
    weight: 2
    levels:
      miss: Did not reach the second stage, or never said whether late calls affect the first version.
      thin: Said it only after a failed run, or after the interviewer pointed at it.
      solid: Said whether late calls break the first version, and why, before running anything.
      strong: Did the same, and before typing also named what else had to change, or said that nothing did.
```

`interviewer.md`

```markdown
# The problem

`CallCounter` stores the times of phone calls, in whole seconds. `record(t)` adds a call. `count(now)`
returns how many calls have a time later than `now - 60` and no later than `now`. In stage one calls
arrive in order and `now` never goes backwards. In stage two calls can arrive up to ten minutes late,
and `forget(t)` removes one call with exactly that time and returns whether there was one.

# Good solutions

- Stage one: a deque. Push to the back, drop from the front what is sixty or more seconds old. Each call
  is added and dropped once.
- Stage two: a multiset of times. `record` and `forget` cost log n. `count` drops what is too old, then
  takes the size.
- Also good: sixty counters, one for each second, with the second each belongs to. Every operation takes
  constant time, and stage two needs almost no change.

# How stage two bites

- Easy if they kept counters by second or a sorted container.
- Painful with a deque: a late call goes on the back, so the front is no longer the oldest. Old calls stay
  behind newer ones and get counted.

# Mistakes to expect

- `now - t <= 60` in place of `<`. Record at 0, count at 60. It gives 1, and should give 0.
- A late call pushed on the back of a deque. Record 100, then 80, count at 145. It gives 2, and should
  give 1.
- `multiset::erase(t)` in `forget`. It removes every call with that time. Record 10 twice, forget 10, count
  at 11. It gives 0, and should give 1.
- `find` returns `end()` and they erase it without checking. Forget on an empty counter crashes or
  hangs, and should return false.

# Leave alone

- `int` for the count, `long` for the times.
- Whether old calls are dropped in `record` or in `count`.
```

`files/call_counter.hpp`

```cpp
#pragma once

class CallCounter {
public:
    void record(long time) {
    }

    int count(long now) {
        return 0;
    }
};
```

`files/main.cpp`

```cpp
#include <iostream>

#include "call_counter.hpp"

int main() {
    CallCounter counter;
    counter.record(10);
    counter.record(12);
    std::cout << counter.count(15) << " calls\n";
}
```

`reference/window/call_counter.hpp`

```cpp
#pragma once

#include <deque>

class CallCounter {
public:
    void record(long time) { times_.push_back(time); }

    int count(long now) {
        while (!times_.empty() && times_.front() <= now - 60) times_.pop_front();
        return static_cast<int>(times_.size());
    }

private:
    std::deque<long> times_;
};
```

`reference/late/call_counter.hpp`

```cpp
#pragma once

#include <set>

class CallCounter {
public:
    void record(long time) { times_.insert(time); }

    int count(long now) {
        times_.erase(times_.begin(), times_.upper_bound(now - 60));
        return static_cast<int>(times_.size());
    }

    bool forget(long time) {
        auto it = times_.find(time);
        if (it == times_.end()) return false;
        times_.erase(it);
        return true;
    }

private:
    std::multiset<long> times_;
};
```

`tests/cases.cpp`

```cpp
#include <functional>
#include <iostream>
#include <map>
#include <string>

#include "../call_counter.hpp"

namespace {

int failures = 0;

void fail(const std::string& why) {
    std::cout << why << "\n";
    ++failures;
}

void expect(const std::string& what, long got, long want) {
    if (got != want) fail(what + ": expected " + std::to_string(want) + ", got " + std::to_string(got));
}

template <class Counter>
void forget_one() {
    if constexpr (requires(Counter c) { c.forget(10L); }) {
        Counter counter;
        counter.record(10);
        counter.record(10);
        expect("forget(10) after two calls at 10", counter.forget(10), true);
        expect("count(11) after two calls at 10 and one forget", counter.count(11), 1);
    } else {
        fail("there is no forget that takes a time");
    }
}

template <class Counter>
void forget_missing() {
    if constexpr (requires(Counter c) { c.forget(10L); }) {
        Counter counter;
        expect("forget(10) with no calls", counter.forget(10), false);
        counter.record(20);
        expect("forget(10) with one call at 20", counter.forget(10), false);
        expect("count(21) after that", counter.count(21), 1);
    } else {
        fail("there is no forget that takes a time");
    }
}

const std::map<std::string, std::function<void()>> cases = {
    {"counts_recent", [] {
         CallCounter counter;
         for (long t : {10, 12, 15}) counter.record(t);
         expect("count(16) after calls at 10, 12, 15", counter.count(16), 3);
     }},
    {"drops_old", [] {
         CallCounter counter;
         counter.record(10);
         expect("count(130) after a call at 10", counter.count(130), 0);
     }},
    {"same_time", [] {
         CallCounter counter;
         counter.record(10);
         counter.record(10);
         expect("count(10) after two calls at 10", counter.count(10), 2);
     }},
    {"edge", [] {
         CallCounter counter;
         counter.record(10);
         expect("count(69) after a call at 10", counter.count(69), 1);
         expect("count(70) after a call at 10", counter.count(70), 0);
     }},
    {"late_call", [] {
         CallCounter counter;
         counter.record(100);
         counter.record(80);
         expect("count(145) after calls at 100 and 80", counter.count(145), 1);
     }},
    {"late_too_old", [] {
         CallCounter counter;
         counter.record(500);
         counter.record(380);
         expect("count(501) after calls at 500 and 380", counter.count(501), 1);
     }},
    {"forget_one", forget_one<CallCounter>},
    {"forget_missing", forget_missing<CallCounter>},
};

}  // namespace

int main(int argc, char** argv) {
    if (argc != 2 || !cases.contains(argv[1])) {
        std::cout << "no such case\n";
        return 2;
    }
    cases.at(argv[1])();
    return failures == 0 ? 0 : 1;
}
```
