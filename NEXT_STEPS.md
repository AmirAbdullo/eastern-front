# Next steps

Only you can do these: they need your accounts, or your ears and hands. All of it is optional; the game runs on your computer with `npm run dev`.

## 1. Put the game online: done

It is at https://amirabdullo.github.io/eastern-front/. To publish a change, commit it and run `git push`. More in [docs/deploy.md](docs/deploy.md).

## 2. Listen to the music and the sounds

They were checked by measuring the signal, not by ear. If something is too loud, too quiet or just wrong, [docs/sound.md](docs/sound.md) says which line to change. `node scripts/run-sounds.mjs` writes every sound and every instrument as a WAV file, so you can listen to them one by one.

## 3. Try it on a real phone

Phone sizes were tested in Chrome on a computer, not on a device. Open the address above and check dragging, pinching, sound and "Add to Home Screen", on an iPhone most of all.

## 4. Let somebody play the tutorial

It is made to take less than 15 minutes, and was played from start to end by a script. Give it to a friend who does not know such games, say nothing, and watch where they stop.

## 5. The desktop app: sign it, or start it the other way

Windows has Smart App Control on your computer, and it blocks programs that nobody has signed, also ones you build yourself. This works today, with the same game and the same saves:

```powershell
npm --prefix desktop start
```

For an installer that works for everybody, the app has to be signed. That needs an account and proof of who you are. [BUILD_DESKTOP.md](BUILD_DESKTOP.md#when-windows-blocks-the-app) compares the ways.

## 6. Steam

[STEAM_PREP.md](STEAM_PREP.md) lists every step, with yours marked **YOU**.

## 7. Decide about the name

The game is still called "Eastern Front", but it now covers the whole world. To rename it, search the project for "Eastern Front". There is also a game called "Field Orders: Eastern Front" coming to Steam, so a name of your own would help; [STEAM_PREP.md](STEAM_PREP.md#3-the-name) has ideas. Leave the name of the campaign "Eastern Front, 1941", and leave `eastern-front.` in the code, because saved games are stored under it.

## 8. Statistics, only if you want them

They are off. Turning them on takes a Google Analytics ID; the steps are at the end of [docs/deploy.md](docs/deploy.md).

## 9. Keep a copy elsewhere: done

The code and its history are on GitHub, in public: https://github.com/AmirAbdullo/eastern-front
