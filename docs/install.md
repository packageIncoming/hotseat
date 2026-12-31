# Install guide

This starts from a computer with nothing installed. Do the steps in order. After each one it says what you should see. If you see something else, look under [Troubleshooting](#troubleshooting) before going on.

1. [Install the tools](#1-install-the-tools): [Windows](#windows), [macOS](#macos), [Linux](#linux)
2. [Get Hotseat](#2-get-hotseat)
3. [Check the compiler](#3-check-the-compiler)
4. [Get the two keys](#4-get-the-two-keys)
5. [Start it](#5-start-it)

Later: [update](#update), [remove](#remove).

There is no installer to download yet. When there is one, it will be on the [releases page](https://github.com/packageIncoming/hotseat/releases), and [With an installer](#with-an-installer) replaces steps 1 to 3. Until then that page is empty, so follow the steps below.

You need about 1.5 GB of free space, and a few GB more on Windows for WSL.

## 1. Install the tools

You need three: Node.js runs the app, Git downloads it, and a C++ compiler builds the code you write. The coding interviews that come with Hotseat are in C++. You can also make some in Python, Java, Go, Rust or JavaScript. Hotseat offers each one that it finds installed, on Windows inside WSL.

### Windows

You need Windows 11, or Windows 10 version 2004 or newer.

**Node.js.** Open the Start menu, type `PowerShell` and open it. Run:

```powershell
winget install OpenJS.NodeJS.LTS
```

Or download the Windows installer marked LTS from [nodejs.org](https://nodejs.org/en/download) and click through it.

**Git.**

```powershell
winget install --id Git.Git -e --source winget
```

Or use the installer from [git-scm.com](https://git-scm.com/install/windows).

Close PowerShell and open it again, so that it finds the new programs. Then check both:

```powershell
node --version
git --version
```

You should see two versions. The first is Node. It must start with `v24.` or `v26.`, or be `v22.18.0` or a later `v22`.

**WSL.** This is Linux inside Windows. Hotseat builds and runs your code there. Right-click PowerShell in the Start menu, choose **Run as administrator**, and run:

```powershell
wsl --install
```

It installs WSL with Ubuntu. Restart the computer when it's done. After the restart an Ubuntu window opens and asks for a username and a password. Make up both. They are only for Ubuntu, and nothing shows while you type the password. If no window opens, open **Ubuntu** from the Start menu.

If `wsl --install` only prints a help text, part of WSL is already there. Run `wsl --install -d Ubuntu` instead. Microsoft's own page is [Install WSL](https://learn.microsoft.com/en-us/windows/wsl/install).

Check it in a normal PowerShell window:

```powershell
wsl --list --verbose
```

You should see a line with `Ubuntu` and a star in front of it. The star marks the default, and that's the one Hotseat uses. If the star is on another line, such as `docker-desktop`, run `wsl --set-default Ubuntu`.

**g++.** This is the C++ compiler, and it goes inside Ubuntu. In the Ubuntu window, run:

```sh
sudo apt update && sudo apt install -y g++
```

It asks for the password you just made up. Check it from PowerShell:

```powershell
wsl g++ --version
```

You should see a line that starts with `g++ (Ubuntu`.

From here on, use PowerShell and not the Ubuntu window. Hotseat is a Windows program, and only your code runs in Ubuntu.

### macOS

You need macOS 13 (Ventura) or newer.

**Compiler and Git.** Open Terminal and run:

```sh
xcode-select --install
```

A window opens. Press **Install** and wait for it to finish. If it says the tools are already installed, that's fine. Check:

```sh
g++ --version
git --version
```

You should see `Apple clang` and a version of Git. On a Mac, `g++` is Apple's own compiler, clang, under another name.

**Node.js.** Download the macOS installer marked LTS from [nodejs.org](https://nodejs.org/en/download) and click through it. Open a new Terminal window and check:

```sh
node --version
```

You should see a version that starts with `v24.` or `v26.`, or `v22.18.0` or a later `v22`.

### Linux

You need a desktop with a password store: GNOME Keyring, which most desktops have, or KWallet on KDE. Hotseat keeps your keys encrypted with it.

Install the compiler, Git, the password store and the libraries the window needs. On a normal desktop most of these are there already.

Ubuntu 24.04 or newer, Debian 13 or newer, and systems based on them:

```sh
sudo apt update
sudo apt install -y g++ git gnome-keyring libgtk-3-0t64 libnss3 libasound2t64 libgbm1
```

On older versions, write `libgtk-3-0` and `libasound2`, without the `t64`.

Fedora:

```sh
sudo dnf install gcc-c++ libasan libubsan git gnome-keyring gtk3 nss alsa-lib mesa-libgbm
```

Arch:

```sh
sudo pacman -S --needed gcc git gnome-keyring gtk3 nss alsa-lib mesa
```

On KDE, leave out `gnome-keyring`.

**Node.js.** The version in your system's own packages is often too old. Go to [nodejs.org](https://nodejs.org/en/download), choose Linux, and run the commands it shows. Open a new terminal and check:

```sh
g++ --version
git --version
node --version
```

You should see three versions. Node's must start with `v24.` or `v26.`, or be `v22.18.0` or a later `v22`.

## 2. Get Hotseat

On Windows do this in PowerShell, in a normal window and not as administrator.

```sh
git clone https://github.com/packageIncoming/hotseat.git
cd hotseat
npm ci
```

This makes a folder called `hotseat` where you are and downloads what the app needs into it. You should see `added` and a number of packages near the end. Lines about funding, or about vulnerabilities in packages, are normal. Don't run `npm audit fix --force`, since it can change versions the app depends on.

`npm ci` installs exactly the versions Hotseat was tested with. If it gets cut off, run it again.

On Ubuntu 24.04 or newer, run these two as well. Without them the window doesn't open, because Ubuntu blocks the way Electron protects itself:

```sh
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

## 3. Check the compiler

```sh
npm run check-pack -- packs/warm-up
```

This builds and runs the C++ code of the warm-up interview, in WSL on Windows. The first time can take a minute. You should see:

```
jar: 4 cases ran
refunds: 6 cases ran
ok: coding, 2 stages, 7 cases, 4 answers, 4 probes, 4 rubric areas, 2 files
```

If it says something else, it also says what is missing.

## 4. Get the two keys

An API key is a long password that lets a program use your account. Hotseat needs one from each company. Treat them like passwords: don't put them in a file, a chat or a screenshot. Each site shows a key only once, so keep the page open until you have pasted it into Hotseat.

### Anthropic

This pays for the thinking.

1. Sign in at [platform.claude.com](https://platform.claude.com/), or make an account.
2. Open [Billing](https://platform.claude.com/spending/billing) and buy credit. $5 is the least you can buy, and enough to try it.
3. Open [API keys](https://platform.claude.com/keys/api-keys), press **Create key** and give it a name such as `Hotseat`. If it asks where your code runs, choose **Somewhere else**.
4. Copy the key. It starts with `sk-ant-`.

A paid Claude plan is not the same as API credit. Free and Pro come with none. Max, Ultra and Team come with some every month, but you have to claim it first, as described in [Anthropic's help page](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans).

### ElevenLabs

This pays for hearing and speaking.

1. Make an account at [elevenlabs.io](https://elevenlabs.io/).
2. Choose the **Starter** plan, $6 a month, on the [pricing page](https://elevenlabs.io/pricing). The free plan doesn't work, because it can't use the interviewer's voice through an API key. A bigger plan only adds credits.
3. Open [API keys](https://elevenlabs.io/app/developers/api-keys) and create a key.
4. New keys start with everything turned off. Turn on these three:

   | Permission | Set it to |
   | --- | --- |
   | Text to Speech | Access |
   | Speech to Text | Access |
   | Voices | Read |

5. Copy the key.

You can also give the key a credit limit there, so it can't spend more than you want.

## 5. Start it

```sh
npm start
```

It builds the app for a few seconds, and then the Hotseat window opens. Leave the terminal open while you use it.

1. **Add your keys.** Paste both and press **Save keys**. Each one is tried before it is saved, and if something is wrong with it, the page says what. You only do this once. On Linux, the system may ask for your login password to open its password store. A Mac may ask about `Hotseat Safe Storage`. Choose **Always Allow**.
2. **Check your sound.** Put your headphones on. If the system asks whether the microphone may be used, allow it. A Mac names the program you started Hotseat from, such as Terminal, and not Hotseat.
   - Say something. Your chair should fill up with yellow. If not, pick another microphone.
   - Press **Play a test**. You should hear three soft notes. If not, turn the volume up or pick another speaker. If that doesn't help, see [I can't hear the interviewer](#i-cant-hear-the-interviewer).
   - Press **Continue**. You can do this check again at any time in Settings, under Sound.
   - Before your first interview, open Settings, **Test everything**, and press the big button at the bottom right. It tries all that an interview needs with your real keys, in about a minute and for about 15 cents, and says what to do about anything that doesn't work.
3. **Pick an interview and an interviewer.** The 15 minute coding one is a warm-up. **Direct** is a good first interviewer.
4. Press **Start interview**. The first start of each interview can take a minute, because its own solutions are built and tested first.

You should hear the interviewer say hello within a few seconds of the interview screen opening. The small chair next to **Mic on** fills up when you speak.

To stop early, press **End interview**, then **End and grade**. The report takes a minute or two. You can find it later under **Past sessions**.

To start Hotseat another day, open a terminal, go to the folder with `cd hotseat`, and run `npm start`.

## Update

Close Hotseat. In the `hotseat` folder, run:

```sh
git pull
npm ci
```

On Ubuntu 24.04 or newer, run the two `chrome-sandbox` commands from [step 2](#2-get-hotseat) again now. `npm ci` downloads that file fresh each time.

Then start it:

```sh
npm start
```

On a Mac, an update can bring a new version of Electron, and the Mac may then ask whether Electron may use `Hotseat Safe Storage`. Choose **Always Allow**. Otherwise Hotseat can't read your keys.

Your keys, settings, reports and everything else you made are kept outside this folder, so they stay.

## Remove

Everything Hotseat keeps is in these places. Delete the ones you want gone. Look in `Hotseat` in your home folder first, since your reports are there.

| What | Windows | macOS | Linux |
| --- | --- | --- | --- |
| The app | the `hotseat` folder you cloned | the same | the same |
| Everything of yours: reports, transcripts, recordings, interviews and interviewers you made, themes, your practice plan, and your resume if you kept it | `%USERPROFILE%\Hotseat` | `~/Hotseat` | `~/Hotseat` |
| Settings and encrypted keys, also for LeetCode | `%APPDATA%\Hotseat` | `~/Library/Application Support/Hotseat` | `~/.config/Hotseat` |
| Leftover builds of your code | in WSL, `~/.cache/hotseat` | `~/.cache/hotseat` | `~/.cache/hotseat` |
| Electron's download, shared with other apps built on it | `%LOCALAPPDATA%\electron\Cache` | `~/Library/Caches/electron` | `~/.cache/electron` |

On Windows, paste a path that starts with `%` into the address bar of File Explorer to get there. For the one in WSL, run this in PowerShell:

```powershell
wsl bash -c 'rm -rf ~/.cache/hotseat'
```

If you changed the folders in Settings, look there instead of `Hotseat` in your home folder. On macOS and Linux, the password store also keeps an entry called `Hotseat Safe Storage`. You can delete it in Keychain Access, or in Passwords and Keys on GNOME.

Then delete the two keys on the pages where you made them. That stops them from working anywhere, so do it even if you delete nothing else.

## With an installer

None is published yet. This is for when the [releases page](https://github.com/packageIncoming/hotseat/releases) has one.

An installed Hotseat needs no Node.js, no Git and no terminal. You still need [the two keys](#4-get-the-two-keys). Interviews where you write code also need a compiler. When it's missing, Hotseat says so as you start one, and shows the command to run with a button to copy it. Interviews that are only talk work without it.

The installers aren't signed, because a certificate costs money. So your computer can't tell who made them, and it warns you. The warning is right to be careful. Go on only if you downloaded the file from the page above. If you'd rather not, use the steps at the top of this guide.

### Installer on Windows

1. Download the file that ends in `windows.exe`. If the browser holds it back as not commonly downloaded, choose to keep it.
2. Open it. A blue window says **Windows protected your PC**. Click **More info**, then **Run anyway**.
3. It installs for your account only and doesn't need an administrator. Then Hotseat opens. Later you'll find it in the Start menu.

If the message is from **Smart App Control**, there is no **Run anyway**. The only way past it is to turn Smart App Control off for the whole computer, which isn't worth it for one app. Use the steps at the top of this guide instead.

### Installer on macOS

1. Download the file that ends in `mac-apple-silicon.dmg`. For a Mac with an Intel chip it's `mac-intel.dmg`. The Apple menu, **About This Mac**, says which chip you have.
2. Open it and drag Hotseat into **Applications**.
3. Open Hotseat. The Mac says that it could not verify the app. Press **Done**, not **Move to Trash**.
4. Open **System Settings**, **Privacy & Security**, and scroll down to **Security**. Press **Open Anyway** next to Hotseat and enter your password. The button is there for about an hour after step 3.
5. Allow the microphone when it asks.

The Mac asks all of this again after each new version.

### Installer on Linux

Ubuntu, Debian and systems based on them: download the file that ends in `linux.deb`, open a terminal in that folder and run:

```sh
sudo apt install ./Hotseat-*-linux.deb
```

Then open Hotseat from your applications, or run `hotseat`.

Other systems: download the file that ends in `linux.AppImage` and make it something that can be run:

```sh
chmod +x Hotseat-*-linux.AppImage
./Hotseat-*-linux.AppImage
```

On a system that blocks the way Electron protects itself, the AppImage runs without that protection. On Ubuntu 24.04 and newer, use the `.deb`, which sets it up.

### Update or remove it

Hotseat doesn't update itself. Download the new version and install it over the old one. Your keys, settings, interviews and reports stay, and they are the same ones that a copy started with `npm start` uses.

To remove it, uninstall it like any other program. On a Mac, drag it from Applications to the Trash. On Ubuntu and Debian, run `sudo apt remove hotseat`. The rest is listed under [Remove](#remove).

## Troubleshooting

Start with Settings, **Test everything**. It tries each thing by itself and names the one that doesn't work. **Copy the result** gives you the list as text, without your keys, to send to somebody who can help.

### I can't hear the interviewer

First open Settings in Hotseat. Under Sound, press **Play a test**. If you hear nothing, choose your headphones or speakers by name in the list above the button and try again. Hotseat remembers the choice.

Still nothing on Windows? Windows can send one app's sound to its own device, such as a monitor you never listen to, while everything else sounds normal. Press **Play a test** once more, then open this page from PowerShell:

```powershell
start ms-settings:apps-volume
```

Find Hotseat in the list of apps. It may be called Electron. Turn its volume up, and set its output device to **Default** or to the one you're wearing.

On Linux, look for Hotseat on the Playback tab of `pavucontrol`, which does the same job.

If you hear the test but not the interviewer, press **Transcript** during an interview. If no words from the interviewer appear there either, it isn't talking. Look for a message at the top of the window.

### My headphones sound bad, or go silent, once the interview starts

Bluetooth headsets switch to call mode while their own microphone is on, and everything sounds like a phone call. Some go silent. In Settings, under Sound, pick another microphone, such as the one in your laptop, and keep the headset as the speaker. A headset with a cable doesn't have this problem.

### The interviewer can't hear me

In Settings, under Sound, your chair should fill up when you speak. If it doesn't, pick another microphone from the list, and check that yours isn't muted by a switch or a key.

If it says your computer is blocking the microphone:

- **Windows.** Open Windows Settings, Privacy & security, Microphone, and turn on access for desktop apps.
- **macOS.** Open System Settings, Privacy & Security, Microphone, and allow the program you start Hotseat from, such as Terminal. Hotseat itself isn't in the list. Then close Hotseat and start it again, because the change doesn't reach it while it's open.

### PowerShell says that running scripts is disabled

The message says `npm.ps1 cannot be loaded because running scripts is disabled on this system`. Type `npm.cmd` wherever this guide says `npm`:

```powershell
npm.cmd ci
npm.cmd start
```

### It says Hotseat is not fully installed

The install was cut off, or it couldn't download Electron from github.com. Check your connection and run `npm ci` in the `hotseat` folder again. A school or work network may block the download.

### It says WSL isn't set up

Run `wsl --install` in PowerShell as administrator and restart the computer. If you did that already, open **Ubuntu** from the Start menu once, so it can finish setting itself up. If WSL complains about virtualization, turn it on in the computer's BIOS. Microsoft's [WSL troubleshooting page](https://learn.microsoft.com/en-us/windows/wsl/troubleshooting) has the details.

### It says my default WSL distribution has no bash

Docker Desktop makes its own small Linux and can set it as the default. Run `wsl --list`. If there's an Ubuntu, run:

```powershell
wsl --set-default Ubuntu
```

If there isn't, run `wsl --install -d Ubuntu`. Docker keeps working.

### It says g++ isn't installed

- Windows: open Ubuntu from the Start menu and run `sudo apt update && sudo apt install -y g++`. Installing a compiler on Windows itself doesn't help.
- macOS: run `xcode-select --install`.
- Linux: see [the packages for your system](#linux). If it says g++ can't build a program with sanitizers on, the packages `libasan` and `libubsan` are missing on Fedora.

### A key is refused

- **Anthropic didn't accept this key.** Part of it is missing, or it was deleted. Make a new one. To change a saved key, open Settings, Keys and press **Replace**.
- **ElevenLabs didn't accept this key.** The same.
- **This key isn't allowed to use** something. Edit the key on [the ElevenLabs page](https://elevenlabs.io/app/developers/api-keys) and turn on what it names.
- **This ElevenLabs account can't use the interviewer's voice.** The free plan can't. Move to the Starter plan.
- **ElevenLabs wants its Speech to Text terms accepted first.** Sign in at elevenlabs.io, open Speech to Text and accept them.

### It can't reach Anthropic or ElevenLabs, but the browser works

- **Something on this network answers in its place.** On hotel or airport wifi, open any page in the browser and sign in there first. If that isn't it, try another network, such as your phone's.
- **The date or time may be wrong.** Set both to automatic in your system's settings.
- **The proxy doesn't let Hotseat through.** Hotseat uses the proxy and the certificates that your system is set to, like a browser does. A proxy that asks for a password or that is set as SOCKS doesn't work. Try another network.

When the connection drops in the middle of an interview, stay where you are. What you say in the next 15 minutes is kept, and heard once it's back. If you end the interview before that, it is heard before the report is written.

### It says an account is out of credit

Buy more on the [Anthropic billing page](https://platform.claude.com/spending/billing), or on the subscription page at elevenlabs.io. An ElevenLabs key can also have its own credit limit, which runs out even when the account has credits left. An interview is saved as it goes. If the report couldn't be made, add credit and press **Grade it** under **Past sessions**. If it happens while an interview is being made, add credit and make the same one again: it goes on from where it was.

### It says my account cannot use the chosen voice

The default voice comes from the ElevenLabs voice library, and free accounts can't use that through an API key. Move to the Starter plan. To use another voice, add it to My Voices at elevenlabs.io, then pick it in Settings under Voice.

### Replies take too long

It should start talking about two seconds after you stop. The Speaker model in Settings decides most of that. `claude-sonnet-5-6` is the default. `claude-haiku-5-5` is faster and cheaper, but worse at telling whether you're talking to them or to yourself. Opus models are slower. A slow or busy connection adds to every reply too.

The Background and Grader models don't make you wait, so leave those alone.

### It cuts me off, or answers when I'm thinking out loud

- Are you using speakers? It may be hearing itself. Use headphones.
- Did you pick Rude? That one cuts in on purpose. Direct and Nudge wait until you pause.
- Did you change the Speaker model to a faster one? It's worse at telling who you're talking to. Go back to `claude-sonnet-5-6`.
- Questions sound like questions, even the ones you ask yourself. If it answers one, keep talking and it stops.

### Mac: the key was not saved, or has to be entered again

The Mac didn't let Hotseat use the Keychain, which is where the password for your keys is kept. Close Hotseat, start it again, and choose **Always Allow** when it asks about `Hotseat Safe Storage`.

### Linux: the key was not saved, because there is no password store

Install GNOME Keyring or KWallet, log out and in again, and start Hotseat. You may be asked to choose a password for it.

On a bare window manager such as i3, Sway or Hyprland, the keyring may not start by itself. It has to be running before you start Hotseat.

### Linux: the window doesn't open

- **A line about `chrome-sandbox` and mode 4755.** Ubuntu 24.04 and some others block the way Electron protects itself. Run these two commands in the `hotseat` folder. You need them again after every `npm ci`, which replaces the file.

  ```sh
  sudo chown root:root node_modules/electron/dist/chrome-sandbox
  sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
  ```

- **A line that ends in `cannot open shared object file`.** A library is missing. Install [the packages for your system](#linux).

### Starting an interview takes a long time

The first time you start an interview, Hotseat builds and tests its own solutions, to be sure that its tests are right. That can take a minute, or longer when WSL has to wake up too. After that it's skipped until the interview's files change.

### An interview is listed as "can't be used"

Something in its folder is missing or wrong. Open the line to see what. [Writing a pack](writing-packs.md) explains every file. Hotseat reads the folder again when you come back to its window.
