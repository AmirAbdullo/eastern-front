# Next steps

Only you can do these: they need your accounts, or your ears and hands. All of it is optional; the game runs on your computer with `npm run dev`.

## 1. Put the game online: done

It is at https://amirabdullo.github.io/eastern-front/. To publish a change, commit it and run `git push`. More in [docs/deploy.md](docs/deploy.md).

## 2. Listen to the music and the sounds

They were checked by measuring the signal, not by ear. If something is too loud, too quiet or just wrong, [docs/sound.md](docs/sound.md) says which line to change. `node scripts/run-sounds.mjs` writes every sound and every instrument as a WAV file, so you can listen to them one by one.

## 3. Try it on a real phone

Phone sizes were tested in Chrome on a computer, not on a device. Open the address above and check dragging, pinching, sound and "Add to Home Screen", on an iPhone most of all.

## 4. Decide about the name

The game is still called "Eastern Front", but it now covers the whole world. To rename it, search the project for "Eastern Front". Leave the name of the campaign "Eastern Front, 1941", and leave `eastern-front.` in the code, because saved games are stored under it.

## 5. Statistics, only if you want them

They are off. Turning them on takes a Google Analytics ID; the steps are at the end of [docs/deploy.md](docs/deploy.md).

## 6. Keep a copy elsewhere: done

The code and its history are on GitHub, in public: https://github.com/AmirAbdullo/eastern-front
