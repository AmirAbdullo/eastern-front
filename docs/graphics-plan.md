# PC graphics: the plan and the contract

Five people build this side by side: **A** data, **B** surface, **C** frame, **D** camera and scenery, **E** settings, pieces and proof. This file says what they agreed on. Where it and the code differ, the code of the interfaces counts. E owns this file: whoever finds a difference tells E.

[M] is measured on the PC this was planned on, [E] is an estimate. Stage 4 replaces every [E] with a measured number.

**Now (all stages are done, tag `pc-graphics-1`):** the land is worked out live from its slopes, from what grows there and from the warmth of the day, with seasons, snow, mud and shadows of mountains. Close up it has crowns, fields, drifts and crags, and the mountains of Europe have ridges and valleys of their own. The sea moves, breaks at the coasts and freezes, and rivers flow. Fronts and battles burn, with smoke and halos, and clouds pass. Rails, towns, trees, houses, factories and harbors stand on the land. The light has its own clock, with dusk and night, when towns are lit. The desktop app asks for the strong graphics card, cards are known by their names, and on automatic a guard makes the map plainer when the card is too slow. From far away the world bends like a globe. Measuring each card once with "Test again" was dropped: the guard does the same while playing. The last scoring gave 20 and 22 points and did not pass, because of criterion 3. [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) lists what is left. Section 6 says how to prove your part, 7 what to do when something does not work, 8 what is left over from phones.

## 1. Decisions

| Question | Decision | Why |
| --- | --- | --- |
| Color space | Ground in linear light, `rgba16float`. Lines and text stay sRGB | Correct light, and today's line colors survive |
| Targets | Three: `surface` (ground), `drawing` (borders, coast line, fronts, orders, names of countries), `glow` | Arrows keep their smooth edges, only fire can bloom, everything on the map can bend together |
| Color of countries | In OKLab, on the plain color of the land, before light | Shadow darkens both alike. Flat land at 10:00 is defined as light = 1 |
| Shadows | Horizons for two bearings of the sun, baked by the graphics card after the first map shows | One fetch instead of 16 |
| Detail | One texture array (normal, tone, height), the three strongest layers | Half the fetches of two arrays |
| Fine relief | Slopes of the world at 8192, plus an eroded inset of Europe | Without the inset, one texel is 5-10 px at province zoom |
| Night | A slowed clock, 24 s or more for each cycle | A game day lasts 0.09-4 s, so the true time would strobe |
| Globe | A soft bend in the composite, last stage, can be switched off | Cheap, and picking stays exact |
| Largest scale | 5 | Coordinates are in half units |
| Switches | Uniform factors, also for `detail` (`uLayers`) | Switching never stalls |

**Not built:** a real sphere, displaced mesh, camera tilt, TAA/FXAA, SSAO, several render targets at once, WebGPU, KTX2/BCn, 16384 textures, roads, merchant ships, a worker for scenery, a separate street atlas, craters, albedo pictures, raising the quality during play.

## 2. Contracts

### 2.1 Pictures

In `src/art/map/`, all grey WebP. Planes in one file are stacked.

| File | Pixels | Encoding | Texture (High) | MB with mips |
| --- | --- | --- | --- | --- |
| `slopes-{x,y}-{0,1}.webp` | 2 halves of 4096x3733 | true slope (m/m) along map x and y, companded, k = .06 | `uSlopes` rg8unorm 8192x3733 | 81 |
| `heights.webp` | 4096x1866 | `sqrt(m/9000)`, land and lakes (a lake is as high as its banks), 0 at sea | `uHeights` r8unorm | 10 |
| `biomes-{0..3}.webp` | 4096x3732, 2 planes each | weights. They add up to about 1, a quarter more or less, so **divide by the sum**. Land spills into all water | `uBiomesA`: conifer, broadleaf, fields, steppe. `uBiomesB`: scrub, sand, tundra, marsh. rgba8unorm | 81 |
| `coast-{0,1}.webp` | 2 halves of 4096x3733 | signed distance, land positive, companded, k = 24 map units | `uCoast` r8unorm 8192 | 41 |
| `depth.webp` | 2048x933 | `sqrt(depth/11000)`, lossless | `uSea` r16float: 8 bits showed square blocks in shallow seas | 5 |
| `climate.webp` | 512x932, 4 planes | mean `(M+30)/60`, swing `(amp+30)/60`, how well it turns to mud, how little snow falls | `uClimate` rgba8unorm | 1 |
| `inset-{x,y}-{0..3}.webp` | lon -11..62, lat 34..71, 2 texels per unit, 4 strips of 1642x5160 each | what erosion adds to `slopes`, companded, k = .12. 0 on plains, at sea and along the rim, so it is **added** and never mixed | `uInset` rg8unorm, 6568x5160. `uInsetArea`: where it lies | 90 |
| made in a worker | 1024² x 11 | rg normal, b tone (.5 = neutral), a height | `uDetail` rgba8 `2d-array`, with mips of its own: 0-7 in the order of the biomes, 8 rock, 9 snow, 10 town | 61 |
| made in a worker | 512² | r noise and g clouds, both spread evenly (a share x is below x), ba wave normal | `uNoise` rgba8, repeat | 1 |
| baked on the card | 4096x1866 (half pictures: 2048) | rg `sqrt(min(t,.5)/.5)`, t = true tangent of the horizon toward 285° and 345°. b sky seen. a `.5 + (h - mean)/1600` | `uHorizon` rgba8unorm | 41 |

Companded: `v = 128 + 127*s/(abs(s)+k)`. Back, with v as the byte: `t = (v-128)/127; s = k*t/(1-min(abs(t),.985))`. In shaders these are `open1` and `open2` of `companded`. They take the texture's value (0 to 1).

- **Size:** world set 7 MB or less, inset 7 MB or less. [M] The inset has 5.2 MB. The service worker leaves it out at the start and keeps it once it was used.
- **Medium:** no inset, detail 512². **Low:** slopes and coast 4096, biomes 2048, bake 2048, no detail.
- **What nobody reads is not loaded.** Slopes, detail and noise come once a layer has taken their texture. The title takes the slopes as well.
- Rows are linear in map y (`locate`). The coast comes from land and lakes of `drawing.json` after `soften` (`src/render/soften.ts`, free of PixiJS so that scripts can use it). The field pass cannot give it: outlines of provinces run out into the sea.
- Do **not** fix `readRelief()` in `grid.mjs`, because the provinces depend on it. New scripts read the nodes directly (`readSurface` in `scripts/map/paint/relief.mjs`). The encodings are in `scripts/map/paint/encode.ts`.
- **What WebP costs** (limits in `pictures.test.ts`): the distance to the coast is under 1 unit off for 99.9% of the pixels within 10 units of a coast, and nowhere more than 1.5. Slopes are .0015 off on average, and 1% of them by more than .01.
- Four provinces lie above the upper edge of the map (`narvik-5` to `-7` and `murmansk-8`), so no picture knows them.
- **Fading in:** slopes arrive after the first map shows. Whoever reads `uSlopes` multiplies the slope with `ready.slopes`, or the light jumps.
- The desktop app does not serve `.bin`, and the service worker skips it. So every picture ships as WebP.
- The depth of the sea is in `depth.webp`. The texture is called `sea` and `uSea`.

**Rails, towns and the way rivers flow** are data, not pictures.

| File | What is in it | Read with |
| --- | --- | --- |
| `data/map/rails.json` | `{ lines: [[rank, text], ...] }`. Text of `encodeLine` in `lines.ts`. Rank 1: on the shortest way between two cities of states. Rank 2: all others. 3415 lines | `loadScenery()` in `data/map/scenery.ts` |
| `data/map/places.json` | `{ places: [[x, y, size, turn], ...] }`, larger ones first. Size 0-4: from 20,000, 50,000, 150,000, 500,000 and 1.5 million people today, 5: `bigCities`. Above 3 only cities of states. Turn: degrees 0-179 along the rail or river, 0 to the right, 90 down. 5569 places | the same |
| `data/map/flows.ts` | a digit for each river of `drawing.json`, in their order: 1 the line is drawn from its mouth up, 2 it begins at a source, 3 both | `flowOf(index)` |

- **Units:** map units of the whole world. A layer takes `shapes.origin` off.
- **When they load:** `createScenery` calls `loadScenery()` at the first update of a map with a clock. The title has `when.hour` and never loads them. Each JSON file is a dynamic import of its own.
- **Which end is the source:** `regionShapes.ts` turns every river so that its first point is up the river. `River.source` is true when no other line ends there and it is not at a coast. Only such a river begins thin.
- **How A finds out:** by the heights at both ends. [M] 671 of 1156 lines differ by 25 m or more, and 91 of those (the Lena and the Ob, for example) are drawn upward. Below 25 m, an end at a coast or lake is the mouth, and otherwise the line stays as it is drawn. `drawing.json` itself must not change.

### 2.2 Modules

```ts
// src/render/gl/pictures.ts (A)
interface Pictures {
  slopes, heights, biomesA, biomesB, coast, sea, climate, detail, noise, inset: TextureSource;
  insetArea: [left, top, width, height];                     // map units of the whole world
  ready: { slopes; detail; inset };                          // 0..1, eased over 400 ms
}
// Every TextureSource stays the same object for as long as the set is there. Only what is in it and its size change.
interface PictureSet {
  pictures: Pictures;
  steps(renderer): Generator<void>;                          // what the first map needs
  change(next: Quality): void;                               // other settings: fetches, swaps in place, gives back
  later(scene, frame): boolean;                              // one small piece a frame while a map shows; true = more to do or on its way
  destroy(): void;
}
loadPictures(graphics: Quality, largest: number): Promise<PictureSet>
// src/render/gl/detail.ts, detailWorker.ts (A): the layers and the noise, from formulas. detailGlsl has detailOf(...), DETAIL_ACROSS = 160
// src/render/gl/pictureWorker.ts: fetches and cuts them. The page does the same with the same `cut` when it has no worker

// src/render/gl/frame.ts (C)
interface FrameInfo {
  renderer; now; passed;                                     // ms
  still: boolean;                                            // nothing moves by itself, fades are done at once
  time: number | null;                                       // seconds, null when still
  sky: Sky; graphics: Quality; timing: Timing;
  resolution;                                                // pixels of the canvas per CSS pixel
  pixel;                                                     // map units per CSS pixel            -> uPixel
  surfaceTexel; drawingTexel; glowTexel;                     // map units per pixel of the target  -> uTexel
  area: { left, top, width, height };                        // what the targets show, map units of this map. Larger than the view while bent
}
interface Change { more: boolean; drawing: boolean }
interface MapLayer {
  surface?, drawing?, glow?, flames?: Container;             // map units. glow: only the light around fires. flames: sharp, over the ground
  screen?, top?: Container;                                  // CSS pixels; top is above all names
  update(scene, frame): Change;
  destroy(): void;
}
createFrame(renderer, quality): Frame    // surface, drawing, glow, screen, look, setQuality, fit, begin, end, times, warmUp, destroy

// src/render/gl/targets.ts (C), used from stage 1
GLOW_SHARE = 1/4
createTarget(target: Target, { width, height }, quality): RenderTexture     // real pixels

// src/render/gl/view.ts (C): what the layers of one map share
WHOLE; f32(value); vec(...values); rgbOf('#rrggbb');
meshOf(geometry, program, resources): MapMesh
interface Spot { target: Target; shared: { view, sky }; lines }   // hand `shared` to every program. lines: twins with fewer triangles for far away
strokeOf(spot, geometry, color, alpha, { width, least?, soft?, sized?, glProgram? }): { mesh, uniforms }
flatOf(spot, geometry, color, alpha): MapMesh
interface Basis {
  shapes; surface: Spot; drawing: Spot; glow: Spot;
  coasts; land: Geometry; lakes: Geometry | null;
  onLand(spot): [inside: Container, mask];                   // add both to the same parent
  offLakes(): MapMesh[];                                     // takes lines off the lakes, by erasing
  update(frame); destroy();
}
createBasis(shapes, sky): Generator<Step, Basis>
discard(parts, basis, others?)                               // destroys a layer but not the shapes of the basis

// src/render/gl/post.ts (C): halos and clouds in one picture of 1/8 of the size, halo in rgb, cover of clouds in alpha
createAir(renderer, sky): Air
// src/render/gl/fire.ts (C): fires along fronts and in battles, smoke, and the lights of towns at night
createFire(basis, made, pictures): MapLayer
// src/render/gl/streams.ts (B): how wide each river is where it begins and ends. `packed` puts both into aValue
// src/render/gl/{sceneryAtlas,towns,nearby}.ts (D): where each picture lies in scenery.webp; ground plans and houses; what is near a spot, so that no tree stands on a rail

// src/render/gl/geometry.ts (C)
interface Line { points; value?; closed?; grows? }           // grows: aShare runs from 0 (first point) to 1 (last). Else it is 1

// src/render/gl/worldMap.ts (C)
GlMap.setQuality(next: Quality): void
GlMap.times(): ReadonlyMap<Pass, number>                     // ms of the card, for the guard (E5). Empty without a timer
GlMap.isLoading(): boolean                                   // pictures were on their way in the last frame: the guard does not judge that

// src/render/gl/relief.ts (B)
interface Relief { source: TextureSource /* tiny until baked, then it grows */; ready: number; step(frame): boolean; destroy() }
createRelief(renderer, pictures): Relief                     // step bakes one strip of 16

// src/render/gl/sky.ts (C)
interface Sky { group: UniformGroup; day: number /* = uDay */; update(when, frame, middle) }   // middle of the view, share of the world's width
createSky(): Sky

// src/render/gl/steps.ts, ahead.ts, triangles.ts, triangleWorker.ts (C): how a map is made without holding up the page
type Step = void | 'wait' | 'enough';                         // go on; nothing to do yet; enough for this frame
together(...works); arrival(promise); oneByOne(steps); lazily(items, make); finish(steps)
learn(gl, programs): Generator<Step>                         // the card compiles all programs at once, ahead of the first picture

// src/render/gl/timing.ts (C)
type Pass = 'field' | 'surface' | 'glow' | 'drawing' | 'composite' | 'screen';
interface Timing { measure(pass, draw); read(): ReadonlyMap<Pass, number>; destroy() }
interface FrameTiming extends Timing { begin(); end() }      // only the frame calls these

// src/render/gl/ground.ts (B), src/render/gl/scenery.ts (D)
groundShapes(basis): Generator<Step, GroundShapes>           // can begin before the pictures are there
createGround(basis, made, pictures, relief): Generator<Step, MapLayer>
createScenery(basis, pictures): Generator<void, MapLayer>

// src/render/when.ts (E), WorldScene.when
interface When {
  day;                                                       // day of the year from 1, with fraction
  days;                                                      // since the campaign began, with fraction
  running: boolean;
  hour?;                                                     // light stands still at this hour: 16.5 on the title
}
whenOf(world, tick, part = 0, running = false): When

// src/render/lod.ts (D)
share(what: LodName, scale): number                          // 0..1

// data/map/climate.ts (A)
climateAt(lon, lat, meters, day): { degrees, snow, mud }
climateGlsl                                                  // degreesAt, snowOn, mudOn

// src/render/viewport.ts (D)
interface Viewport {                                         // the new parts of it
  step(now): boolean;                                        // first of all in each frame. True = still on its way
  wake();                                                    // somebody begins to steer
  toScreen(point): Point;
  pan(dx, dy, at?);                                          // with a spot, what lies under the hand stays under it, on the globe as well
  center(on, at?);                                           // shows a point at a spot of the screen
}
interface ViewportWork { steering?(): Point; rested?() }     // -1, 0 or 1 to the right and down; the camera came to rest
interface Rect { x; y; width; height; cover?; most?; globe? } // most: the largest scale, 5 on the campaign map, else 2.5

// src/render/camera.ts (D, stage 4)
interface Camera { scale; x; y; bend /* 1/px, 0 = flat */; mid: Point; rim /* 0..1, how much of the haze */ }
FLAT                                                         // bend, mid and rim of a camera that never bends (battles, title, tests)
interface Globe { bend; radius; height; flat }               // `globe` in data/graphics.json. MapStage.globe() has it only while it applies
toMap(camera, at); toScreen(camera, point)                   // with the bend. `scale * x + camera.x` is only right on the flat picture
flatten(camera, at): Point                                   // where a spot of the screen would be if the map was flat
beside(camera, point, thing): Point                          // for picking what keeps its size on the screen, like counters
holdAt(point, at, ...); holdFlat(point, at, ...)             // the same point at a spot of the screen, or of the flat picture
```

**Making a map without a stall.** `programs()` in `worldMap.ts` names every program that the first picture needs. Whoever adds one puts it in that list, or the card compiles it in the middle of the first frame. `earcut` cuts the triangles in the worker: it comes with PixiJS and is imported directly. Lines of the world map are only put together when somebody asks for them, so never copy a `WorldShapes` with `{ ...shapes }`: that asks for all.

**Shaders** (`src/render/gl/shaders/`). `common.ts` has the parts that programs put together: `view` (`uMap`, `uOrigin`, `uPixel`, `uTexel`), `scales` (only the last two), `sky`, `colorSpace` (`toLinear`, `toSrgb`, `toOklab`, `fromOklab`), `companded`, `place`. Then `field`, `land`, `water`, `river`, `relief` (B), `ribbon`, `post`, `fire` (C), `scenery` (D). `woodland` in `land.ts` says how dense a wood is at a spot: the land and the trees both ask it, so that trees stand exactly on dark ground. PixiJS skips uniforms and textures that a program does not name, so everybody gets the whole `view` and `sky` groups.

**sRGB or linear light** is decided in one place, `LINEAR` in `common.ts`. It is `true` since stage 1.

- **`surface`:** every program ends with `outColor = ground(lit, alpha)`, with `lit` in linear light. Whoever still has a color of the screen writes `ground(toLinear(color), alpha)`.
- **`drawing`:** colors of the screen, as they are.
- **`glow`:** colors of the screen, added. The first step of the air turns them into linear light, and they go under `drawing`. Only what is softened afterwards belongs there. What has edges goes to `flames`.
- **No hidden work:** the sea stops early under land, and the land under all provinces (`uUnder`) stops where a province or country covers it. [M] That took .4 ms of 2.6 off the card and changed no picture. It only works because `land.ts` and `water.ts` never call `texture()`, which needs its neighbors: always `textureLod` with `levelIn`.
- **Ribbons and plain areas:** `ribbonProgram(target)` and `flatProgram(target)` have a variant for each. `strokeOf` and `flatOf` pick it by the spot. `color` is always one of the screen.

**Formats of the targets.** `surface` as the setting says. `drawing` is `bgra8unorm` with 4 samples. `glow` is `rgba16float` without, and `bgra8unorm` when `surface` is not `rgba16float` (Low). **Trap:** never `rgba8unorm` with `antialias`. PixiJS 8.24 hands WebGL a format without a size, and the target stays empty. [M] All formats of `createTarget` were drawn into on the RX 9070 GRE, with a mask, blending and `erase`: complete, without an error.

`sky` holds: `uDay uPhase uHome uNight uSun(vec3) uSunTan uBearing(0..1) uSunColor uSkyColor uFlow(vec4) uFlow2(vec4) uWind(vec4) uTime uShadows uWater uClouds`. What each means is in `gl/sky.ts`.

**`uPixel` and `uTexel`.** `uPixel` is map units per CSS pixel: least widths, dashes, stripes, bands, fades. `uTexel` is map units per pixel of the target: only for soft edges of one pixel. All sizes given to the ribbon program are CSS pixels. Never multiply them with the resolution.

**Order of a frame:** `begin` → `pictures.later`, `relief.step` → layers' `update` (ground makes owners and field in there, only on change) → `end`: `surface` → `glow` and air → `drawing` (only when the camera moved or a layer said `drawing: true`) → composite → `flames` → `screen` at native pixels. From the bottom up:

| Container | Layers |
| --- | --- |
| `surface` | ground, scenery |
| `drawing` | ground (borders, sectors, fronts, marks, coast line), scenery, names of countries and seas, orders |
| `glow`, `flames` | fire |
| `screen` | counters, names of places, state of battles (`top`), numbers of armies (`top`) |

Updates run in the order ground, scenery, orders, names, counters, because names keep clear of the numbers of armies.

**The canvas** has `antialias: false`, but keeps `stencil: true`: PixiJS complains without it, although nothing uses it. Both map targets bring their own stencil, because each has its own mask of the land.

**Lines and lakes.** The coast line is in `drawing`, over the ends of the borders: it stays sharp at every quality and covers the steps of the mask in both targets. Lines must not cross lakes. The lakes cannot be holes in the mask (Lake Huron and Georgian Bay touch after `soften`, and the triangles break), and PixiJS cannot nest inverse masks. So `offLakes()` erases the lines there again, with plain areas and `blendMode = 'erase'`. What shows in the hole is the living water of `surface`, so `drawing` can be kept while the sea moves.

**`drawing: true`** costs a repaint. `orders.ts` compares the marches and says it only when something about them is new. The wedges on them run only while the clock of the campaign does, so nothing is painted again on pause.

**Sizes stop to grow close up,** or lines and pieces cover the land at scale 5: lines at 2.2 (`WIDEST` in `ground.ts`, and orders), and pieces at 1.9 (`LARGE` in `worldView.ts`, which clicks follow as well). Fires and smoke have limits of their own in `fire.ts`. New things in `drawing` and `glow` do the same.

**Order of the callbacks:** `clock.ts` asks for its next frame before it tells the map that time has moved. The other way around, the map was drawn only in every second frame when nothing but time moved (tried in stage 1). So marches show the time of the frame before.

**Timing:** `measure` may be called more than once for a pass in one frame, and the times are added up. Outside of a frame, while a map is prepared, it only draws.

**Uploads:** a `TextureSource` without a resource (PixiJS then allocates all levels), then `texSubImage2D/3D` in pieces of 2 MB or less, `UNPACK_ALIGNMENT` 1, `updateMipmaps()` once. `autoGarbageCollect` stays false, its default.

**After the graphics card was lost,** everything is destroyed and made again: levels, layers, frame, relief, renderer, pictures. Nothing may keep a texture outside of these. `mapStage.ts` ends its listener for the settings as well.

### 2.3 Climate

Constants, the function and the GLSL text come from the same numbers in `data/map/climate.ts`.

```ts
C: along the westerlies, 0.5° grid, two rounds: land C += (1-C)*dx/1500 km (x3 above 1200 m); sea C -= C*dx/300 km; blur twice, radius 4 cells
W = ss(-60,-10,lon)*(1-ss(0,40,lon))*ss(38,50,lat)
E = .6*max(ss(90,120,lon)*ss(25,40,lat)*(1-ss(140,150,lon)), ss(-115,-100,lon)*(1-ss(-80,-65,lon))*ss(38,48,lat))
M = 27.5 - .0073*lat² + 4W - 7E;   amp = lat*(.10+.26C) + 4E      // south of the equator the swing is negative
mud  = (fields+steppe+marsh) * max(ss(.3,.6,C), 1-ss(3,6,M))
thin = (scrub+sand+steppe) * ss(2500,3500,h)                      // Tibet is dry, not white
```
```glsl
float T = M - .0065*h - amp*cos(6.28318*(uDay-28.)/365.);
float snow = smoothstep(1.5,-3., T + (n60-.5)*4. + (n9-.5)*2. - north*1.5) * (1.-.45*conifer) * (1.-.75*thin);
float mudNow = mud * exp(-pow((T-4.)/3.2, 2.)) * (1.-snow);       // at most .7 of the color
```

**Since stage 2** `climate.ts` counts where this text differs. It knows a warm coast up to Murmansk and cold plains at the lower Danube, and its grid of C has a cell for every 3°. Snow without noise is `1 - ss(-3, 1.5, T)`, because `smoothstep` with its edges turned around is not defined in GLSL.

`ss` is smoothstep. `climateAt` has no picture to read, so the coarse grid of C ships in the code. `uDay` comes from the sky, not from `when.day` (see reduced motion in 2.5). `climateAt` is for tests and `liesInSnow` (snow > .5 without noise). Computed before the fixes for Tibet, North America and Leningrad [M]:

| Place | Snow > .5 | Autumn mud > .5 |
| --- | --- | --- |
| Leningrad | 13 Nov - 15 Apr | none (fixed by `1-ss(3,6,M)`) |
| Moscow | 19 Nov - 9 Apr | 19 Oct - 8 Nov |
| Minsk | 30 Nov - 29 Mar | 28 Oct - 16 Nov |
| Kiev | 7 Dec - 22 Mar | 6 - 27 Nov |
| Stalingrad | 16 Dec - 13 Mar | 12 Nov - 4 Dec |
| Warsaw | 21 Dec - 8 Mar | 11 Nov - 3 Dec |
| Berlin, Vienna | patches in January | - |
| London, Paris, Rome, Cairo | never | - |

`season.test.ts` expects no snow at Moscow on 2 April. Change that date to 20 April. All this is look only: no text may suggest that weather changes the rules.

### 2.4 Land (B)

The idea in short. `land.ts` differs in what the list below says.

```glsl
vec2 s = mix(open2(texture(uSlopes,uv).rg,.06), open2(texture(uInset,iuv).rg,.06), inInset*uInsetReady);
float hTan = .5*pow(mix(R.r,R.g,uBearing),2.) * uRelief;       // R = uHorizon; the same exaggeration as the normal
vec3 n = normalize(vec3(-s*uRelief + bump*near, 1.));
// base = weights * uPalette (north, tropics, south by latitude), rock by slope, tone of the detail, mud, snow
vec3 L = toOklab(base); float k = mix(uInside,uEdge,edge)*mix(1.,.65,snow*(1.-edge));
L.x += (land.x-L.x)*k*uPull;  L.yz = mix(L.yz, land.yz, k);    // uCountries: rgba32float, already OKLab
base = fromOklab(L);
float sun = max(dot(n,uSun),0.)/uSun.z * mix(1., smoothstep(-.12,.12,uSunTan-hTan), .45*uShadows);
color = vec4(base*(uSunColor*sun + uSkyColor*mix(.55,1.,R.b)), 1.); // flat, open, 10:00 = exactly base
```

- The inset is not mixed in as above but added: `rise += open2(textureLod(uInset, …), .12) * finer`. Where it is, there is less noise of gullies, and the shadows of the coarse horizons are a third weaker.
- `uReady` is how far slopes, relief, detail and inset have faded in. `uLayers` is how many kinds of ground are mixed, and `uTrees` how many single trees stand there: under them the crowns in the ground are weaker, and along borders its floor is dark.
- `uRelief` is the exaggeration of mountains, `uHorizon` the baked picture.
- **Seasons go by warmth, not by date:** `turning` in `data/mapLook.ts` says at how many degrees things grow, ripen and lose their leaves, and `early` that spring turns green sooner. `seasonAt` there and `seasonsAt` in the shader do the same, so there is no `uPalette`.
- **The country lives along its borders and coasts,** as on old atlases: a strong band, and a wide soft one behind it. Inside, land has the color of its season, moved a little toward its country. Red gives way to young green, or both would be mud, and blue does not, or it would be a lagoon.
- Slopes count as `slope ** .7`, or the Alps would be a wall and hills nothing. Shadows reach 1.6 times as far as in life.
- `uInside`, `uEdge`, `uPull`, `uRelief` and the width of the edge come from `zooms` in `data/mapLook.ts`: five zooms (scale .16, .3, .5, .8 and 3), mixed over log(scale). `state` comes on top of `inside` along borders of states, `edgePull` is `pull` along the edge, `keep` is how much of its own color the land keeps, and `common` how much of the green that all land shares stays. The shader gets `uTint` = inside, pull, keep, common, `uEdge` = edge, state, and `uWash` = reach, wash, line.
- **Trap in these numbers:** `state` has to stay well below `edge`: at .56-.7 it was as strong as the front (criterion 1).
- **Owners and field:** red of the owners' picture is the owner, green and blue the number of the state. Red of the field is how near the border is, green the heat of the front. `uDistance` has the way to the next country and to the next state for the soft bands.
- Colors of countries: `mapColors`, or else the middle of `land` and `color` in `data/look.ts`. All neighbors are 8 or more apart (OKLab x100), with a test in `data/mapLook.test.ts`.
- **Detail:** `detailOf` in `gl/detail.ts` replaces the two periods planned here. It needs `uDetail` and `uNoise`, and says itself how it fades.
- **Front:** `field.g` darkens a scorched band: `lit *= 1 - mix(.42, .46, white) * heat²`. No embers in the ground: the fire is in `glow` and `flames`.
- **Occupied land:** soft stripes 4 px wide every 13 px, and a little darker, so nobody has to tell red from green: `occupied` in `data/mapLook.ts`. **Outside the war:** chroma x .55, L -4.

**How often a point shows the hue of its owner** [M in stage 2, not again since], in % of 4000-9000 points without lines, 15 January / April / July / October:

| View | Owner's hue |
| --- | --- |
| Smolensk .8 | 92 / 95 / 96 / 95 |
| North Sea 2 | 94 / 99 / 97 / 95 |
| Balkans 1.6 | 90 / 89 / 92 / 89 |
| Western Europe .8 | 84 / 85 / 88 / 85 |
| Kharkov 3 | 79 / 94 / 93 / 94 |
| Alps 2 | 93 / 82 / 87 / 79 |
| Alps 3 | 92 / 72 / 83 / 77 |

Since stage 3 the inside of a large country shows its season on purpose, so points deep inside say less. Bands, lines and names carry it there.

### 2.5 Water, rivers, sky, composite

- **Sea (B):** a ramp of 64x2 (rgba8unorm-srgb) from `seaStops`, indexed by `uSea`. The second row is the sea of the tropics (`sea.tropics`), and `sea.north` is mixed in toward the poles. The pale stop shows only within 4 units of the coast. Four sheets of waves in two sizes: `waves` in `data/mapLook.ts` says how far each reaches (`across`), where it goes and how fast. C turns that into `uFlow` and `uFlow2`, and the shader turns the place first (`waves.turn`, so that no two sheets line up) and then reads the picture at `place / across - uFlow.xy`. `clouds` and `uWind` work the same way. B owns the numbers. Each size is faded out before its period is under 8 px. Fresnel, glint (3% of the pixels at most at front zoom, none at world). Foam: two broken lines from `uCoast`, from scale .4. Ice by `sea.freezes` (shallow water first, the deep much later) and `sea.open` (where a warm current keeps it open).
- **Rivers (B):** a program of their own on the ribbon geometry, width by rank, tapering from the first of its two widths to the second, moving waves, glint only toward the sun, ice from `river.freezes` on. All of them `grow`, and aValue holds two widths, for the beginning and the end (`gl/streams.ts`).
- **Clock of the light (C):** `phase += Δdays / N`, N the smallest of 1, 2, 4, 8, 16... that gives 24 s or more for each cycle. Holds on pause, starts at 10:00, stands at `when.hour` if there is one. Azimuth 285-345°, height 24-50°, never from the south. Sun and sky together are white on flat land at every hour: night and dusk only come in the composite, by `daylight` in `common.ts`. The light can begin at 10:00 wherever the player is, because `uHome` is the longitude of that clock. Night `vec3(.52,.62,.86)` is the darkest, dusk `vec3(1.06,.93,.82)`, the line between day and night runs by longitude.
- **Composite (C):** surface x shadow of clouds (14% at most) x night + bloom → 12% less color at night → soft shoulder above .8, hue kept → sRGB → `drawing` over it → fire → vignette .18 of the light → fixed dither of 1/255. Fire gives pale ground its hue (`inFire`), because added to snow it was only white. `uPost` turns night, fire and vignette off. A light that stands still (`when.hour`) stays when `post` is off. No grain. `texelFetch` when flat and at scale 1, sharpening with five taps below 1.
- **Air (C):** halos of fronts, battles and towns at night, in a picture of 1/8 of the size, with the clouds in its alpha. Not drawn while there is nothing in the air.
- **Reduced motion:** waves, clouds, flicker and wind stand still, the light stays at 10:00, the season steps twice a month, the camera jumps. C does that step in `uDay`. Everybody else reads `uDay` or `frame.sky.day`.

### 2.6 Zoom and bend (D)

`rim = w = 1 - smoothstep(1, 1.9, scale/least)` and `bend = w * globe.bend / R`, R = 1.25 x half the diagonal. World campaigns only, and 0 when `post` is off, on the 2D map, and until the first WebGL picture shows: `MapStage.globe()` decides that. Flat distance `ρ = asin(r*bend)/bend`, distance on the screen `r = sin(ρ*bend)/bend`, with the same formula in `camera.ts` and in the composite. No spot of the view is beyond a sine of .8. Points outside of it can be, so from .9 on `camera.ts` goes straight on, and every point has a spot and the way back. `zoomAt` takes the map point with the old bend and places it with the new one. A bend is not a motion: with reduced motion it is there too, and stands still.

- **Numbers:** `globe` in `data/graphics.json`. `"bend": 0` leaves the world flat with only the haze, the simpler version of section 7. Colors and widths of the haze are `haze` in `data/mapLook.ts`.
- **Least scale:** .97 x the one that covers the height, and never so small that the bent world is narrower than the view. It was planned as .92, but then the haze took a tenth of the height, and at 1080p the scale fell under `DOTS_ONLY` (.13), so that all small models became dots.
- **Targets:** while bent, all of them show a sheet that is 1.16x wider and higher than the canvas (`Sizes.sheet` in `gl/frame.ts`). They grow as soon as there is a bend, and shrink when the map was flat and at rest for a second, not at 2.1 x least scale: so no zoom makes them twice.
- **Sharpness:** the composite reads `surface` and `drawing` with Catmull-Rom (five looks) while bent, and with `texelFetch` when flat.
- **What is drawn after the composite bends by itself:** `flames` in their vertex shader (`onGlobe`), `screen` by `toScreen`. Counters and names keep their size and stay upright.
- **Not bent:** who has room beside whom is still worked out on the flat map. In the corners counters stand closer together than that allows for.

**What shows when** is the table in `src/render/lod.ts`. D owns the table, and each owner puts it in place of the numbers in their own files: B in `ground.ts`, E in `names.ts`, `armies.ts`, `orders.ts` and `overview.ts` (scale; a fade is a smoothstep between two scales):

| Layer | Name | Range |
| --- | --- | --- |
| borders of states | `stateBorders` | .16-.42 |
| borders of provinces | `provinceBorders` | .30-.60, and 14-42 px of the province |
| rivers | `rivers` | .35-.9 of width x scale |
| sea lanes | `lanes` | .2-.7 |
| rails: main, others, ties | `mainRails`, `rails`, `ties` | .5-.85, .9-1.2, 2.0-2.6 |
| ground plans of towns, houses | `footprints`, `houses` | .55-.85, 1.6-2.4 |
| names of towns | `mainTowns`, `towns` | from .95, from 1.35 |
| crowns and furrows in the land | `detail` | .48-1.67, crowns down to 35% under trees |
| trees: groups, single ones, young ones, shadows | `trees`, `singleTrees`, `youngTrees`, `treeShadows` | 1.3-1.8, 1.4-2.2, 2.6-4, 1.9-2.7 |
| factories, harbors | `industry` | 1.3-1.9 |
| small counters, large ones | `closeUp` in `armies.ts` | change over in 200 ms at .46, never half of both at rest |
| names of cities | `cityNames` | one after the other, .4-.65 |
| base of counters, formations | `counterBase`, `formations` | out, in at 1.6-2.2 |

`FAR` = .46 stays, because the panel depends on it.

**Trees and houses:** one instanced draw each, and one more for their shadows. Trees stand on a grid that snaps to the view, 6 units wide for groups and 3 and 1.5 for what comes closer up. `trees` in the settings chooses how many of these grids there are and how dense. PixiJS hands `geometry.instanceCount` on, so `gl_InstanceID` gives position, kind and size, and the vertex shader reads biomes and coast and drops empty cells. Rows run from north to south, so they overlap correctly.

### 2.7 Settings (E)

```ts
// src/render/graphics.ts, numbers in data/graphics.json
interface Quality {                                          // not "Graphics": that is a class of PixiJS
  scale: number; mostPixels: number; format: 'rgba16float' | 'rgba8unorm-srgb'; msaa: 0|4; detail: 0|2|3;
  pictures: 'half'|'full'; inset: boolean; shadows: boolean; water: boolean; clouds: boolean; post: boolean;
  trees: 0|.5|1|1.5; formations: boolean; bakery: number /* pixels */; idle: number; fps: 0|30|60|120;
}
graphics(): Quality;   picked(): { preset, own };   found(): { card, preset };
setPreset(preset | 'auto');                                   // keeps the limit of frames   setPart(key, value);
whenGraphicsChange(listener: (next: Quality) => void): () => void;   // returns what ends it
foundCard(name, pixels);                                     // the map says it before it asks for graphics()
presetFor(name, pixels): Preset;   plainName(name);          // the table below, and the part of the name that people know
inUse(): Preset;   isLowered();                              // the preset that counts now, and whether stepDown() was needed
sharpness(pixelsOfTheWindow): number;   setSharpness(share); // the slider for the resolution: min(scale, sqrt(mostPixels / pixels))
stepDown(): boolean;                                         // one preset lower until the page closes or the player picks. False = nothing lower
ease(): boolean;                                             // for the guard: the next small step down, and after those stepDown(). Lasts as long
isEased(); hasLower();                                       // whether small steps were taken; whether there is a lower preset

// src/render/guard.ts, numbers in data/guard.json. No clock of its own: mapStage.ts hands it every picture
createGuard(): { open(now); settle(now); saw(seen: Seen, times): boolean }   // true = too slow for a while
// stored as eastern-front.graphics. E adds gpu, found, ms and pixels when it starts to measure
{ v: 1, preset: 'auto'|'low'|'medium'|'high'|'ultra', own: Partial<Quality> }
```

| | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| scale of the surface, most pixels | .75, 1.4 M | 1, 2.1 M | 1, 3.7 M | 1, 8.3 M |
| format, MSAA of the surface | rgba8unorm-srgb, 0 | rgba16float, 0 | rgba16float, 4 | rgba16float, 4 |
| layers of detail, pictures, inset | 0, half, no | 2, full, no | 3, full, yes | 3, full, yes |
| shadows, water, clouds, post | off | on | on | on |
| trees, formations | 0, no | .5, yes | 1, yes | 1.5, yes |
| bakery, idle fps | 20 M, 20 | 20 M, 30 | 40 M, 30 | 60 M, 60 |

`graphics()` returns the same frozen object until something changes, so `!==` is enough to notice it.

**The way of a change:** `graphics.ts` → `mapStage.ts` → `GlMap.setQuality(next)` → frame, pictures and bakery. Layers see it in `frame.graphics` at their next update. The simplest way is built and works. What is still to come:

| Setting | Needs | Who, where |
| --- | --- | --- |
| `scale`, `mostPixels`, `format`, `msaa` | new targets | C, next `frame.fit` (works) |
| `detail` | a uniform, `uLayers` | B, `ground.ts` (works) |
| `detail`, `pictures`, `inset` | other pictures in the same `TextureSource` | A, `PictureSet.change` (`pictures` works) |
| `shadows`, `water`, `clouds` | uniforms | C, `sky.update` (works) |
| `post` | uniform of the composite; bend 0 | C (glow and vignette work); D for the bend |
| `trees` | number of instances | D, reads `frame.graphics` |
| `formations` | other counters | E, reads `frame.graphics` |
| `bakery` | a number | C, `bakery.setMost` (works, and hands it on to `models/sprites.ts`) |
| `idle`, `fps` | frames left out | C, `mapStage.ts`: says "more to do" and does not draw (works) |

**Not in `Quality`:** edge scrolling is `scrollsAtEdge()` in `src/screens/steering.ts` (the switch is there, D reads it). Motion (system, reduced, full) is in `src/render/motion.ts` with a key of its own, and `reducedMotion()` stays as it is for everybody else. Styles never ask the computer themselves: they use `:where([data-motion='full'])` and `:where([data-motion='reduced'])`. `whenMotionChanges()` tells who has to draw once more: `mapStage.ts` for every map, and `battle.ts` for the diorama.

**Every setting in the menu does what it says.** The menu is `src/screens/graphicsSettings.ts`. Its note "soon" is gone since stage 4, because nothing needed it any more. `water` takes away waves, foam and glint, and `post` night, halos and the dark corners.

- `drawing` always has MSAA 4. Without MSAA in `surface`, the coast line is at least 1.6 px wide. Snow, mud and the color of the depth stay on in Low.
- **Water off:** no waves, foam or glint. Ice stays, because it says what season it is. **Post off:** no bloom, night, vignette or bend.
- **By name of the card** (`WEBGL_debug_renderer_info`, in `presetFor`): UHD, HD Graphics, Vega with "Graphics" behind it, `Radeon(TM) Graphics`, MX, Adreno, Mali → Low. GTX 9x0/10x0/16x0, RX 400-5600, RX Vega, Arc A, Apple M → High. The better ones that share their memory with the processor (Iris, Radeon 680M to 890M, `Arc(TM) Graphics`, Arc 140V) → Medium. RTX, RX 5700 and newer, Arc B → Ultra (High above 5 M pixels). Unknown → Medium.
- **Measured once (dropped, not built)** for each card, size and version, on the first map of a campaign, never on the title: three cameras at High, then the best preset with `ms * [.25,.55,1,1.4] <= 9`. Moves the guess by one step at most.
- **Guard** (`src/render/guard.ts`, done), acts only in Auto: after two bad windows of 3 s it calls `ease()`: sharpness .85, .75, MSAA off, then one preset down each time. If the card is more than 2.5 times too slow, whole presets go first, or it would show a slide show for a minute.
  - **Bad** means that the card takes over 15 ms, as the median of a window, and is busy for a third of the time or more. Below that it has clocked down, and something else is slow. Without a timer: p75 of the interval over 21 ms, while p75 of our own draw is under 8 ms and the processor is free for half of the interval. Own draw alone is not enough, because the ticks of the campaign run before it.
  - **Fewer pictures, more time:** with a limit of 30 both limits are twice as high. The same where the screen makes it fewer than the limit (60 on a screen with 75 Hz gives 37).
  - **What does not count:** the first 8 s of a map, 5 s after any change, a gap over 1 s (hidden tab), a window that is not in front, or loading, frames of a map at rest, and the first 48 frames (3 s at most) after a rest. So with reduced motion it only judges while the clock runs.
  - **Never up again** while the page is open, as section 1 says. So it cannot go back and forth. A pick in the menu, also of a single part, forgets all steps.
  - **The steps** .85 and .75 are shares of what the preset gives, of `scale` and (squared) of `mostPixels`, or nothing would happen on large screens. They stay when the preset goes down, because "medium" in full costs as much as a "high" without them [E]. A resolution that the player set is left alone, and a step that changes nothing is skipped.
  - **With a chosen preset** nothing changes. The player gets one piece of news for each session, if there is a lower preset.
  - **Known gap:** without a timer, a screen or browser that only shows 30 pictures a second (30 Hz, or saving power) looks like a slow card. With the timer it can happen as well, when such a screen lets the card clock down to over 15 ms for a picture: a card that really is too slow gives the same numbers.
- **Menu:** a section "Graphics" before Sound: presets, the card that was found, switches for shadows, water, clouds and post-processing, a slider for the resolution, frame limit. The line below the presets says when the guard or a lost card has changed something. Without WebGL it says so and hides the rest. Edge scrolling and motion are under "Screen", because they work without the card as well. `node scripts/look/settings.mjs <url> <outdir>` tries all of it with the keyboard.

## 3. Who does what

Every file has exactly one owner. Wishes go to the owner, as a patch if you like. What is in no row, nobody touches.

| Owner | Files |
| --- | --- |
| **A** | `src/art/map/*`, `scripts/map/paint/*`, `scripts/map/{flows,rails,climate,fetch}.mjs`, `scripts/map/{railways,rails.test}.ts`, `data/map/{index,flows,scenery,climate,climate.test}.ts`, `data/map/{rails,places}.json`, `src/render/gl/{pictures,pictureWorker,detail,detail.test,detailWorker}.ts`, `src/render/{soften,soften.test}.ts`, `src/render/battle/{season,season.test}.ts` (tests of the pictures: `scripts/map/paint/pictures.test.ts`), `docs/map.md` |
| **B** | `src/render/gl/{ground,relief,streams,streams.test}.ts`, `src/render/gl/shaders/{field,land,water,river,relief}.ts`, `data/{mapLook,mapLook.test,look,look.test}.ts` |
| **C** | `src/render/gl/{fire,fire.test,frame,targets,view,post,sky,sky.test,timing,worldMap,geometry,geometry.test,pool,steps,steps.test,ahead,triangles,triangleWorker}.ts`, `src/render/outline.ts`, `src/render/gl/shaders/{common,ribbon,post,fire}.ts`, `src/render/{mapStage,mapStage.test}.ts`, `desktop/main.js` |
| **D** | `src/render/{camera,camera.test,viewport,viewport.test,input,input.test,lod,lod.test,regionShapes}.ts`, `src/screens/{campaign,battle,titleMap,clock}.ts`, `src/render/battle/rig.ts`, `src/render/gl/{scenery,sceneryAtlas,towns,towns.test,nearby,nearby.test}.ts`, `src/render/gl/shaders/scenery.ts`, `scripts/art/scenery.mjs`, `src/art/scenery.webp` |
| **E** | `src/render/{graphics,graphics.test,guard,guard.test,when,when.test,worldView,worldView.test,motion,motion.test,layer,stands,stands.test,overview,pieces,plans,plans.test,mover,mover.test,formations,formations.test,trace,toasts}.ts`, `src/render/gl/{armies,names,names.test,labels,orders,orders.test,arrows,bakery,bakery.test}.ts`, `src/render/models/sprites.ts`, `src/screens/{settings,graphicsSettings,steering,title,help}.ts`, `src/styles/*`, `src/art/title-map.webp`, `data/{graphics,textEnglish}.json`, `index.html`, `vite.config.ts`, `scripts/look/*`, `README.md`, `STYLE.md`, `NEXT_STEPS.md`, `docs/*` except `map.md` |

### A. Data
**Order:** (1) slopes, heights, depth, coast, loader; the painted pictures stay; (2) biomes, and `flows.ts`; (3) climate; (4) detail and noise, normals from a height field, no painted light; (5) rails and places (junctions closer than 8 units are merged, 7.5 where that would close a line; a list of places without rails); (6) erosion and the inset of Europe (receiver chosen at random by slope, against a grid pattern on plains).
**Done when:**
- decode(encode(x)): error of slopes under .01 up to .3 for the encoding alone; sign of the coast right in the middle of every province on the map; its error under 1 unit within 10 units for 99.9% of the pixels, and under 1.5 for all
- climate within 12 days of the table for the places above
- every end of a rail within 1 unit of a town or junction, none in water
- Volga, Dnieper, Don, Lena, Ob, Rhine and Danube flow to their mouths (test)
- sizes hold; `git diff` empty for `provinces.json`, `battles.json`, `drawing.json`, `provinces.ts`, `regions.ts`
- no upload step over 8 ms
- `fill` copies with `copyToTexture`, which works only for flat textures: the `2d-array` of `detail` needs a way of its own

### B. Surface
**Order:** (1) OKLab, `mapColors`, ramp of the sea (needs `uSea` of A1), halo gone: works with the painted land and fixes the largest fault; (2) live light on slopes, with the base color from the biomes of A2; nothing reads the painted pictures any more, and then A deletes them; (3) shadows; (4) palette by date, snow, mud; (5) water, foam, rivers; (6) detail, after which A deletes the old tiles; (7) front band, stripes. `color` in `look.ts` stays because of its test for contrast.
**Done when:** flat land at 10:00 equals the palette within 2 of 255; all neighbors on the map 8 or more apart; no inverted relief at any phase; no cut at `uPixel` 1 or at the edge of the inset; time within the table in section 4.

### C. Frame
**Order:** (1) one commit: targets, composite with the same look, `LINEAR = true`, `erase` in `offLakes`, `drawing` kept while nothing in it changes; (2) timer queries (one pass per frame in turn, results dropped after `GPU_DISJOINT_EXT`), warm-up into the real targets, idle pacing by counted frames; (3) sky and night; (4) clouds; (5) bloom; (6) `force_high_performance_gpu` in `desktop/main.js` (done: the docs of Electron 45.8.2 write it with underscores; `electron.exe` also has a switch with hyphens, which they do not name). The WebGL context asked for `high-performance` already.
**Done when:** pictures before and after the split differ by under 2 levels on average; lines keep clear of lakes also while `drawing` is kept and the sea moves; after losing the card twice in a minute the map returns one preset lower and nothing leaks; at speed 5 for 10 s, means of neighboring frames differ by under 1 L; with reduced motion, two frames 5 s apart are identical.

### D. Camera and scenery
**Order:** (1) `viewport.step(now)` in the one redraw loop (today eased frames show one late); an exact critically damped spring in log scale, W = 18/s; wheel .0022; drag with the middle button; WASD, with "next army" moved from A to G (E changes the help texts); scrolling at the edge in full screen if `scrollsAtEdge()`; arrow keys stay; largest scale 5, in battles 2.5; hover repeated after the camera moves; the phone parts of section 8 (all done: a thrown map has a third of its speed left after .22 s, steering crosses 75% of the width in a second, flights use W = 10/s); (2) the numbers of `lod.ts`; (3) rails, ground plans, trees, houses, factories; (4) bend, last.
**Done when:** `toMap(toScreen(p)) = p` within 1e-6 at any bend, and the point under the cursor stays while zooming; the spring takes the same way within .1% at 30, 60 and 144 Hz; at every scale from .1 to 5 each army shows as something; `placeMark`, `reveal` and `cityUnder` use `toScreen`; nothing pops in a zoom of 10 s recorded frame by frame.

### E. Settings, pieces, proof
**Order:** (1) first of all "before" pictures from commit `8718cad` (section 5), and results of the automatic campaigns with their seeds; marches compared before `orders.ts` says `drawing: true`; (2) menu; (3) leftovers for phones (section 8), help texts for changed keys; (4) `gather` in steps of 2^(1/12), counters easing to a new spot in 140 ms, discs alpha .25, plates 15% smaller up close, names of countries down to 50% there; formations (1/3/5/7/9 figures by units, the first one on `stand.at`) (all done, see below); (5) names of cards (done), guard (done) and measuring when the costs are final; (6) service worker: leave out `inset-*`, cache it when used.
**What (4) has built:** `gather` makes one tree of who joins whom for each list of stands, and reads the counters of a zoom from it. `spread` puts counters aside that would lie on each other, also those of allies, so **a counter is at `counter.at` and not always at the `at` of its first stand**. `formations.ts` (E) says which models stand where, and what room they need. `armies.ts` tells `keepSeen` in `worldView.ts` what it has drawn, and `counterAt` finds a click in that. `campaign.ts` (D) asks `counterAt`, so a click anywhere on a formation finds it. Names and numbers of armies look for room at once when the map moves, and otherwise 10 times a second.
**Done when:** 25 real names of cards, broken storage and the guard with a fake clock are tested; every control has a label; the menu works on the title and in a campaign, and changes show at once; `drawing` is not repainted while a march rests; 60 fps with 200 counters in view.

### Stages

| Stage | Merged, in this order | What can be played |
| --- | --- | --- |
| 0 | the structure | same as before |
| 1, done | E1, A1, B1, C1 (B1 and C1 in either order), C2, D1, E2, E3 | new colors, smooth camera, menu |
| 2, done | A2, A3, C3, B2, A deletes the painted pictures, B3, B4, A4, and A5 (data only) and E4 ahead of time | live light, seasons, night |
| 3, done | B5, B6, A deletes the old tiles, B7, C4, C5, D2, D3, and A6 and E6 (inset) ahead of time | water, fire, rails, towns, trees, mountains of Europe |
| 4, done | C6, E5 (names and guard; measuring was dropped), D4 | bend, automatic quality |
| 5, done | everyone | scored three times, see [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) |

- Whoever comes later in a stage merges what is there first and proves again.
- In every stage, the results of the automatic campaigns are identical to those before (`outcomes.mjs`), and `src/core`, `src/ai` and `data/campaigns` do not change.
- At the end: `npm run check`, `npm test`, desktop Lighthouse 95+, a new `title-map.webp`.

**The start screen stays light.** `src/render/{graphics,lod}.ts`, `data/mapLook.ts` and everything in `gl/` load only with the map. Nothing that the start screen loads may import them. E: the menu needs `graphics.ts` on the title, so load that section when it opens. `steering.ts` and `motion.ts` may load at once.

## 4. Frame budget

Milliseconds of the graphics card on a GTX 1660 or RX 5600, province zoom in a forest, which is the worst case [E]. The PC for the proof has an RX 9070 GRE (2560x1440, 180 Hz) and a Radeon in its processor [M]. The first is assumed to be 4 times a GTX 1660, so High at 1440p must stay under 2 ms on it.

| Pass | Medium 1080 / 1440 | High 1080 / 1440 | Ultra 1080 / 1440 |
| --- | --- | --- | --- |
| owners, field | .25 / .4 | .35 / .6 | .35 / .6 |
| surface | 1.4 / 1.8 | 2.5 / 4.3 | 2.9 / 5.0 |
| trees, houses, rails | .2 / .3 | .6 / .9 | .8 / 1.3 |
| glow, bloom | .15 / .2 | .2 / .3 | .2 / .3 |
| drawing | .35 / .5 | .4 / .6 | .4 / .6 |
| composite | .25 / .45 | .3 / .5 | .35 / .6 |
| counters, names | .2 / .3 | .25 / .4 | .3 / .5 |
| **sum** | **2.8 / 4.0** | **4.6 / 7.6** | **5.3 / 8.9** |
| **limit** | 5 / 7 | 7 / 10 | 8 / 12 |

- **Measured after stage 3** [M]: High at 1440p on the RX 9070 GRE while the map moves, medians of three runs in turn with stage 2: 1.7 ms at scale .2, 2.25 at .8, 2.3 at 2.4 and 2.1 at 5 (stage 2: 1.9, 1.9, 1.7 and 1.6). So the middle zooms are up to .3 ms over the goal of 2. Above 2.6 something has to become cheaper.
- **Measured at the end** [M]: High at 1440p 2.2 ms at scale .2, 2.3 to 2.9 at .8 and 3.2 to 3.5 at 2.4, so it is over the goal of 2, most of all close up. The Radeon in the processor needs 18 to 25 ms for Low at 1080p, which is 39 to 51 fps and not 60.
- **Low:** 12 ms or less at 1080p and 60 fps on the Radeon in the processor. At 1440p, 30 fps are accepted.
- **Processor for each frame:** median 4 ms or less, 95th percentile 8 ms or less, at speed 3 with a full war. [M] After E4, `speed.mjs` says 2.5 and 6.5 (before 3.9 and 8.2; medians of three runs in turn, one of them had 9.3 at the 95th percentile). What is left in the slow frames is mostly the tick of the campaign itself, about 4 ms.
- **Memory of the card at 1440p** [E]: Low 170 MB, Medium 430, High 780 (355 of it targets), Ultra 800.
- Measure only while the camera moves: an idle card clocks down.

## 5. Scoring sheet

**Pictures,** 2560x1440, before and after with the same camera: world (least scale), front (Smolensk, .8), province (Kharkov, 3; "before" at its largest scale 2.5), each on 15 Jan, 15 Apr, 15 Jul and 15 Oct in the light of 10:00. Get the four dates by changing `tick` in one save of a late war: no hook for this in the product. Also: Alps at 3, front at night, a battle burning, coast of the North Sea at 2, all four presets, reduced motion. JPG in `docs/graphics/pc/`.

Score 0, 1 or 2. **Pass: 20 of 24, no 0, and full marks for 1, 2, 3 and 7.** Two people score on their own, and the lower score counts. Measure crops of 60x60 px or more without text.

| # | Criterion | Full marks |
| --- | --- | --- |
| 1 | Eye goes to the front | Named first within 3 s; its core is the brightest line, snowy peaks excepted |
| 2 | Who owns what | OKLab distance x100 at the edge band 8+ for every pair in view; 10 random points named right without labels |
| 3 | Reading | All names and numbers readable at 100%, on snow and at night; L at night at least 78% of the day |
| 4 | Biomes | Forest, field, steppe, mountain told apart inside one country; forest 15+ L darker than field; none brown in July |
| 5 | Relief | Lit and shaded sides and cast shadows; plains vary by 4-7 L; nothing inverted |
| 6 | Sharpness | Detail 1-3 px at province zoom; no blur, blocks, repeating pattern or seam |
| 7 | Seasons | A stranger sorts the four pictures of the front; snow matches 2.3; its edge is patchy; mud on 70% of the fields at most |
| 8 | Water | Coast steps by 12+ L; shelf and deep sea 15+ apart; thin broken foam; no halo; rivers taper |
| 9 | Air | Shadows of clouds 14% at most; only fire blooms; no strobing at speed 5 |
| 10 | Richness by zoom | Each zoom shows something new; nothing pops |
| 11 | Order | Counters and labels under 25% of the front view; no name on another; no grey "unfinished" country; corners 85%+ as bright |
| 12 | Better than 2016 | Described in words against the known look of Hearts of Iron IV: sharper relief, living water, real seasons, cleaner type. None of its pictures in the repository |

A criterion that scores 0 goes back to its owner with the crop. At least two rounds.

## 6. How to prove your part

The scripts in `scripts/look/` need nothing but the repository and an installed Chrome. They start it without a window on the real graphics card, and the top of each file lists its options.

```
npx vite build --outDir <before> && npx vite preview --outDir <before> --port 4180 --strictPort
npx vite build --outDir <after> && npx vite preview --outDir <after> --port 4181 --strictPort --bypass-lock
node scripts/look/shots.mjs http://localhost:4180/ <pictures before>
node scripts/look/shots.mjs http://localhost:4181/ <pictures after>
node scripts/look/diff.mjs <pictures before> <pictures after> --most 0.5
```

Vite allows one preview for each project, so the second one needs `--bypass-lock`. Build into folders outside of the repository.

| Script | For |
| --- | --- |
| `shots.mjs <url> <outdir>` | without a place: the title, a new campaign and a late war at four zooms. With `--at 32,54.8 --scale 0.8,3 --date 01-15,07-15`: these pictures. Also `--size`, `--density`, `--preset`, `--set clouds=false`, `--motion`, `--run`, `--armies`, `--save`, `--name` |
| `diff.mjs <before> <after>` | how far pictures with the same names differ, and where. Fails above `--most` |
| `speed.mjs <url>` | time of the card and the processor for each frame, while the map moves and while the clock runs |
| `zoom.mjs <url>` | the longest gaps between two frames while the wheel turns from close up to the globe and back. Alone, like `speed.mjs` |
| `maps.mjs <url> <outdir>` | five campaigns one after the other in one page |
| `bytes.mjs <url>` | what the start screen loads, with what its workers load |
| `save.mjs` | makes the late war anew, in the east and in the world |
| `tutorial.mjs <url> <outdir>` | the first eight steps of the tutorial with a real mouse, up to its first battle. `--plain`: on the 2D map |
| `lost.mjs <url> <outdir>` | takes the graphics card away twice in a minute. After the first time the picture has to be the same, after the second one it is a preset lower |
| `sheet.mjs <url> <outdir> [words]` | all pictures of section 5 in 2560x1440, always with the same cameras. Five at a time, about a minute and a half |
| `clicks.mjs <url> <outdir>` | puts the mouse on every sign and every model at five zooms, and looks whether the army that is seen there is the one that is found. Saves pictures with a frame around each |
| `settings.mjs <url> <outdir>` | the menu with the keyboard, in narrow windows, without a graphics card and without storage |
| `guard.mjs <url>` | whether the guard acts on a slow card, and only then: the page is told how long the card takes. About a minute and a half |
| `outcomes.mjs` | whether the rules and the computer player still do exactly what they did: plays seven campaigns for 400 days and compares the end with `outcomes.json`. Under a minute, no Chrome |

- **The late war** is played by the computer on first use (about 15 s) and kept in `node_modules/.cache/look`. It always comes out the same. It changes when the rules or the computer player change, so take both sets of pictures with the same one.
- **`open`, `mid` and `near` of the tour** cannot be compared with builds from before stage 1: the same clicks lead the camera somewhere else now (it goes up to scale 5, for example). Use `--at` and `--scale` for that.
- **`--date`** changes only the tick: the armies stay where they are. That is meant for looking at seasons.
- **Reduced motion** is on unless you say `--motion`. Then two pictures of one build are the same, except that lines can be off by 1 of 255.
- **Night:** `--motion --run 22`. The light starts at 10:00, and at the usual speed it takes 43 s around the clock.
- **Much comes late:** fine slopes, trees and houses come once the map rests. `page.rest()` in `chrome.mjs` waits until the picture has stayed the same for three seconds, and `shots.mjs`, `lost.mjs` and `settings.mjs` use it. A picture taken sooner differs from the next one.
- **Look at a picture** before you believe a number. An empty map is equal to an empty map.
- **Speed:** take builds in turn, at least five times each, and compare the medians. [M] The same build gives .8 to 3.7 ms at scale .8, because the card changes its clock. Do not run other scripts meanwhile.

| Who | Shows at least |
| --- | --- |
| A | tests of the pictures; `bytes.mjs` before and after; the tour of `shots.mjs` unchanged after A1 |
| B | Smolensk `32,54.8` at .8 and 3, the Alps `9,46` at 2, the North Sea `4,54` at 2, on four dates; `speed.mjs` |
| C | the tour with `diff.mjs --most 2` for C1; `maps.mjs`; all four presets; `speed.mjs`; two pictures with reduced motion are the same |
| D | tests of the camera; the tour; `speed.mjs` at 1.8 with trees |
| E | the pictures of section 5; `--armies` at .8 and 2.5; `bytes.mjs` after the menu |

Everyone, before every merge: `node scripts/look/outcomes.mjs`, `npx tsc --noEmit`, `npx tsc -p tsconfig.core.json`, `npm run -s check`, `npx vite build`, and the tests, in four parts if the computer is busy (`npx vitest run --shard=1/4`).

## 7. Risks and what to do then

| Risk | Then | Who |
| --- | --- | --- |
| Linear blending changes rivers, lanes and coast shade | the ribbon program for `surface` converts colors already. For dark lines `a' = 1-pow(1-a,2.2)`, or else move the line to `drawing` | C; B for its lines |
| Snow against the colors of countries | raise `uInside` with snow; judge January at world zoom first | B |
| No `rgba16float` with 4 samples | ask for the samples at the start. Without them no MSAA, and a coast line of 1.6 px | C |
| `rgba8unorm` with MSAA stays empty | `bgra8unorm`, see 2.2 | C |
| Stalls while programs compile | link ahead with `KHR_parallel_shader_compile`. If that misses the cache, keep `warmUp` at one part per frame | C |
| The bake is too slow on weak cards | Low: 2048 and no horizons; more strips | B |
| Erosion looks artificial or comes late | the inset without erosion, or no inset. The detail carries close zoom | A |
| The bend breaks picking or looks odd | did neither in the pictures of D4. If it does: `globe.bend` = 0, one flag in `data/graphics.json`: only the rim of haze | D |
| Lossy planes show blocks in the slopes | quality 90 (about 50% larger [E]), or a blur of .7 texel before encoding | A |
| The title gets slow | it waits only for climate, depth, coast, biomes and heights. Slopes, bake and detail come after idle, and so does the service worker. Below 95: `title-map.webp` instead | A; E for the title |
| Memory on cards with 4 GB | `stepDown()` when an allocation fails (`OUT_OF_MEMORY`) | C |
| The name of a country comes out garbled: letters of JAPAN were missing in 1 of 54 views of the build of stage 0, and in none of 55 before it. Never seen again, cause unknown. Reading `labels.ts` showed nothing. Four pages at once painted 2800 names the way `engrave` does and read them back from the card: all were whole | save the picture when it shows again. Untested idea: `willReadFrequently: true` for the canvas in `engrave`, so that Chrome paints the letters without the graphics card | E |
| Everybody needs `campaign.ts` | D owns it, others send patches | D |
| The rules change by accident | identical automatic campaigns are a condition for every merge | everyone, E compares |

## 8. Left over from phones

The game is for the PC. Nobody tests phones any more, but nothing that works in a browser gets broken on purpose. Lines as of stage 0. What was planned for stage 1 is done.

**Remove**

| Where | What | Who, step |
| --- | --- | --- |
| `src/render/camera.ts:9,49,74` | `TOUCH_WIDTH` → `OPENING_SCALE = .8` | D1, done |
| `src/render/camera.test.ts:6,20-36` | cases with a phone | D1, done |
| `src/render/viewport.ts:164-165` | the branch for tall screens in `overview` | D1, done |
| `src/render/gl/pictures.ts:107-109` | `deviceMemory` and screens under 600 | A1, done |
| `src/render/gl/pictures.ts:5`, `scripts/map/paint.mjs:210-211` | `land-small.webp` | A, done |
| `docs/map.md:64` | "Phones get the small one" | A, done |
| `src/render/layer.ts:19` | 7 M pixels → 16 M | E3, done |
| `src/render/models/sprites.ts:25,157` | 20 M pixels → `bakery` of the preset. `gl/bakery.ts` has it already | E3, done |
| `src/screens/title.ts:89-93` | no photos under 601 px | E3, done |
| `src/styles/tokens.css:75` | `any-pointer: coarse` → `pointer: coarse`: laptops with a touch screen get buttons for fingers today | E3, done |
| `title.css:554`, `topbar.css:272`, `toasts.css:108`, `boards.css:615`, `battle-panel.css:283`, `campaign-panel.css:529` in `src/styles` | blocks for 600 px that only polish. What stays: the production board, two pieces of news at once and covers without pictures, which are unusable at 375 px otherwise | E3, done |
| `index.html:89`, `data/textEnglish.json:38` | `about.installPhone` | E3, done |
| `NEXT_STEPS.md:13-15`, `STYLE.md:61,103` | trying it on a phone, lines about phones | E3, done |

Old Lighthouse results for phones in `docs/decisions.md` stay as history. E adds: "PC only from now on. The bar is 60 fps at 1080p and 1440p, and desktop Lighthouse 95."

**Keep**

- layouts up to 900 px and `low.css`: browser zoom on a PC needs them
- the title picture up to 900 px
- pinch, long press and `pointercancel` in `input.ts`, and the second tap in battles
- the 2D map, `failIfMajorPerformanceCaveat`, the retries after a lost card, the icons for installing
