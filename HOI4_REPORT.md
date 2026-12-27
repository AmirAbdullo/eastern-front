# From turns to a real-time world war: report

All six phases are done. Play it at https://amirabdullo.github.io/eastern-front/. Each phase has a tag in the repository, `phase-1` to `phase-6`, and the game builds and plays at each one.

## What is in

- **Real time.** Six hours per step, pause, five speeds, and orders at any moment. Battles take days. When one of your armies is in a battle, you can stop the clock and fight it on the hex map.
- **Armies and fronts.** Armies hold a colored part of the front by themselves. You draw a line or an arrow and choose hold or advance, and careful, balanced or bold. In peace they can line up along a border.
- **Production.** Factories in regions, production lines for guns, artillery, tanks, planes and new factories, stores that repairs and new units draw from, and steel, oil and rubber as limits. Your staff can run it for you.
- **Focus trees.** Germany, the USSR, the UK, the USA, France, Italy and Japan have 17 to 25 focuses each, China has 15, and all other countries share a small tree. Each tree is one data file.
- **The world.** 329 regions, 34 countries (345 and 38 since the new map below), and starts in 1936, 1939 and 1941. Axis, Allies and Comintern win together. Wars start by focus, by your own declaration, or because a much stronger neighbor sees a chance. Countries give up, and come back when friends free them.
- **The three older campaigns** in Europe are still there. Saves from the turn-based version opened until the new map came.

## Does history rhyme?

I let the computer play all sides, 8 games from each start. The table has the middle date, with the range or how often it happened.

| Event | Really | From 1936 | From 1939 | From 1941 |
|---|---|---|---|---|
| Japan attacks China | July 1937 | Aug 1937, always | | |
| Austria joins Germany | March 1938 | March 1938, always | | |
| Germany attacks Poland | Sept 1939 | Sept 1939, always | at the start | |
| France falls | June 1940 | March 1940 (Nov 1939 to July 1940) | May 1940 (April to Sept 1940) | |
| Germany attacks the USSR | June 1941 | June 1941, always | June 1941, always | at the start |
| Japan attacks the USA | Dec 1941 | Dec 1941, always | Dec 1941, always | Dec 1941, always |
| Italy falls | Sept 1943 | March 1943, in 6 of 8 | Feb 1943, in 7 of 8 | Oct 1943, in 6 of 8 |
| Paris is freed | Aug 1944 | Jan 1943, in 7 of 8 | May 1943, in 7 of 8 | Nov 1943, always |
| Germany gives up | May 1945 | Dec 1943, in 7 of 8 | Aug 1944, always | Aug 1944, in 6 of 8 |
| The war ends | Aug 1945 | Oct 1945 (June 1943 to 1948) | Feb 1946 (June 1945 to 1948) | May 1946 (July 1944 to 1948) |

- The road to war and the big attacks come on time. The end varies more: Germany usually gives up some months early, and 9 of the 24 games ran until the deadline in January 1948, each time with Tokyo still in Japanese hands.
- **The Allies won all 24.** That is history, but it also means the Axis is the hard side to play.
- The three campaigns in Europe are closer: Germany won 63% of Eastern Front 1941, 34% of Western Front 1944 and 50% of the Grand Campaign, over 32 games each.

## What was simplified

- **No planning bonus** for waiting before an attack.
- **Only you have armies with fronts.** The computer plans unit by unit.
- **Resources are flows,** not stocks. Trade is a fixed import per country.
- **Seas are open to everybody.** There are no fleets or convoys. Landing on an enemy coast takes a country with landing ships.
- **Troop quality follows a calendar** per country. It does not come from what your units have been through.
- **Demands for land are always accepted.** Austria and Czechoslovakia never refuse. The Winter War is a demand for Karelia.
- **Left out:** the Spanish Civil War, and most of Latin America, Ireland, Arabia, Afghanistan and Tibet as countries. Canada, India, Australia, New Zealand and South Africa are part of the United Kingdom.
- **China's capital is Chungking from the start,** or the war there would end with Nanking.
- **The Allies and the USSR are separate factions** in the world campaigns, so they win separately.
- **Focus bonuses and troop quality do not count on the hex map.**

## Known issues

- Balance was only measured with the computer on all sides. Nobody has played a world campaign from start to finish by hand.
- France is freed one to two years too early in most games.
- Greece and Singapore often hold out when they did not.
- In 3 of 8 games from 1936, Japan collapsed in 1942.
- London fell in 5 of the 24 games.
- Phone sizes were tested in Chrome on a computer, not on a real phone.
- The game is still called "Eastern Front".

## The next three features I recommend

1. **Fleets and convoys,** kept simple: sea zones that a side controls or not. This would decide landings, trade and supply overseas, and fix most of what is off about the end of the war.
2. **Peace and negotiation:** countries that can refuse a demand, separate peace, and a peace conference at the end. Now every war goes on until somebody gives up.
3. **Your own unit designs and experience:** a few templates, and units that learn in battle. That would replace the calendar for troop quality with something you influence.

## Graphics overhaul (tag `graphics-1`)

Tanks, infantry, guns, planes and ships are now small painted models instead of symbols. Rules and balance are unchanged. [STYLE.md](STYLE.md) describes the look.

### How they are made

I tried one tank both ways first. Drawn as vector art, it looked right only from the side. As a simple 3D model that is turned into pictures once, it looks right in every direction and draws about six times faster. So all models are low-poly 3D, built in code and baked to pictures in the browser. That takes no library, no downloads and no WebGL.

![Models by country](docs/graphics/models.jpg)

*Left to right: Germany, USSR, UK, USA, France, Italy, Japan, Poland. Then the same at the size of the map, wrecks, and pictures for the production screen.*

### World map, before and after

Armies are a model of their main type on a base in the color of their side, with a flag, the number of units and a strength bar. They glide along their way and face where they go. At sea they are a convoy.

![World map, close](docs/graphics/map-near.jpg)

From far away the largest armies keep a small model with a strength bar, and the others are dots.

![World map, far](docs/graphics/map-far.jpg)

![Phone](docs/graphics/phone.jpg)

### Battles, before and after

![Battle map](docs/graphics/battle.jpg)

Units turn, drive, fire and recoil. Artillery shells fly in an arc, planes dive in for a strike, damaged vehicles smoke, and wrecks stay on their hex.

![Moments from a battle](docs/graphics/fight.jpg)

### Equipment

Every production line shows what it builds, with a different model and name for each big country. The same pictures are in the panels, and in a card next to the mouse when it is over a unit.

![Production screen](docs/graphics/production.jpg)

![Card for an army](docs/graphics/tip.jpg)

### What I changed after looking at the pictures

- From far away, infantry were dark blobs. Small sizes now have fewer, larger and lighter men.
- German infantry sank into its dark base. Uniforms and the tops of bases are lighter now.
- Units that were done for the turn were see-through and hard to read. They get a gray wash instead.
- Shots left from the middle of the tank, and now from the muzzle.
- On phones, the new pictures covered the numbers on the production screen. The rows have a new layout there.

### Speed

Measured on the late-war map of June 1943 with 766 units, at 1440 x 900, while the war runs:

| Processor | Speed 3 of 5 | Speed 5 of 5 |
| --- | --- | --- |
| Slowed to a half | 168 fps (173 before) | 132 fps (160 before) |
| Slowed to a quarter | 77 fps (92 before) | 29 fps (32 before) |

With the graphics card switched off and the processor at full speed, speed 5 holds 60 fps at every zoom. The one case below 60 is a very slow processor at top speed. There the time goes into the war itself, not into drawing it, and the old version was only a little faster.

These numbers come from slowing down a fast computer. I had no real mid-range machine to test on.

### Limits

- **Ships are only for show.** The rules have no fleets, so a convoy cannot be attacked.
- **Wrecks disappear when the page is reloaded** in the middle of a battle. They are not part of the save.
- **Eight sets of equipment for 34 countries.** Smaller countries use what they bought or were given at the time, in their own colors.
- **Each country has one tank, gun and plane for the whole war.** A T-34 shows up in 1936 too.

## Real geography (tag `map-1`)

The whole map is new. A script builds it from open geodata: coasts, islands, lakes, rivers, mountains, forests, city positions and the borders of each start date. Before is on the left, after on the right.

![Old and new world map](docs/map/before-after.jpg)

**Saves from before this version no longer open.** Regions and borders changed too much. The title says so and leaves an old save alone until you start a new campaign.

### Next to the real thing

On the left the game, on the right a satellite picture of the same area in the same projection (NASA Blue Marble, brightened).

![Europe in September 1939](docs/map/europe-1939.jpg)

![The Eastern Front in June 1941](docs/map/east-1941.jpg)

![The Pacific in December 1941](docs/map/pacific-1941.jpg)

### What is in

- **345 regions and 38 countries** (329 and 34 before). Estonia, Latvia and Lithuania are countries of their own now, and so are Slovakia and Luxembourg.
- **Borders of the day.** 1936 has Austria and Czechoslovakia. September 1939 has Germany with Austria and Bohemia, a separate Slovakia, and Poland with its corridor. June 1941 has the German-Soviet border through Poland, and the Baltic states, Bessarabia and Karelia in Soviet hands. A test compares every region with the source and lists the exceptions.
- **Regions follow the land.** They grow from their cities and tend to meet at rivers and ridges.
- **A Miller projection,** cut in the Pacific. North is up everywhere, and Europe is not blown up as much as in Mercator.
- **Battles on the real ground.** Each city has a hex map for every side an attack can come from. Kiev has the Dnieper in it, and Calais the Channel.
- **About 65 more towns** as landmarks, such as Prokhorovka, Bastogne and Dunkirk.

![Battle of Kiev, with the Dnieper](docs/map/battle-kiev.jpg)

![Battle of Calais, after the landing](docs/map/battle-calais.jpg)

![The front in April 1942](docs/map/front-1942.jpg)

![Phone](docs/map/phone.jpg)

### Does history still rhyme?

8 games from each start, the computer on all sides. The table has the middle date, with the range or how often it happened.

| Event | Really | From 1936 | From 1939 | From 1941 |
|---|---|---|---|---|
| Japan attacks China | July 1937 | Aug 1937, always | | |
| Austria joins Germany | March 1938 | March 1938, always | | |
| Czechoslovakia falls | March 1939 | March 1939, always | | |
| Poland falls | Oct 1939 | Oct 1939, always | Oct 1939, always | |
| Norway falls | June 1940 | May 1940, in 6 of 8 | May 1940, always | |
| France falls | June 1940 | March 1940 (Feb to June) | April 1940 (March to June) | |
| Germany attacks the USSR | June 1941 | June 1941, always | June 1941, always | at the start |
| Japan attacks the USA | Dec 1941 | Dec 1941, always | Dec 1941, always | Dec 1941, always |
| Italy falls | Sept 1943 | Jan 1944, always | Oct 1943, always | Nov 1943, in 6 of 8 |
| Paris is freed | Aug 1944 | Feb 1942, in 6 of 8 | Aug 1942, always | Sept 1943, always |
| Germany gives up | May 1945 | Nov 1943, always | Jan 1944, in 6 of 8 | May 1944, in 7 of 8 |
| The war ends | Aug 1945 | June 1945 (April 1945 to 1948) | Nov 1945 (Nov 1943 to 1948) | March 1945 (April 1944 to 1948) |

- The Allies won all 24, as before. London never fell (5 of 24 before), and 7 games ran until the deadline of 1948 (9 before).
- **Paris is freed too early,** by about two years in games from 1936 and 1939. That is worse than on the old map. Making landings harder delayed it a little, but then the war against Japan stalled until 1948 in most games, so I left it.
- Kiev falls in 9 of 24 games, Singapore in 8. Greece fell in 2 of the 16 games from 1936 and 1939.
- The campaigns in Europe, 32 games each: Germany wins 14 of Eastern Front 1941, 18 of Western Front 1944 and 15 of the Grand Campaign.
- Battles on the real ground: attackers win 68% by the clock and 62% on the hex map, over 200 attacks.

### Fixed on the way

- **Your campaign could disappear.** Whoever opened the title and left without pressing Continue lost the campaign kept in the browser. This has been so since the game went to real time. It is fixed.
- The title text shows after 3.4 seconds on a slowed-down phone connection, not 6.6. The map now loads after it. Drawing that map still stops a slow phone for about a second, once.

### Speed and size

On the world map of May 1942 with 530 units, at 1440 x 900: 75 fps at speed 3 with the processor slowed to a half, 62 fps slowed to a quarter, and 30 fps slowed to a quarter at speed 5. The whole game is now 1.1 MB for playing offline, from 0.5 MB. Almost all of that is the map.

### Sources

| What | From | License |
|---|---|---|
| Coasts, islands, lakes, rivers, cities | Natural Earth | Public domain |
| Heights | ETOPO1, NOAA | Free to use and redistribute |
| Forest, desert, marsh | MODIS land cover through NASA GIBS | Free NASA data |
| Borders | OpenHistoricalMap contributors | CC0; some lines CC BY 4.0 (CNIG in Spain, GURS in Slovenia, Kartverket in Norway) |
| Satellite pictures above | NASA Blue Marble | Free NASA data |

I left out CShapes 2.0, historical-basemaps and Euratlas because of their licenses. The credits are also in the README and on the About page, and [docs/map.md](docs/map.md) has the details.

### Limits

- **Memel** stays with Lithuania in 1939. It is too small for a region of its own.
- **Tiny islands** such as Malta and Midway are drawn larger than they are, so that you can tap them.
- **Qinghai** is corrected by hand: the source gives it to Tibet, but a Chinese government ruled it.
- **Forests and deserts** are from 2003 satellite data, so about right, not exact.
- On coasts with little room, the city sits near the edge of its battle map.
- Luxembourg, Metz and Nancy are close together, and their signs overlap at medium zoom.

## National flags

Every country now has its real flag, 45 in all, each drawn for this game as a vector picture.

![All flags](docs/flags/all.png)

- **Where:** on the buttons that choose a country, in the top bar, in news and war questions, in the descriptions of regions, battles and focuses, in tooltips, and on every piece on the maps. The tooltip of an army also shows which countries its units come from.
- **Germany** flies the black-white-red tricolor of 1933 to 1935. There is no swastika and no other Nazi symbol anywhere.
- **Small sizes:** 19 flags with fine details have a second, bolder drawing, so that the hammer and sickle can still be seen at 16 pixels. Straight stripes land on whole pixels.
- **South Africa** has its red merchant ensign, because its national flag of that time is seen as a symbol of apartheid. **Spain** has the flag of the republic in the 1936 campaign.
- The news about a war you declare now shows at once. Before, it waited until time ran again.

[docs/flags.md](docs/flags.md) lists every flag with its years, sources and doubts, and says how to add or change one.

## Look and feel of a finished game (tag `commercial-1`)

The rules and the balance are the same as before. In every picture, before is on the left and after on the right.

### Every screen

**Title.** The map behind it is the real one and drifts slowly.

![Title](docs/commercial/title.jpg)

**Campaign.** The map is now drawn on the graphics card with PixiJS: painted land with light on the mountains, moving water, soft borders in the colors of the countries, glowing fronts, and names of countries that follow their shape and fade as you come closer.

![Campaign](docs/commercial/campaign.jpg)

**A region.**

![Region](docs/commercial/region.jpg)

**A long war.**

![War](docs/commercial/war.jpg)

**The whole world.**

![World](docs/commercial/world.jpg)

**A battle you lead yourself.** The ground is a painted model on a table, with the real rivers, woods and coasts around the city, and snow in winter.

![Battle](docs/commercial/battle.jpg)

![Practice battle](docs/commercial/practice.jpg)

**Production and focuses.**

![Production](docs/commercial/production.jpg)

![Focuses](docs/commercial/focuses.jpg)

**Menu, how to play, about.**

![Menu](docs/commercial/menu.jpg)

![How to play](docs/commercial/howto.jpg)

![About](docs/commercial/about.jpg)

**Phone.** Title, campaign and battle, each before and after.

![Phone](docs/commercial/phones.jpg)

### New screens

A battle opens with a title and ends with an after-action report: losses on both sides, the best unit, medals, and what the result means for the campaign.

![Opening and report of a battle](docs/commercial/new-battle.jpg)

A tutorial, and settings with volumes for music and effects.

![Tutorial and settings](docs/commercial/new-tutorial.jpg)

### What is in

- **Map:** land, relief, water, politics, borders, fronts, names and pieces are layers of their own. Details appear step by step as you zoom in. Without WebGL the old map is used, and also when the graphics card fails in the middle of a game.
- **War room:** one look for every screen, in iron, brass and paper, with our own icons, tooltips and messages. [STYLE.md](STYLE.md) has the rules.
- **Battles:** an opening, muzzle flashes, tracers, smoke, wrecks, damage numbers, red light at the edge when you lose strength, and the report. Everything can be skipped, and "reduce motion" is respected.
- **Sound:** an orchestra that is synthesized in the browser. The music is composed while it plays, darkens when you go to war, and in a battle follows how tense it is. 31 effects. Volumes and mute are remembered. [docs/sound.md](docs/sound.md) says how it works.
- **Tutorial:** the Soviet attack on Rostov in November 1941, in 18 short steps: moving, attacking from two sides, leading a battle, production, training and armies. Besides that, eight hints in normal campaigns, which can be turned off.
- **Desktop app:** Electron, with an installer and a zip for Windows, full screen, and saves as files. [BUILD_DESKTOP.md](BUILD_DESKTOP.md) has the commands.
- **Steam:** [STEAM_PREP.md](STEAM_PREP.md) is the checklist, with the parts that only you can do marked.

### Reviewed and repaired

Six reviewers played the build and tried to break it: looks, small screens, a new player, the map, the battle, and the release itself. They reported 49 problems, some of them more than once. All are fixed, except that slow computers still wait a moment (see below). The worst three:

- "Got it" on a hint did nothing, so the first card of every campaign stayed on the map.
- A phone held sideways left a strip of 81 pixels for the map. It is now playable at 844 x 390 and 667 x 375.
- Pressing Play too early skipped the first six steps of the tutorial, and one step asked for a battle that was not there.

### Speed and size

| 1920 x 1080 | This PC | Processor slowed 4 times |
| --- | --- | --- |
| Moving the map | 181 fps | 75 fps |
| Zooming | 180 fps | 160 fps |
| A war at full speed | 178 fps | 57 fps |

In Lighthouse the start screen gets 96 for speed on a phone and 94 to 99 on a computer, and 100 for everything else. The first build of this pass had 48 on a phone. Phones now show a picture of the map behind the start screen, and the rest of the game loads after it.

The website is 5 MB for playing offline, from 1.2 MB. The installer for Windows is 101 MB, because it brings its own browser engine.

### What is not finished, or not known

- **Windows blocks the packaged app on this PC.** Smart App Control only lets signed programs start. I did not touch it. `npm --prefix desktop start` runs the same app, and that is how it was tested. BUILD_DESKTOP.md has the ways out.
- **Electron, not Tauri.** Tauri needs Rust and Microsoft's build tools, whose license only you can accept.
- **Nobody has listened to the music.** Levels and notes are measured, taste is not.
- **Nobody new has played the tutorial.** Scripts played it to the end with mouse and touch. The 15 minutes are an estimate.
- **Slow computers wait a moment.** With the processor slowed 4 times, the title does not answer for about a second while the map is prepared. It was almost four.
- **Not tried on real devices:** phones, touchpads, two screens, a laptop with a weak graphics chip.

## Provinces (tag `provinces-1`)

The map has two levels now, as in Hearts of Iron: 345 states, made of 2,560 provinces. Units march and fight from province to province. Factories, resources and the right to the land stay with the states.

**Old saves no longer open.** A unit "in Kiev" could be in any of Kiev's provinces, so I did not translate them. The title says so and leaves the old save alone until you start a new campaign.

### Before and after

Left before, right after. The USSR in April 1942: islands of whole regions before, one continuous front now. Stripes show land that is only occupied.

![War in the east](docs/provinces/war.jpg)

![Start in 1939](docs/provinces/campaign.jpg)

![The world](docs/provinces/world.jpg)

![A battle](docs/provinces/battle.jpg)

From far away to close up. Borders of provinces fade in as you zoom, and from far away only states are left.

![Three zooms](docs/provinces/zoom.jpg)

### What is in

- **Made by a script.** `scripts/map/` cuts every state along rivers, mountains and coasts. Each province knows its terrain, state, neighbors, rivers between them and points for towns. Germany has between 40 and 70. Nine places people look for, such as Kalinin, El Alamein, Dunkirk and Monte Cassino, always get one of their own.
- **Movement, fronts, battles and supply** work on provinces. A state changes its owner when the last province of the old one and its friends is lost. Until then both get their share of its output.
- **Hex battles** are made from the ground of the province: its rivers, woods, hills, coast and towns.
- **Armies and arrows.** An arrow borrows the province where it crosses the border, sends units ahead and keeps enough at home. The front of an army that is disbanded or merged goes to another one.
- **Everything moved over:** the computer players, battle plans, all campaigns and start dates, automatic battles, the tutorial and the simulator.

### Balance

The computer on all sides.

| Campaign | Games | Won by |
|---|---|---|
| Eastern Front, 1941 | 80 | USSR 43, Germany 37 |
| Western Front, 1944 | 80 | Allies 41, Germany 39 |
| Grand Campaign, 1941 | 40 | USSR and Allies 21, Germany 19 |

### Does history still rhyme?

Four games from 1936, seven from 1939 and seven from 1941. The full table is in [docs/decisions.md](docs/decisions.md).

| Event | Really | From 1936 | From 1939 | From 1941 |
|---|---|---|---|---|
| Poland falls | Oct 1939 | Sept or Oct 1939 | Oct 1939 to Feb 1940 | |
| France falls | June 1940 | Dec 1940 to Feb 1941 | April to Dec 1940 | |
| Germany attacks the USSR | June 1941 | June 1941, always | June 1941, always | at the start |
| Pearl Harbor | Dec 1941 | Dec 1941, always | Dec 1941, always | Dec 1941, always |
| Germany gives up | May 1945 | March 1943 to May 1944 | Sept 1943 to Aug 1944 | May 1943 to April 1944 |
| The war ends | Aug 1945 | Jan to Aug 1945 | Aug 1944 to 1948 | July 1944 to Feb 1947 |

It rhymes until the end of 1941. After that, Germany falls nine months to two years early, and in 4 of the 18 games the war with Japan goes on into 1947 or 1948.

### Reviewed and repaired

Three rounds of reviewers played, measured and tried to break the rules, the map and the screens. The last one caught a mistake in a repair of the round before: an arrow started in the middle of a war sent nobody in 26 of 102 cases. It is 7 now, as before that repair. All 922 tests pass.

### Limits

- **Lighthouse misses its goal for speed** (repaired since, see PC graphics below). Measured again on a quiet PC, the start screen gets 83 to 90 on a computer (five runs, 87 in the middle); the goal is 95. The page shows within a second, but then it is blocked for about .3 seconds while it builds the map. Accessibility, best practices and SEO are at 100. On the same quiet PC the map runs at 180 frames a second when it moves and at 163 in a war at the highest speed.
- **Slow processors have more to do.** This PC shows the map as fast as before. With the processor slowed 4 times, the start screen's map appears about 2.5 seconds later, and a war at the highest speed runs at about 14 frames a second instead of 26.
- **Arrows in the first days of Barbarossa are more careful than before the last round:** 20 of 40 attacked within 60 days instead of 28, because the front keeps more units. As many reached their goal within one.
- **Arrows to Africa** can wait for months until somebody has sailed there.
- **Some large rivers cross a province** instead of bordering it, for example the Mekong at Can Tho. [docs/map.md](docs/map.md) has the list.

## PC graphics (tag `pc-graphics-1`)

The game is made for PCs from now on. Goals for phones are gone, and the map is lit by the graphics card. Rules and balance are untouched: seven automatic campaigns end exactly as before.

**The last scoring did not pass.** Two judges who did not know of each other gave 20 and 22 of 24 points. That is enough points, but both gave "names can be read" only 1 of 2, and that one needs full marks. It was agreed beforehand to publish after that round in any case. [KNOWN_ISSUES.md](KNOWN_ISSUES.md) lists every finding, and none of them has been repaired.

### Before and after

Left before, right after, always in July 1942. The whole world, the front and a few provinces:

![The world before and after](docs/graphics/pc/world-before-after.jpg)

![The front before and after](docs/graphics/pc/front-before-after.jpg)

![Provinces before and after](docs/graphics/pc/province-before-after.jpg)

Mountains, coast, a battle and the night:

![The Alps before and after](docs/graphics/pc/alps-before-after.jpg)

![A coast before and after](docs/graphics/pc/coast-before-after.jpg)

![A battle before and after](docs/graphics/pc/battle-before-after.jpg)

![Night before and after](docs/graphics/pc/night-before-after.jpg)

### Four seasons at three zooms

January and April above, July and October below. Snow comes and goes with the warmth of the day at each place.

![The world in four seasons](docs/graphics/pc/world-seasons.jpg)

![The front in four seasons](docs/graphics/pc/front-seasons.jpg)

![Provinces in four seasons](docs/graphics/pc/province-seasons.jpg)

### The presets

Low, Medium, High and Ultra. Here High and Ultra look the same: Ultra adds trees when you come closer, and more pixels on large screens.

![The four presets](docs/graphics/pc/presets.jpg)

### What is in

- **Land:** light and shadows from real heights, and forest, fields, steppe, desert and tundra where they really are. Close up there are crowns of trees, plots of farms and rocks. Snow and mud follow the season.
- **Water:** depth, waves, foam along the coast, ice in winter, and rivers that flow.
- **Air:** shadows of clouds, a gentle night with lit towns, and fires that glow along the front and in battles. All of it rests with reduced motion.
- **Zoom:** from a world that bends like a globe down to single houses. Rails, towns, trees and formations appear step by step, and the camera eases.
- **Settings:** four presets, and switches for shadows, water, clouds and post-processing. The game picks a preset for your graphics card, and goes one lower when the card is too slow.
- **A crash of the graphics driver** no longer freezes the page, and the map comes back by itself with all its armies.

### Compared with Hearts of Iron IV

Both judges gave full marks for this one, but from what they know of that game: no picture of it lay beside ours. They found the ground, the water, the seasons and the lettering better. One of them said that Hearts of Iron IV is still ahead in some points.

### Speed

Measured on one PC with a Radeon RX 9070 GRE, in the war of 1942 with the preset High, two to five times each on a quiet computer.

| | 1920 × 1080 | 2560 × 1440 |
|---|---|---|
| Moving the map | 146 to 150 frames a second | 149 to 150 |
| The clock running | 126 to 129 | 118 to 125 |
| The graphics card, for each frame | 1.3 to 4 ms | 2.1 to 3.5 ms |

- **About 150 is the most that the measuring browser shows,** also for the old map. The map may be faster than that.
- **A mid-range card was not measured.** If one is four times slower than this one, a frame takes it 5 to 16 ms, so 60 frames a second is likely but tight close up. For such cards there is Medium.
- **On the small graphics chip in this PC's processor** the preset Low runs at 39 to 51 frames a second at 1920 × 1080. That is playable, but not the 60 that were hoped for.
- **Lighthouse reaches its goal of 95 for the first time:** 97 to 98 for speed on a computer in five runs, and 100 for accessibility, best practices and SEO. It was 83 to 90 before.
- **Slow processors have more to do than before.** With the processor slowed 4 times, the map of the start screen appears after 14 seconds instead of 7, and moving the map runs at about 40 frames a second instead of 95. A war at the highest speed runs at 12 to 13 instead of 16.
- **Zooming all the way out can stutter** for one or two frames, 40 to 97 ms at 2560 × 1440.

## The cockpit (tag `cockpit-1`)

Everything around the map is new: more to see at a glance, and everything on it can be clicked or explains itself. Layout and style are the game's own, described in [STYLE.md](STYLE.md#part-2-the-cockpit). Rules and balance are untouched: seven automatic campaigns end exactly as before.

### Before and after

![The front before and after](docs/graphics/cockpit/front-before-after.jpg)

![Europe before and after, now with the banners of the armies](docs/graphics/cockpit/europe-before-after.jpg)

### What is in

- **The ledger:** factories by what they make, equipment in store, manpower, steel, oil and rubber, supply, politics, trade and aid. Each number says on hover what it is made of.
- **Eight alarm lamps** for supply, losing battles, worn armies, open towns, idle units, idle factories, short resources and empty stores. A click goes to the first place, the next click to the second.
- **The in-tray:** slips for a focus to pick, a faction to join, a plan that waits, a big battle, idle factories and idle units.
- **News** waits its turn: three at a time, war and losses first.
- **Army cards** with an officer, what the army is made of, strength and organization, and buttons to reorganize, split and merge. Shift or Ctrl and a click picks several.
- **A small map and five map modes**, also with `V`. Every mode but the political one has a legend.
- **Marks on the map:** stars in three sizes for victory points, anchors, fortresses, air bases with their wings, convoys, and whose ports lie around each sea.
- **Counters** with the kind of unit, how many there are, veteran pips, strength and organization. From far away the armies of the player gather under banners.
- **Sounds** for lamps, slips, cards and map modes, and a shadow from the frame onto the map.

![Several armies picked](docs/graphics/cockpit/hand.jpg)

![Close up](docs/graphics/cockpit/close.jpg)

![Terrain, supply, air and naval](docs/graphics/cockpit/modes.jpg)

### What the game does not have

The cockpit shows nothing that the rules do not know. There are no political points, so politics counts focuses. Oil flows and is not stored. There are no fleets: a ship on the map stands for ports, and only troops at sea have a card. Other countries make no offers, so the only diplomacy in the in-tray is a faction that would take you in. The officers are invented, and change nothing.

### The judging

One round, as agreed. One judge looked at 18 pictures and compared them with what is known of Hearts of Iron IV, not with pictures of it. **These scores are from before the repairs, and nobody has scored it again.**

| | of 10 | | of 10 |
|---|---|---|---|
| Density | 7 | Army cards | 6 |
| Hierarchy | 6 | Small map and modes | 7 |
| Own style | 8 | Marks on the map | 6 |
| Top bar | 7 | Counters and banners | 7 |
| Choices and news | 7 | Map inside the cockpit | 8 |

Of 15 findings, 12 were repaired. One came from two older pictures, and one was only repaired in part: battles are still in the in-tray and in the list. The last, a dot instead of the smallest star, is a matter of taste and was left. A code review found seven more faults, and all of them are repaired. What is left is in [KNOWN_ISSUES.md](KNOWN_ISSUES.md#the-cockpit).

### Speed

| Frames a second | Before | Now |
|---|---|---|
| Radeon RX 9070 GRE, High, 1920 × 1080, moving | 146 to 150 | 149 to 150 |
| The same, clock running | 126 to 129 | 129 |
| The same at 2560 × 1440, moving and clock running | 149 to 150, 118 to 125 | 147 to 150, 118 |
| Radeon in the processor, Low, 1920 × 1080 | 39 to 51 | 44 to 56 |

The small chip is faster now because the map is smaller: it has 58% of the window at 1920 × 1080.
