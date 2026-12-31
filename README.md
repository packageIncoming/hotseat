<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup.svg" alt="Hotseat" width="380">
  </picture>
</h1>

A desktop app that runs mock interviews out loud. The interviewer hears you, reads your code while you write it, asks about it, and changes the requirements partway through. At the end you get a scored report that quotes what you said and wrote.

![A coding interview: the problem on the left, the editor on the right, and at the top who is talking and the time left](docs/images/session.png)

## What an interview is like

- You talk, and the interviewer talks back. You type nothing but code, except in interviews with [an AI assistant](#with-an-ai-assistant).
- Think out loud as much as you like. It listens, and it answers when you ask it something.
- You can build and run your code at any time. Output, compile errors and crashes show under the editor.
- When you say you're done with a part, hidden tests run and the interviewer asks a question about your code. Then the next part starts.
- In some interviews the interviewer can also type in your file. Its lines are marked, and you get no credit for them.
- It tests you. It doesn't teach, and it won't give you the answer.
- What the problem is called stays hidden until the report, so the name can't give it away.

Rounds without code are only the two of you talking. The light shows whose turn it is, and your chair fills up as you speak.

![A round without code: two chairs, a clock, and a light on the one who is talking](docs/images/talk.png)

## What you need

- Windows 10 or 11, macOS 13 or newer, or Linux
- [Node.js](https://nodejs.org/en/download), the LTS version (22.18 is the oldest that works), and [Git](https://git-scm.com/install/)
- A C++ compiler. On Windows it runs inside WSL, which is Linux inside Windows.
- A microphone and headphones. With speakers, the interviewer can hear itself.
- An API key from Anthropic and one from ElevenLabs. Both cost money. See [What it costs](#what-it-costs).

It has been used on Windows and tested on Linux. Nobody has tried it on a Mac yet.

Never used one of these? The [install guide](docs/install.md) starts from nothing and shows what you should see after each step.

## Quick start

On Windows, use PowerShell, not the WSL window. On Ubuntu 24.04 or newer, there are [two more commands](docs/install.md#2-get-hotseat) to run after `npm ci`.

```sh
git clone https://github.com/packageIncoming/hotseat.git
cd hotseat
npm ci
npm run check-pack -- packs/warm-up
npm start
```

The fourth line checks that C++ code can be built and run. It should end with a line that starts with `ok:`.

The first start asks for your two keys and checks your microphone and speakers. Then pick an interview and an interviewer, and press **Start interview**. The 15 minute coding one is a warm-up.

Something not working? Look it up in [Troubleshooting](docs/install.md#troubleshooting).

## Pick an interview and an interviewer

![The list of interviews on the left, the interviewers on the right, and the start button](docs/images/home.png)

The list shows each interview's type, language, length and difficulty, and nothing about the problem itself. You find out what it's called in your first report on it. **Surprise me** picks the interview, the interviewer or both for you, and doesn't say which until the report.

| Type | What happens |
| --- | --- |
| Coding | You write code for a problem that grows as you go. The problem is on screen, or you only hear it. |
| In a repo | You land in code you have never seen and have to fix or add something. |
| Technical, no code | Questions and answers only, such as C++. |
| System design | You draw a system on a whiteboard and talk it through. |
| Behavioral | Questions about things you have done, with follow-ups. |

Any interviewer works with any interview.

| Interviewer | When you say you're done and it's broken |
| --- | --- |
| Direct | Tells you what's wrong and expects you to fix it. |
| Nudge | Friendly. Hands you an input that breaks and lets you find out why. |
| Rude | Impatient, and talks over you. Moves on without telling you it's broken. |

## Make your own interview

![The form for making an interview: kind, format, language, length, difficulty, and what you want to be asked about](docs/images/make.png)

Press **Make your own**, pick the kind, length and difficulty, and say what you want to get poked at. A model writes the whole interview, with solutions and hidden tests, and the app runs them until everything passes. That takes roughly 15 to 30 minutes and $2 to $5 on your Anthropic key, and you can close the page while it works. You aren't told what is in it.

## System design on a whiteboard

![A system design interview: boxes and arrows on the whiteboard, and at the top who is talking and the time left](docs/images/board.png)

You draw while you talk: clients, services, stores and queues, arrows between them, text, and a pen for the rest. Pull an arrow out of the edge of a box, and it stays attached when you move things. The digits 1 to 8 pick a tool, and you can place, name, connect, move and delete from the keyboard too.

The interviewer sees what is on the whiteboard and asks about it by name: that queue, what happens when it's full? It gets the names and arrows as text. When you draw something by hand, a picture of the whiteboard goes to Anthropic too. The report shows the whiteboard the way you left it, and the way it was at each thing it quotes.

Three come with Hotseat, and **Make your own** can make more.

## With an AI assistant

Some companies let you use an AI assistant in the interview and watch how you use it. In interviews marked **AI assistant**, there is one next to your code. You type to it, and it answers and offers changes. You accept, edit or reject each one.

- It sees the files in the editor and what your last run printed. It doesn't see the problem, the hidden tests or the interviewer's notes, and it can't hear anything. So tell it what it needs to know.
- The interviewer sees what you type to it and what you take, and asks about it. Using it is never held against you.
- Its lines are marked in the editor. They don't count as your code, but you have to be able to explain them.
- The report says how you asked, whether you read what came back, whether you caught its mistakes, and who decided how things are built.

The assistant uses your Anthropic key, like everything else here that thinks. Pick its model in Settings, under **Models**. One interview with an assistant comes with Hotseat, and **Make your own** can make more.

## Your own projects

Press **Your own projects** to be asked about what you've built: why you did it that way, what broke, and what the numbers mean. Add your resume as a PDF, `.docx`, markdown or text file. If you want, also add a README or notes, and paste the posting of a job. Then pick your whole resume or one project, the length, and how technical it gets. It takes a few minutes, and by the prices on December 30, 2026 it should cost less than $1.

The whole files are sent to Anthropic, which writes the questions. What it wrote, with lines from your resume in it, goes there again during the interview and for the report. ElevenLabs gets the questions and the names of your projects and tools. Your resume isn't kept unless you say so.

The interviewer knows only what you gave it and what you say. It asks how things work until you run out of answers.

You can also add your code, as an `https` link to a repo or as a folder, and be asked about it, or go through it piece by piece while you explain it. It is only read, never run. The code it reads goes to Anthropic, so leave out what isn't yours to share, and a copy stays with the interview in `Hotseat/packs`. Files that look like they hold a secret are left out and listed on the page, but look for yourself too.

## LeetCode problems

Press **LeetCode problem** to be interviewed on one, either one you look up or one drawn for you by topic, difficulty, acceptance rate, rating and whether you've solved it. You connect it with the session from your own browser, and the app shows you where to find it. LeetCode runs and judges the code from your account. It has no official way for other apps to do this, and its terms may not allow it, so that's your call.

## Full onsite

Press **Full onsite** for two to five interviews back to back, each with a different interviewer. Pick a ready-made day, like coding, technical and behavioral, or put one together from any interviews in your list. LeetCode problems can't be a round. You see how long the day takes before it starts, and you choose the breaks: none, 5 or 10 minutes. The next round starts by itself when the break is over, and you can start sooner or take longer.

You hear nothing about how it goes until the end. Then there is one scorecard: the score of each round with its report, what kept coming up, how the later rounds went next to the earlier ones, and one thing to fix. If you stop or the app closes, you can go on with the next round until the end of the day.

## Plan for an interview

Give **Calendar** the date of an interview, and it plans what to practice until then. Say how many of each kind you want, or only give the date and it picks the numbers from the days left, the time you have and your scores, and says why. You can change what it picked.

What is due today is at the top of the first page, and a finished interview ticks itself off. A missed day is spread over the days that are left. Kinds that go badly come up more often. The day before the interview stays light. You can move anything to another day, by dragging or with the keyboard, skip it, or add your own.

The plan is a file on your computer. Hotseat never reads or changes any other calendar.

## What it costs

Hotseat is free. You pay Anthropic and ElevenLabs for what an interview uses. As a rough estimate, one hour costs $3 to $8:

| | Per hour | What it pays for |
| --- | --- | --- |
| Anthropic | $2 to $7 | Reading your code, deciding what to ask, talking, and writing the report |
| ElevenLabs | Under $1 | Hearing you and speaking |

This is worked out from the prices on December 30, 2026 and how often the app calls each service. It goes up with longer code, more talking, and the Rude interviewer, which looks at your code more often. After your first interview, look at the usage page of both accounts to see what it really cost you.

On the ElevenLabs side, a coding interview uses roughly 3,500 credits an hour, more when the interviewer talks more. The $6 Starter plan has 30,000 credits a month, so that's about 8 hours.

Current prices: [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [ElevenLabs](https://elevenlabs.io/pricing/api).

## Where things are stored

| What | Where |
| --- | --- |
| Interviews you took: transcript, code, report, recording | `Hotseat/sessions` in your home folder |
| Interviews you added | `Hotseat/packs` in your home folder |
| Your resume, if you keep it | `Hotseat/resume` in your home folder |
| Interviewers you added | `Hotseat/personas` in your home folder |
| Your practice plan | `Hotseat/plan.json` in your home folder |
| Themes you made or added | `Hotseat/themes` in your home folder |
| Settings and keys | `%APPDATA%\Hotseat` on Windows, `~/Library/Application Support/Hotseat` on macOS, `~/.config/Hotseat` on Linux |

Your operating system encrypts the keys. If it can't, Hotseat refuses to save them. The folders for sessions, interviews and interviewers can be changed in Settings.

## What leaves your computer

- To Anthropic: your resume, your code and the other files and text you add for an interview about your projects, your code, the interview's files, the interviewer's description, what was said, and the output of your builds and tests.
- To ElevenLabs: the sound from your microphone during an interview, a list of terms to listen for, and the words the interviewer speaks.
- To LeetCode, only if you connect it: your session, your searches there, and your code. Running the code only tries it. When you say you're done, or the interview ends, it is submitted from your account.

Each company also gets the key you made there. With LeetCode connected, Hotseat also downloads a public table of problem ratings from GitHub. Nothing goes anywhere else, and there is no Hotseat server.

## Add interviews

The repo has the warm-up and a few behavioral interviews, and no others on purpose. A real interview has to be a surprise, and anything in a public repo can be read first. Behavioral questions are common ones, so knowing them gives nothing away.

An interview is a folder of text files. [Writing a pack](docs/writing-packs.md) explains how to make one, for a person or for an AI model. Put the folder in `Hotseat/packs` in your home folder and it shows up in the list. If something in it is missing or wrong, the list says what.

An interview's code runs on your computer with your permissions as soon as you press **Start interview**, so only use ones you trust. On Windows it runs in WSL, but that is no wall: WSL can open your Windows files and start Windows programs.

## Add an interviewer

An interviewer is a markdown file that says who they are and how they talk. Write one in the app, or put a file in `Hotseat/personas` in your home folder. The settings at the top are optional, and so is every line in them. This is `grumpy-staff-engineer.md`:

```markdown
---
name: Grumpy staff engineer
blurb: Has seen it all, twice.
broken_done: nudge
pause_seconds: 6
---

You are a staff engineer two years from retirement. Slow, dry, tired of clever code.

- Ask what a thing costs before you ask how it works.
- When an answer is good, move on without saying so.
```

| Setting | If you leave it out | What it does |
| --- | --- | --- |
| `name` | The file's name | What the list and the report call them. |
| `blurb` | The first sentence | The line under the name. |
| `broken_done` | `tell` | When you say you're done and it's broken: `tell` says what's wrong, `nudge` hands you an input that breaks, `accept` moves on without telling you. |
| `cuts_in` | `false` | `true` lets them talk while you type. |
| `pause_seconds` | `10` | How long they let a silence run, from 2 to 120. |
| `gap_seconds` | `90` | The least time between two things they say without being asked, from 15 to 900. |
| `encourages` | `true` | `false` means no encouragement. |
| `send_backs` | `2` | How often they send you back to fix one part before moving on, from 0 to 5. |

The three that come with Hotseat are written the same way, in [personas](personas). A file of yours with the same name as one of them takes its place.

A description changes how the interviewer talks, and the app's own rules come first. Whatever it says, the interviewer is told not to give you the solution, hidden test results or a score, and the model that grades you never sees it. They can speak another language, but the prepared lines of an interview stay in English, and so do you.

## The report

![A report: the score, the areas as a chart, quotes with their times, and the one thing to fix](docs/images/report.png)

You get a score out of 10. Each area has a level, with the words or code behind it. The report also has the hidden test results, the bugs and whether you caught them, what you should have asked, and one thing to fix next time.

Both voices are recorded, so you can play any quote or the whole interview. The recording is `recording.ogg` in the session's folder, up to 20 MB for an hour, and it is never sent anywhere. Delete it from the report, or turn recording off in Settings.

## Progress

![Scores over time, and under them the weak points, with a mark for each session where one slipped or held](docs/images/progress.png)

After every report the app names what it showed, concepts and habits, and counts them across your interviews: what keeps slipping, what is holding up, and the moments behind each. **Practice this** makes a new interview aimed at one of them.

With two weak points on the list you can switch on **They've read your scorecards** before any interview. The interviewer then goes after two or three that this interview can test, without saying which. The report tells you what they were after and whether you held up, and it leaves the score alone.

## Themes

![The same interview in a light theme, Monokai, Abyss and Dracula](docs/images/themes.png)

There are 16 in Settings, and you can make, save and share your own. A theme is a small file in `Hotseat/themes`.

## License

[MIT](LICENSE)
