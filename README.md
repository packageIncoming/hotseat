# Hotseat

A desktop app that runs a spoken mock coding interview. The interviewer hears you, watches your code as you write it, talks back, can type into the file with you, and gives you a scored report at the end.

## What you need

- Node 22.18 or newer
- On Windows: WSL with g++. Run `wsl --install` in PowerShell as administrator, restart, then run `sudo apt update && sudo apt install -y g++` in the WSL terminal.
- On Linux: g++, plus GNOME Keyring or KWallet to keep your keys in
- A microphone. Headphones help, so the interviewer doesn't hear itself.
- Two API keys of your own: one from Anthropic, one from ElevenLabs. Both charge for use.

## Start it

```sh
git clone https://github.com/packageIncoming/hotseat.git
cd hotseat
npm install
npm start
```

On Windows, run these in PowerShell, not inside WSL. The window is a Windows app, and only your code is built and run in WSL. If PowerShell says that running scripts is disabled, type `npm.cmd` instead of `npm`. Code runs in your default WSL distribution. Docker Desktop can make its own the default, and that one has no g++, so check that `wsl --list` shows Ubuntu as the default.

The first start asks for the two keys. After that, pick an interview and an interviewer, and press Start. Everything is spoken. The only thing you type is code.

## Add interviews

An interview is a folder called a pack. The repo comes with one short warm-up. Put others in `Hotseat/packs` in your home folder, one folder each, and they show up in the list. A pack with anything missing or wrong is listed with the reason and can't be started.

To write one, read [docs/writing-packs.md](docs/writing-packs.md). To check one:

```sh
npm run check-pack -- path/to/pack
```

A pack's code runs on your computer with your permissions, so only use packs you trust.

## Where things are kept

| What | Where |
| --- | --- |
| Sessions: transcript, code history, report | `Hotseat/sessions` in your home folder |
| Packs | `Hotseat/packs` in your home folder |
| Settings and keys | `%APPDATA%\Hotseat` on Windows, `~/.config/Hotseat` on Linux |

The keys are encrypted by the operating system. If it can't do that, Hotseat refuses to save them. The two folders can be changed in Settings.

## What leaves your computer

- To Anthropic: your key, your code, the pack, the transcript, and the output of your builds and tests
- To ElevenLabs: your key, your microphone audio during an interview, the pack's key terms, and the words the interviewer speaks

Nothing goes anywhere else. There is no Hotseat server.

## License

MIT
