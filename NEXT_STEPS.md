# Next steps

Only you can do these: they need your accounts, or your ears and hands. All of it is optional; the game runs on your computer with `npm run dev`.

## 1. Put the game online

Nothing has been uploaded. The build, security headers and cache rules for Firebase Hosting are ready.

1. Make a project at https://console.firebase.google.com. Its ID becomes the address, `<project-id>.web.app`. The free plan (Spark) is enough; you need no payment card.
2. If you don't have the Firebase tools yet:

   ```powershell
   npm install -g firebase-tools
   ```

3. In the project folder, sign in and connect it. Replace `<project-id>` with yours.

   ```powershell
   firebase login
   ```

   ```powershell
   firebase use <project-id> --alias default
   ```

   ```powershell
   firebase target:apply hosting main <project-id>
   ```

4. In `data/settings.json`, set `siteUrl` to `https://<project-id>.web.app/`, with the `/` at the end.
5. Publish. This checks, tests and builds first, and stops if anything fails.

   ```powershell
   npm run deploy
   ```

6. Open the address, play a turn, reload, then try it once in airplane mode.

More detail, such as adding a site to a Firebase project you already have, is in [docs/deploy.md](docs/deploy.md).

## 2. Listen to the sounds

They were checked by measuring the signal, not by ear. Each one is a few lines in `data/sounds.ts`: lower `volume`, or change `from` and `to` for the pitch. The overall volume is `VOLUME` in `src/sound.ts`.

## 3. Try it on a real phone

Phone sizes were tested in Chrome on a computer, not on a device. After publishing, check dragging, pinching, sound and "Add to Home Screen", on an iPhone most of all.

## 4. Decide about the name

The game is still called "Eastern Front", but two of its three campaigns now include the west. To rename it, search the project for "Eastern Front". Leave the first campaign's name, and leave `eastern-front.` in the code, because saved games are stored under it.

## 5. Statistics, only if you want them

They are off. Turning them on takes a Google Analytics ID; the steps are at the end of [docs/deploy.md](docs/deploy.md).

## 6. Keep a copy elsewhere

The project's history exists only on this computer. A private GitHub repository would back it up.
