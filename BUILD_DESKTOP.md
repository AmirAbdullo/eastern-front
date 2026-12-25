# Eastern Front as a desktop app

The desktop app is the same game as on the website, in a window of its own, with its saves as files on your computer. It is built with [Electron](https://www.electronjs.org), from the folder [desktop/](desktop).

## What you need

- Windows 10 or 11, 64 bit
- [Node.js](https://nodejs.org) 22.12 or newer (this was built with 26.12)
- [Git](https://git-scm.com/downloads/win)
- About 1.5 GB of free space, and internet for the first build. It downloads Electron and the tools for the installer, about 170 MB.

You need no administrator rights, no Visual Studio and no account.

## Build it

In PowerShell, from nothing:

```powershell
git clone https://github.com/AmirAbdullo/eastern-front.git
cd eastern-front
npm ci
npm --prefix desktop ci
npm run desktop
```

The last command tests the game, builds it into `deploy/`, and packs that into the app. The first time takes about three minutes. A warning about `electron-winstaller` and install scripts is normal; that part is not used.

After a change to the game, `npm run desktop` is all you need. If only files in `desktop/` changed, this is faster:

```powershell
npm --prefix desktop run dist
```

## What comes out

Everything is in `desktop\dist\`:

| File | Size | What it is |
|---|---|---|
| `Eastern-Front-Setup-0.1.0.exe` | 99 MB | The installer. Asks for a folder, makes shortcuts on the desktop and in the Start menu, and can be removed under Installed apps in Windows. |
| `Eastern-Front-0.1.0-windows.zip` | 136 MB | The same without installing. Unpack it anywhere and start `Eastern Front.exe`. |
| `win-unpacked\Eastern Front.exe` | 311 MB for the folder | The app as it is before it is packed. Starts right here. |

Most of the size is Electron, which brings its own browser engine. The game itself is 1.3 MB of it.

The number in the names is the version. Change it in `package.json` and in `desktop/package.json`; a test makes sure that the two are the same. After that, run `npm install` and `npm --prefix desktop install`, which write it into the lock files.

## Start it without installing

```powershell
& "desktop\dist\win-unpacked\Eastern Front.exe"
```

While working on the app itself, this skips the packing:

```powershell
npm run build
npm --prefix desktop start
```

## Playing

- **F11** or **Alt+Enter** switches between full screen and a window. The app starts the way you left it: size, place, monitor and full screen.
- `--fullscreen` or `--windowed` at the end of the command, or of the target of a shortcut, overrides that for one start.
- **Quit the game** is on the start screen and in the menu. Quitting saves first, and so does closing the window.

## Where the saves are

In `%APPDATA%\Eastern Front\`. Paste that into the address bar of the Explorer.

| File | What it is |
|---|---|
| `saves\campaign.json` | Your campaign, the same kind of file as from "Save to a file" |
| `saves\campaign.backup.json` | The one before, a few seconds older. The game takes it by itself if the other is lost or damaged. |
| `preferences.json` | Sound and other choices |
| `window.json` | Where the window was |
| `engine\` | What the browser engine keeps. Safe to delete while the game is closed. |

Removing the app leaves this folder alone, so a new version goes on from your campaign. To go on with a campaign from the website, use "Save to a file" there and "Load a file" in the app.

## "Windows protected your PC"

The app is not signed, so Windows does not know who made it. On a computer that downloaded the file, SmartScreen shows a blue window: click **More info**, then **Run anyway**. Files that you built yourself usually start without it. The very first start after a build can take some seconds, because Windows scans the new file.

To get rid of the warning you would need one of these. Each needs an account and proof of who you are, so it is your decision:

- **Azure Artifact Signing** (it used to be called Trusted Signing), about $10 a month. It needs a paid Azure subscription, and takes individuals only from the United States and Canada. [Microsoft's guide](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) has the current rules; look at the price there before you sign up.
- **A code signing certificate** from a certificate authority, paid by the year, usually more than $100, on a hardware key or in the cloud.

Even signed, a new app may warn until enough people have run it. electron-builder can use either: set `win.azureSignOptions` or `win.signtoolOptions` in `desktop/electron-builder.yml`. Never put a certificate or a password into the repository.

On Steam this matters less: the Steam client installs the files itself, so players normally do not see the warning.

## If something goes wrong

| What you see | What to do |
|---|---|
| `There is no built game in ...` | Run `npm run build` in the project folder first. |
| Packing stops with `EBUSY`, `EPERM` or "being used by another process" | The game still runs from `desktop\dist`. Quit it and try again. |
| A download fails | Try again; what has arrived is kept. To start over, delete `%LOCALAPPDATA%\electron-builder\Cache` and `%LOCALAPPDATA%\electron\Cache`. |
| PowerShell refuses to run `npm` ("running scripts is disabled") | Write `npm.cmd` instead of `npm`. |
| The map is black or the picture flickers | Update the graphics driver. To check whether that is the cause, start with `--disable-gpu`. |
| Nothing happens on a second start | The app runs only once, and the running window comes to the front. Look in the taskbar. |
| You want to test without touching your own saves | Start with `--user-data-dir="C:\some\empty\folder"`. |

## Mac and Linux

The settings for both are in `desktop/electron-builder.yml`, but **neither has been tried**. Each has to be built on its own system, with the same commands as above:

- **Mac:** makes a `.dmg` for Apple and Intel chips. Without an Apple Developer account (paid by the year) it is not signed, and macOS blocks it until the player allows it under System Settings, Privacy & Security.
- **Linux:** makes an `.AppImage`. Make it executable (`chmod +x`) and start it.

The saves are in `~/Library/Application Support/Eastern Front` on a Mac and in `~/.config/Eastern Front` on Linux.

## Why Electron and not Tauri

Tauri makes much smaller apps, about 10 MB, because it uses the browser engine that is already in Windows. Building with it needs Rust and Microsoft's C++ Build Tools: several GB of system software, with license terms that only the owner of the computer can accept. This computer has neither.

Moving later would mean:

1. Install the Visual Studio Build Tools with "Desktop development with C++", and Rust from https://rustup.rs.
2. Add a `src-tauri` folder that opens `deploy/`, with the same security policy.
3. Write the functions of `desktop/preload.cjs` again in Rust. The game itself only knows `window.desktop`, described in `src/desktop.ts`, and would stay as it is.

The other thing to weigh: with Electron every player has the same engine, so what was tested is what they get. With Tauri it depends on their system.

## How it is made

- `desktop/main.js` opens the window and serves the built game at `app://game/`, with the security policy of the website from `firebase.json`.
- `desktop/preload.cjs` is the only connection between the game and the computer: saves, preferences, full screen and quitting.
- `desktop/lib/` has the parts that are tested by `npm test`: which files may be served, which links may open, names of saves, safe writing, and the place of the window.
- `desktop/electron-builder.yml` says what goes into the package.
- `npm run icons` draws the icons again from `public/logo.svg` and `desktop/icon/`.

The app follows [Electron's security checklist](https://www.electronjs.org/docs/latest/tutorial/security): the game runs in a sandbox without Node.js, cannot leave its own address, gets no permissions, and has no way to the internet. Links open in your browser, and only the ones the game has. There is no automatic update.

Keep Electron up to date, because it contains a whole browser: `npm view electron version` shows the newest one. Write it into `desktop/package.json`, run `npm --prefix desktop install`, and build again.
