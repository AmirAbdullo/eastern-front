# From turns to a real-time world war: report

All six phases are done. Play it at https://amirabdullo.github.io/eastern-front/. Each phase has a tag in the repository, `phase-1` to `phase-6`, and the game builds and plays at each one.

## What is in

- **Real time.** Six hours per step, pause, five speeds, and orders at any moment. Battles take days. When one of your armies is in a battle, you can stop the clock and fight it on the hex map.
- **Armies and fronts.** Armies hold a colored part of the front by themselves. You draw a line or an arrow and choose hold or advance, and careful, balanced or bold. In peace they can line up along a border.
- **Production.** Factories in regions, production lines for guns, artillery, tanks, planes and new factories, stores that repairs and new units draw from, and steel, oil and rubber as limits. Your staff can run it for you.
- **Focus trees.** Germany, the USSR, the UK, the USA, France, Italy and Japan have 17 to 25 focuses each, China has 15, and all other countries share a small tree. Each tree is one data file.
- **The world.** 329 regions, 34 countries, and starts in 1936, 1939 and 1941. Axis, Allies and Comintern win together. Wars start by focus, by your own declaration, or because a much stronger neighbor sees a chance. Countries give up, and come back when friends free them.
- **The three older campaigns** in Europe are still there. Saves from the turn-based version still open.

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
