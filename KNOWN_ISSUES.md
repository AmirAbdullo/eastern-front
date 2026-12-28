# Known issues of the map

The new graphics (tag `pc-graphics-1`) were scored three times by two judges who did not know of each other, with the sheet in [docs/graphics-plan.md](docs/graphics-plan.md). To pass, a round needs 20 of 24 points from both, no 0, and full marks for criteria 1, 2, 3 and 7.

**The last round did not pass.** The judges gave 20 and 22 points and no 0. Both gave criterion 3, "names can be read", 1 of 2 points. It was agreed beforehand to publish after this round in any case and to write down here what was left. None of the 36 findings of the last round has been repaired.

The causes come from reading the code. Where one is only a guess, it says so. Line numbers are those of commit `47549bd`.

## What kept it from passing: names

1. **A counter can hide a letter of a country's name.** In the picture of the night, GERMANY reads "GERMAN". For 25 seconds after a name has moved it stays in any case (`CALM`), and after that until a letter is hidden by more than 80% (`HIDDEN.goes`). Which of the two it was here is not known. *Idea:* end the calm early and move the name once a letter is hidden by about 45%. `src/render/gl/names.ts:121-130, 584, 613`
2. **The odds in the rings of battles are smeared in the world view.** The ring is painted at 48 px and then shrunk to about half. *Idea:* paint it at the size it is shown at, with digits of at least 9 px, on whole pixels. `src/render/gl/armies.ts:126, 307`
3. **SWITZERLAND is hard to read on the snow of April.** The strong rim for snow is only used when a third of the letters lie on snow. *Idea:* from a sixth on. `src/render/gl/names.ts:319`, `src/render/gl/labels.ts:112`
4. **Two names were half faded in the picture of the night** (Gomel, Venice), 1.5 seconds after the pause, although fading takes .4 seconds. The cause is not known. A busy computer is possible.

## Worst of the rest

5. **Armies as flat white symbols in the world view.** In the picture of January many armies were white helmets, tanks and planes, and one at Tunis an empty disk, beside others with real figures. The symbols stand in until the figure is painted, and here they were still there after the script had waited. Five browsers took pictures at the same time. Taken again on a quiet computer, every army had its figure, so this is what a slow or busy computer shows for some seconds. *Idea:* paint one figure for each model and nation before the map shows, and never show the white symbol. `src/render/pieces.ts:286`, `src/render/models/sprites.ts`
6. **The marks of battles hop while armies march.** At speed 3 and scale 1, 10 of 14 did, 50 times in 12 seconds, without any transition. *Idea:* stay until the place has been covered for half a second, as names of places do, and slide. `src/render/worldView.ts:843`
7. **The small number of air wings jumps from one side of its army to another** when others march by, up to 16 times in 4 seconds. *Idea:* the same rule. `src/render/badges.ts:91`
8. **July looks dry in the USSR at the zoom of the front.** Fields and steppe are khaki there, and green closer up. One judge marked it down, the other found July green. *Idea:* less red over the land in summer. `data/mapLook.ts` (`bands.red`, `inside`)

## Land

9. **Hedges on snow look like scratches** (Stalino, Bavaria). All snow is taken off them, so they are nearly black on white. Both judges saw it. *Idea:* leave half of the snow on them. `src/render/gl/shaders/land.ts:355`
10. **Dark squiggles all over the steppe** at the zoom of the front, most of all in October. They are gullies that do not follow the slopes. *Idea:* fade them out below a scale of about 1.2. `src/render/gl/detail.ts`
11. **Forest and field are close to each other in Germany and Austria** in July: about 13.5 steps of lightness apart instead of 15, because the dark blue pulls both down. `src/render/gl/shaders/land.ts:414`
12. **The highest Alps have hardly any snow in July,** while lower mountains in Norway are white. `src/render/gl/shaders/land.ts:340`
13. **Tibet looks as if it was not colored yet:** pale grey with white dots. It is outside the war and shows only its ground.

## Borders, fronts and lines

14. **Neutral countries outside the war can hardly be told apart by color** (Uruguay and Argentina, Saudi Arabia and Yemen, Bolivia and its neighbors). Only a thin line separates them. They have no color on purpose. Ecuador, Chile, Paraguay, Uruguay and the Guianas have no name in the world view.
15. **USA and Mexico are close in color in January:** 7.9 where 8 is asked for.
16. **About 2% of the measured border spots are under that distance of 8:** some between Japan and the USSR, Finland and Germany, France and Italy, Greece and Italy, and a fifth of those between Bulgaria and Germany.
17. **The thick line of a country closes to a black blot at narrow tongues of land:** Geneva and Lugano. `src/render/gl/ground.ts:218, 399`
18. **Where two stretches of the front meet a border the join is untidy:** near Lyon a black spike sticks out. *Idea:* draw all rims first and then all cores. `src/render/gl/ground.ts:271`
19. **The border between Romania and Bulgaria leaves the Danube in small spurs** close up. It is in the older data of the map; changing that means testing the balance again.
20. **Borders of provinces keep small angular steps** close up.
21. **Rails cross wide rivers without a bridge** close up, for example on the Danube at Vienna and on the Rhine near Basel.
22. **Sea lanes are thick rows of white squares** at scales of 2 to 3. `src/render/gl/ground.ts:366, 400`
23. **On snow the way of a marching army looks like a road:** thin and grey-brown, with tiny heads. `src/render/gl/arrows.ts:155`

## Sea and coast

24. **Whitecaps of the open sea look like flat grey flakes,** almost like floating ice (North Sea, south of Marseille). `src/render/gl/shaders/water.ts:133`
25. **About one in eight measured spots of the coast is less than 12 steps of lightness from the sea.** Finland, the USSR and Britain have the most of them.
26. **Rivers lie up to 1.9 units of the map beside their old line,** because they are smooth now. That is up to 9.5 px at the closest zoom.

## Names and marks in motion

27. **Names of cities change sides again and again at speed 5:** 47 times in 10 seconds at the front. They fade over and never lie on each other. *Idea:* let a name stay for some seconds after it has moved. `src/render/gl/spread.ts:359`
28. **The USSR has no name at scales of about .18 to .27 when Smolensk is in the middle:** its name is in Siberia then. `src/render/gl/names.ts:552`
29. **After a zoom a name can be missing for a second or two.** 3 to 5% of the names were gone at one stop and back at the next.
30. **Names can be cut by the edge of the picture** and lie under the zoom buttons: only "ANY" is left of GERMANY in the picture of the battle. `src/render/gl/names.ts:583`
31. **The plate with the factories can stand apart from its town,** for example at Minsk. `src/render/gl/names.ts:987`
32. **When zooming out slowly past .46, the numbers of air wings vanish at once and marks of battles jump,** a moment before the counters fade. `src/render/badges.ts:62`, `src/render/worldView.ts:892`
33. **It is crowded around Kiev and Poltava** at a scale of .8, and a few numbers of air wings lie on something else at .47, .6 and .7.
34. **Afghanistan and the smallest seas have no name** in the world view at 1920 × 1080.
35. **A click on some soldiers finds nobody** when they lie under the mark of a battle, for example near Narva and Tallinn at .46. No click found the wrong army.

## Picture as a whole

36. **The corner at the bottom left is a little too dark:** 81% of the light that it has without post-processing, where 85% is asked for.

## Speed

37. **Zooming all the way out can stutter:** in one or two moments of each way out a frame takes 40 to 97 ms at 2560 × 1440. On the way in it is 20 to 56 ms.
38. **With the processor slowed 4 times** the map of the start screen appears after about 14 seconds, moving the map runs at about 40 frames a second and a late war at the highest speed at about 12.
39. **The preset Low is too slow for very small graphics chips:** 44 to 56 frames a second at 1920 × 1080 on the Radeon in the processor of this PC, and 16 to 22 ms for each frame. The goal was 12 ms. `LOOK_CARD` in `scripts/look/chrome.mjs` measures it again.

## Found by the code review, not by the judges

40. **A page that is opened in the two minutes after two crashes of the graphics driver keeps the plain map** until it is loaded again, because the browser refuses WebGL for that long.

## The cockpit

From the judging and the code review of the tag `cockpit-1`. Everything else that they found has been repaired.

41. **Nearly every town has a star,** because nearly every town counts for something. Only the size tells them apart. One judge would give the smallest ones a dot.
42. **The faces of the officers look alike on the small cards,** because all officers of a country wear the same cap.
43. **The odds in the rings of battles are small** since they have a percent sign, which keeps them apart from the numbers of armies. From far away they are hard to read.
44. **The battles in the in-tray are also in the list at the right.** The slips are there to lead them by hand, the list to look at them.
45. **Marks that find no room are left out** until the map is closer, so not every port or fort shows where it is crowded. While the map moves, a mark can touch a name for a moment.
46. **The plain map without WebGL is simpler:** its convoys stand still, and marks and map modes change without a fade.

## The Soviet Union in depth

47. **The balance of the four world starts rests on 32 games each, and 64 for 1941.** Each number can be off by 6 to 8 points, so one that lies near the edge of the band could be outside it. How to check: `docs/decisions.md`, "Balance of the world".
48. **Two focuses look joined and are not.** "Move industry east" needs "A second base in the Urals", but its line runs behind "Evacuation council". Making it need the council too shifted the balance from 1941, so it stayed.
49. **Moscow falls in 104 of 128 world wars on history's path,** nearly always in 1942. An Axis that wins a third of the games has to win somewhere.

## Ideology and flags

50. **The starting support is an estimate for many countries.** Elections give a real number for some; dictatorships held none that count. `IDEOLOGY.md` says how the values were made and how far they can be off.
51. **A civil war has no front on the map.** It runs for a set time, takes half of the output and is then decided by a sum. Two sides that fight for the same provinces would need a second owner for each of them.
52. **The German flag with the Iron Cross is the war ensign of 1933 to 1935.** It was not used for the whole time until 1945. The game keeps it all along, because the flag that followed carries the party's sign.
53. **Some details of flags are guesses:** the widths of the rings in the Finnish roundel and the proportions of the cross of Slovakia. The flag of a communist Persia rests on one printed source, and nobody who reads Persian has checked the writing. A non-aligned Brazil flies the standard of its president.
54. **History can still slip.** In 1 of the last 64 games from 1936 on history's path, Germany lost its army in the west before June 1941, and never attacked the USSR. France falls about half a year late in most games, in December 1940 or January 1941.
55. **The four shares in the country panel can add up to a little less than 100,** because every place rounds them down. Otherwise a limit would seem to be reached before it is.
56. **Some flags look alike when they are small:** the Soviet ones of Estonia, Latvia, Lithuania and Finland, and those of a fascist and a democratic Japan. The name always stands next to them in the panels.

## Not checked

- The political boards with a screen reader, and in Firefox.
- Graphics cards of the middle class. Everything was looked at on one PC, with a Radeon RX 9070 GRE.
- Shots and marches on the ice of the battle map.
- Flicker of fires that is faster than about 5 times a second.
- The preset Low was not looked at for the numbers of air wings.
- The new sounds of the cockpit were made and measured by code, but nobody has listened to them.
