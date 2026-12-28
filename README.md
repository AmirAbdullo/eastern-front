# Eastern Front

A real-time strategy game about the Second World War, for one player against the computer. It is made for the PC, in the browser or as a desktop app, and works offline after the first visit.

**Play it: https://amirabdullo.github.io/eastern-front/**

- The whole world from 1936, 1939 or 1941, with 38 countries and three factions, or one of three smaller campaigns in Europe.
- The map has 345 states in more than 2,500 provinces. Armies march and fight from province to province, and a state is yours when all of it is.
- Time runs in steps of six hours, at five speeds. Pause whenever you like and give orders meanwhile.
- Lead armies: each holds its part of the front, and advances to a line or along an arrow that you draw on the map.
- Pick national focuses that build industry, improve your troops or change who stands with whom. Join a faction, or declare war.
- Every country leans toward democracy, fascism, communism or none of them, and governments fall when they lose the majority: by vote, by coup or by civil war. Appoint advisers, campaign abroad, and watch the flags change. [IDEOLOGY.md](IDEOLOGY.md) has the math.
- Share your factories out between guns, artillery, tanks, planes and new factories, as far as steel, oil and rubber allow, or leave it to your staff.
- Send units yourself where it matters, and keep supply lines open.
- The map comes from real geography: coasts, rivers, mountains and the borders of each start date.
- Battles go on by themselves over days. You can stop the clock and fight any of your own on a hex map of the ground around that province.
- Led battles play out on a painted table, with an after-action report and medals at the end.
- New to strategy games? A tutorial of about 15 minutes teaches moving, fighting, leading a battle and production.
- The campaign is saved in your browser. You can also save it to a file and load it on another device.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
git clone https://github.com/AmirAbdullo/eastern-front.git
cd eastern-front
npm ci
npm run dev
```

Then open the address it shows.

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run build` | Checks, tests and builds the site into `deploy/` |
| `npm run preview` | Shows the built site |
| `npm run simulate -- campaign 60` | Lets the computer play 60 campaigns against itself and prints who wins |
| `node scripts/run-watch.mjs barbarossa 1` | Prints how one of those campaigns goes, month by month |
| `node scripts/run-milestones.mjs world1939 8` | Plays the world 8 times and prints when the big events happen, next to the real dates |
| `node scripts/map/build.mjs` | Builds the map again from the sources, after `node scripts/map/fetch.mjs` |
| `node scripts/run-sounds.mjs` | Measures every sound and writes it as a WAV file to `docs/untracked/sounds` |
| `node scripts/run-tune.mjs 32 overlord '{"combat":{"landing":0.7}}'` | The same with other numbers, for balancing |
| `npm run desktop` | Builds the desktop app; see [BUILD_DESKTOP.md](BUILD_DESKTOP.md) first |

## Desktop app

The game also comes as an app for Windows, in a window or full screen, with its saves as files. [BUILD_DESKTOP.md](BUILD_DESKTOP.md) says how to build the installer.

## Publishing

Every push to `main` is tested, built and published by [GitHub Actions](.github/workflows/publish.yml). More in [docs/deploy.md](docs/deploy.md).

## How it is made

Plain TypeScript and Vite, with no game engine and no server. [PixiJS](https://pixijs.com) draws the campaign map on the graphics card, and canvas everything else. Pictures and sounds are made in code; [STYLE.md](STYLE.md) says how the pictures should look. [docs/plan.md](docs/plan.md) has the structure, [docs/decisions.md](docs/decisions.md) the reasons.

### Map data

The map is built from open data by a script. [docs/map.md](docs/map.md) says how, with all sources and licenses.

- Made with [Natural Earth](https://www.naturalearthdata.com): coasts, rivers, lakes and cities. Public domain.
- Heights: ETOPO1 by NOAA. Land cover: MODIS MCD12Q1 by NASA, through GIBS.
- Borders: [OpenHistoricalMap](https://www.openhistoricalmap.org) contributors, CC0. Some lines are CC BY 4.0: Spain by CNIG, Slovenia by GURS, Norway by Kartverket.

### Flags

Every country flies its real flag, and another one when its government changes. The drawings are our own, made after public-domain flags on [Wikimedia Commons](https://commons.wikimedia.org/) and checked against them. Many thanks to the people who drew those: [docs/flags.md](docs/flags.md) credits each file, gives the years of every flag, and says how to add one. For governments that a country never had, the real flag carries one plain sign: a wreath, a crown or a golden edge, a star, or a black band.

Germany is shown with black, white and red and the Iron Cross. There is no swastika and no party symbol anywhere in the game.

### Sound and music

All of it is made for this game and synthesized in code by us, in your browser, while you play. There are no recordings, no samples and no audio files, so there is nothing to credit or to license. The music has a main theme and eleven sections, and a small composer puts them together in a new way each time. [docs/sound.md](docs/sound.md) says how it works, what was measured and how to change it.

### Font

Sofia Sans Condensed, League Gothic and Libre Caslon Text, all under the SIL Open Font License.
