# Sound and music

Everything is synthesized by our own code while the game runs. There are no recordings, no samples and no files from elsewhere.

## Where things are

| File | What it does |
|---|---|
| `data/sounds.ts` | Every sound effect as a recipe |
| `data/music.ts` | The score: sections, melodies, who plays, which music for which screen, fanfares |
| `src/sound.ts` | What the game calls: `play`, `setScene`, `volumes`, `setVolume`, `isMuted`, `setMuted` |
| `src/audio/dsp.ts` | Noise, filters, loudness |
| `src/audio/effects.ts` | Turns recipes into samples |
| `src/audio/instruments.ts` | The orchestra, tone by tone |
| `src/audio/theory.ts` | Chords, and how voices move between them |
| `src/audio/composer.ts` | Writes the music, one section at a time |
| `src/audio/player.ts` | Sends the notes to the browser in time, and opens and closes the groups with the tension |
| `src/audio/mixer.ts` | Volumes, reverb and limiter |
| `src/audio/bank.ts`, `worker.ts`, `jobs.ts` | Make and keep the samples in the background |
| `src/audio/tension.ts` | How tense a battle is, from the state of the battle |

Samples are made once, in a worker, and then only played back at other pitches. What the screen needs next comes first: the title has its music about 3 seconds after the first click.

## For the rest of the game

```ts
play('tankGun', { pan: -0.4, strength: 0.8, delay: 0.13 }); // pan -1 to 1, delay in seconds
setScene('battle', 0.6);   // title, campaign, war, battle or silent; the tension only matters in a battle
setVolume('music', 0.5);   // master, music or effects, 0 to 1; kept in the browser
setMuted(true);
```

- Every button and link clicks by itself, and gives a faint tick under the mouse. If its `data-action` begins with `open-` or `close-`, it sounds like a drawer. With `aria-disabled` it knocks.
- Asking too often does no harm: each sound has a shortest pause and a largest number at once in its recipe.
- `setScene` can be called as often as you like. The music changes on the next beat, and only when something is different.

| For | Sounds |
|---|---|
| Interface | `hover` `click` `open` `close` `stamp` (something decided) `type` (one key of a typewriter) `error` |
| The desk | `pick` (a card or a counter) `slip` (a new choice in the in-tray) `lens` (another map mode) `alarm` (an amber lamp comes on) `alarmGrave` (a red one) |
| Campaign | `order` `march` `factoryDone` `focusDone` `warDeclared` `regionTaken` `regionLost` `battleStarts` |
| Battle | `rifle` `machineGun` `tankGun` `howitzer` `flak` `whistle` (one second, so start it one second before the shell lands) `impactGround` `impactArmor` `explosion` `explosionFar` `plane` (passes after 0.8 seconds) `engine` `wheels` `boots` `destroyed` `turn` `medal` |
| Music for a moment | `victory` `defeat` `battleWon` `battleLost` |

## The music

The home key is D minor. The **main theme** begins with a held first step, two short steps up and a leap to the fifth: D, E, F, A. That is the signature of the game. It is also in the victory fanfare (in major), in the defeat (slower, over a bell) and in the brass of the battles.

- **Sections** of eight bars, each with chords and a melody: the theme and six others for the map, and four for battles.
- **Arrangements** say who plays: a cello alone, piano and cello in turn, horns, only chords with a few drops of piano, marching drums and so on. Fourteen of them, from `energy` 0 to 3.
- **Programs** say what belongs to a screen: tempo, sections, arrangements, and how loud each group is.

The composer follows these rules:

1. No section comes twice in a row, and what was heard last comes back as late as possible.
2. A section that ends on the open chord (A) is only followed by one that begins at home (D minor) or on B flat.
3. The theme returns after 3 to 6 other sections, always with its melody.
4. After two loud arrangements comes a quiet one.
5. After 4 to 6 sections there is a quiet place of four bars that leads to another key: G, A, C or E minor.
6. The four voices of the strings move as little as they can, hold what they have in common, and never run in parallel fifths or octaves.
7. Nobody plays like a machine: notes are up to 16 milliseconds early or late, a little louder or softer, the tempo breathes, and a section slows down at its end.

In a **battle** all groups play all the time at 93 beats a minute, and the tension opens them one after the other: held chords and a quiet pulse of low strings first, then ticking, drums, a snare from 0.3, brass from 0.45 with the theme in it, and high tremolo from 0.5. A change starts on the next beat and takes about a second and a half.

### How to change it

- **Another melody or other chords:** edit the section in `data/music.ts`. Write in D minor, eight bars, four beats each: `D4:3 E4:.5 F4:.5` is a note for three beats and two for half a beat. `r:1` is a rest. The tests tell you when a bar is not full or a note does not fit its chord.
- **A new section:** add it to `sections` and put its name into `sections` of a program.
- **Faster, slower, other players:** `tempo` and `arrangements` of the program.
- **Quieter drums, louder piano:** `layers` of the program. For the battle, each is a list of `[tension, volume]`.
- **A sound effect:** change its recipe in `data/sounds.ts`. `loud` is how loud it ends up, in decibels; the `volume` of a layer is its share. Then `node scripts/run-sounds.mjs explosion` measures it and writes WAV files to `docs/untracked/sounds`, to listen to.
- After any change: `npx vitest run src/sound.test.ts src/audio`.

## What was measured

Nobody could listen while this was made, so it was judged by numbers and by spectrograms. The music and the fanfares were rendered through the real mixer with `OfflineAudioContext` in Chrome, at the volumes the game starts with (0.8, 0.6 and 0.8). Loudness is after ITU-R BS.1770, with gating.

| | Loudness (LUFS) | Loudest moment | Range (LU) | Peak (dBFS) |
|---|---|---|---|---|
| Title, 200 s | -21.8 | -17.5 | 6.6 | -7.2 |
| Campaign, 200 s | -22.6 | -18.1 | 5.1 | -8.9 |
| War, 200 s | -22.2 | -17.2 | 5.3 | -5.9 |
| Battle, tension 0 / 0.3 / 0.6 / 1 | -27.7 / -26.1 / -24.5 / -21.4 | -18.4 | | -5.9 |
| Victory / defeat | -16.5 / -17.8 | -14.1 | | -5.4 |
| Battle won / lost | -17.7 / -18.9 | -15.0 | | -5.3 |
| Battle music with guns, eight at once | -22.3 | -13.6 | | -5.0 |

- **Peaks:** the limiter ends in a curve that cannot give more than 0.89, which is -1 dBFS, at any volume and with any number of guns.
- **Spectrum of the music:** most of it lies between 60 and 500 Hz. Between 3 and 5 kHz, where sound gets harsh, it is 24 to 40 dB below that. Nothing between 20 and 60 Hz stands out.
- **Effects:** each is within 1.5 dB of the loudness in its recipe. The faint tick under the mouse is 16 dB below a click, a click 8 dB below a rifle, a rifle 10 dB below an explosion. Guns, blows and rumbles were also measured without everything below 220 Hz, as on a small laptop or a phone: they lose 3 to 9 dB, and none disappears.
- **No cracks, no push:** every sound and every tone begins and ends below 0.002 and has no constant offset. The loops of the strings join without a jump.
- **Tuning:** tests check the pitch of the instruments.
- **Harmony:** tests let the composer play for an hour on each screen and find no note outside its chord, except in melodies, where every such note is reached or left by a step.
- **Work:** making all samples takes about 3 seconds in the worker on an 8-core desktop computer (Ryzen 7 7800X3D), and they take about 70 MB. Rendering a minute of music takes 1.5 percent of that time on one core, 2.4 percent for a battle. In the running game, the page and the audio service of Chrome together used 2.0 to 2.6 percent of one core with the title music, and nothing when muted. A slower laptop will need more; it was not measured on one. About half of it is the reverb: `HALL_SECONDS` in `src/audio/jobs.ts` makes it shorter and cheaper.
