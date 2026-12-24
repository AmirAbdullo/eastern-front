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
