# PC graphics: the plan and the contract

Five people build this side by side: **A** data, **B** surface, **C** frame, **D** camera and scenery, **E** settings, pieces and proof. This file says what they agreed on. Where it and the code differ, the code of the interfaces counts, and whoever finds the difference fixes this file.

[M] is measured on the PC this was planned on, [E] is an estimate. Stage 4 replaces every [E] with a measured number.

**Now (stage 0):** the structure is there, with the same picture as before. All interfaces in 2.2 and 2.7 exist and are typed. What is not built yet returns something neutral, and the comment at the top of each file says who fills it.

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
| Switches | Uniform factors. Only `detail` is a `#define` | Switching never stalls |

**Not built:** a real sphere, displaced mesh, camera tilt, TAA/FXAA, SSAO, several render targets at once, WebGPU, KTX2/BCn, 16384 textures, roads, merchant ships, a worker for scenery, a separate street atlas, craters, albedo pictures, raising the quality during play.

## 2. Contracts

### 2.1 Pictures

In `src/art/map/`, all grey WebP. Planes in one file are stacked.

| File | Pixels | Encoding | Texture (High) | MB with mips |
| --- | --- | --- | --- | --- |
| `slopes-{x,y}-{0,1}.webp` | 2 halves of 4096x3733 | true slope (m/m) along map x and y, companded, k = .06 | `uSlopes` rg8unorm 8192x3733 | 81 |
| `heights.webp` | 4096x1866 | `sqrt(m/9000)`, land only | `uHeights` r8unorm | 10 |
| `biomes-{0..3}.webp` | 4096x3732, 2 planes each | weights. Land spills 26 cells into the water | `uBiomesA`: conifer, broadleaf, fields, steppe. `uBiomesB`: scrub, sand, tundra, marsh. rgba8unorm | 81 |
| `coast-{0,1}.webp` | 2 halves of 4096x3733 | signed distance, land positive, companded, k = 24 map units | `uCoast` r8unorm 8192 | 41 |
| `sea.webp` | 2048x933 | `sqrt(depth/11000)` | `uSea` r8unorm | 3 |
| `climate.webp` | 512x932, 4 planes | mean `(M+30)/60`, swing `(amp+30)/60`, mud, thin snow | `uClimate` rgba8unorm | 1 |
| `inset-{x,y}-*.webp` | lon -11..62, lat 34..71, 2 texels per unit, tiles of 2048 at most | like slopes, eroded | `uInset` rg8unorm, about 6600x6000. `uInsetArea`: where it lies | 106 |
| made in a worker | 1024² x 11 | rg normal, b tone (.5 = neutral), a height | `uDetail` rgba8 `2d-array`: 0-7 in the order of the biomes, 8 rock, 9 snow, 10 town | 61 |
| made in a worker | 512² | r noise, g clouds, ba wave normal | `uNoise` rgba8, repeat | 1 |
| baked on the card | 4096x1866 | rg `sqrt(min(t,.5)/.5)`, t = true tangent of the horizon toward 285° and 345°. b sky seen. a `.5 + (h - mean)/1600` | `uHorizon` rgba8unorm | 41 |

Companded: `v = 128 + 127*s/(abs(s)+k)`. Back, with v as the byte: `t = (v-128)/127; s = k*t/(1-min(abs(t),.985))`. In shaders these are `open1` and `open2` of `companded`. They take the texture's value (0 to 1).

- **Size:** world set 7 MB or less, inset 7 MB or less and not precached.
- **Medium:** no inset, detail 512². **Low:** slopes and coast 4096, biomes 2048, bake 2048, no detail.
- Rows are linear in map y (`locate`). The coast comes from land and lakes of `drawing.json` after `soften` (`src/render/soften.ts`, free of PixiJS so that scripts can use it). The field pass cannot give it: outlines of provinces run out into the sea.
- Do **not** fix `readRelief()` in `grid.mjs`, because the provinces depend on it. New scripts read the nodes directly (`heightAt` in `data/misc.mjs`).
- The desktop app does not serve `.bin`, and the service worker skips it. So every picture ships as WebP.
- The old `sea.webp` has the name of a new file. The new one takes another name until `pictures.old` is gone.

### 2.2 Modules

```ts
// src/render/gl/pictures.ts (A)
interface Pictures {
  slopes, heights, biomesA, biomesB, coast, sea, climate, detail, noise, inset: TextureSource;
  insetArea: [left, top, width, height];                     // map units of the whole world
  ready: { slopes; detail; inset };                          // 0..1, eased over 400 ms
  old: { land, cover, sea, coast, tiles };                   // the painted pictures, deleted in stage 2
}
interface PictureSet {
  pictures: Pictures;
  steps(renderer): Generator<void>;                          // what the first map needs
  later(scene, frame): boolean;                              // one small piece a frame while a map shows; true = more to do
  destroy(): void;
}
loadPictures(graphics: Quality, largest: number): Promise<PictureSet>

// src/render/gl/frame.ts (C)
interface FrameInfo {
  renderer; now; passed;                                     // ms
  still: boolean;                                            // nothing moves by itself, fades are done at once
  time: number | null;                                       // seconds, null when still
  sky: Sky; graphics: Quality; timing: Timing;
  resolution;                                                // pixels of the canvas per CSS pixel
  pixel;                                                     // map units per CSS pixel            -> uPixel
  surfaceTexel; drawingTexel;                                // map units per pixel of the target  -> uTexel
}
interface Change { more: boolean; drawing: boolean }
interface MapLayer {
  surface?, drawing?, glow?: Container;                      // map units
  screen?, top?: Container;                                  // CSS pixels; top is above all names
  update(scene, frame): Change;
  destroy(): void;
}
createFrame(renderer): Frame    // surface, drawing, glow, screen, look, fit, begin, end, warmUp, destroy

// src/render/gl/relief.ts (B)
interface Relief { source: TextureSource; ready: number; step(frame): boolean; destroy() }
createRelief(renderer, pictures): Relief                     // step bakes one strip of 16

// src/render/gl/sky.ts (C)
interface Sky { group: UniformGroup; update(when, frame) }
createSky(): Sky

// src/render/gl/timing.ts (C)
type Pass = 'field' | 'surface' | 'glow' | 'drawing' | 'composite' | 'screen';
interface Timing { measure(pass, draw); read(): ReadonlyMap<Pass, number>; destroy() }

// src/render/gl/ground.ts (B), src/render/gl/scenery.ts (D)
createGround(shapes, pictures, relief, sky): Generator<void, MapLayer>
createScenery(shapes, pictures, sky): Generator<void, MapLayer>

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

// src/render/camera.ts (D, stage 4)
interface Camera { scale; x; y; bend /* 1/px, 0 = flat */; mid: Point }
```

**Shaders** (`src/render/gl/shaders/`). `common.ts` has the parts that programs put together: `view` (`uMap`, `uOrigin`, `uPixel`, `uTexel`), `scales` (only the last two), `sky`, `colorSpace` (`toLinear`, `toSrgb`, `toOklab`, `fromOklab`), `companded`, `place`. Then `field`, `land`, `water`, `river`, `relief` (B), `ribbon`, `post` (C), `scenery` (D). PixiJS skips uniforms and textures that a program does not name, so everybody gets the whole `view` and `sky` groups.

`sky` holds: `uDay uPhase uNight uSun(vec3) uSunTan uBearing(0..1) uSunColor uSkyColor uFlow(vec4) uFlow2(vec4) uWind(vec4) uTime uShadows uWater uClouds`. What each means is in `gl/sky.ts`.

**`uPixel` and `uTexel`.** `uPixel` is map units per CSS pixel: least widths, dashes, stripes, bands, fades. `uTexel` is map units per pixel of the target: only for soft edges of one pixel. All sizes given to the ribbon program are CSS pixels. Never multiply them with the resolution.

**Order of a frame:** `begin` → `pictures.later`, `relief.step` → layers' `update` (ground makes owners and field in there, only on change) → `end`: `surface` → `glow` and bloom → `drawing` (only when the camera moved or a layer said `drawing: true`) → composite → `screen` at native pixels. From the bottom up:

| Container | Layers |
| --- | --- |
| `surface` | ground, scenery |
| `drawing` | ground (borders, sectors, fronts, marks, coast line), scenery, names of countries and seas, orders |
| `glow` | ground, scenery, battles |
| `screen` | counters, names of places, state of battles (`top`), numbers of armies (`top`) |

Updates run in the order ground, scenery, orders, names, counters, because names keep clear of the numbers of armies.

**From stage 1:** the canvas context gets `antialias: false, stencil: false`. Both map targets bring their own stencil, because each has its own mask of the land.

**Lines and lakes.** The coast line is in `drawing`, over the ends of the borders: it stays sharp at every quality and covers the steps of the mask in both targets. Lines must not cross lakes. The lakes cannot be holes in the mask (Lake Huron and Georgian Bay touch after `soften`, and the triangles break), and PixiJS cannot nest inverse masks. So ground paints the lakes a second time over the lines. Once `drawing` has its own target (C, stage 1), these become plain meshes with `blendMode = 'erase'`.

**Uploads:** a `TextureSource` without a resource (PixiJS then allocates all levels), then `texSubImage2D/3D` in pieces of 2 MB or less, `UNPACK_ALIGNMENT` 1, `updateMipmaps()` once. `autoGarbageCollect` stays false, its default.

**After the graphics card was lost,** everything is destroyed and made again: levels, layers, frame, relief, renderer, pictures. Nothing may keep a texture outside of these.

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

`ss` is smoothstep. `climateAt` has no picture to read, so the coarse grid of C ships in the code. It is for tests and `liesInSnow` (snow > .5 without noise). Computed before the fixes for Tibet, North America and Leningrad [M]:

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

- `uRelief` is the exaggeration of mountains, `uHorizon` the baked picture.
- `uInside`, `uEdge`, `uPull`, `uRelief` and the width of the edge come from `zooms` in `data/mapLook.ts`: three zooms (scale .13, .8 and 3), mixed over log(scale).
- `uPalette`: `vec4[24]` = 8 biomes x 3 rows, blended by date on the CPU from `palette`. Colors of countries: `mapColors`, or else the middle of `land` and `color` in `data/look.ts`.
- **Detail:** sort the weights without branches, unroll three times by hand, two periods (160 units, and x.23 turned 37°). Fades in from `uPixel` 2.1 to .6. No loops with `texture()`. `fieldProgram` moves to `textureLod`.
- **Front:** `field.g` darkens a scorched band (land x .45, snow x .35). Today's added ember goes away, because fire comes from `glow`.
- **Occupied land:** soft stripes 5 px wide every 16 px, hue only, alpha .35. **Outside the war:** chroma x .55, L -4.

### 2.5 Water, rivers, sky, composite

- **Sea (B):** a ramp of 64x1 (rgba8unorm-srgb) from `seaStops`, indexed by `uSea`. The pale stop shows only within 4 units of the coast. Two sizes of waves, each faded out before its period is under 8 px. Fresnel, glint (3% of the pixels at most at front zoom, none at world). Foam: two broken lines from `uCoast`, from scale .4. Ice where T < -4 and the depth is under 80 m.
- **Rivers (B):** a program of their own on the ribbon geometry, width by rank, tapering over the first 25% of `aAlong`, moving waves, glint only toward the sun, ice below -4 °C. `riverProgram` is the ribbon program until then.
- **Clock of the light (C):** `phase += Δdays / N`, N the smallest of 1, 2, 4, 8, 16... that gives 24 s or more for each cycle. Holds on pause, starts at 10:00, stands at `when.hour` if there is one. Azimuth 285-345°, height 24-50°, never from the south. Night `vec3(.52,.62,.86)` is the darkest, dusk `vec3(1.06,.93,.82)`, the line between day and night runs by longitude.
- **Composite (C):** surface x shadow of clouds (14% at most) x night + bloom → soft shoulder above .8, hue kept → sRGB → `drawing` over it → vignette .18 → fixed dither of 1/255. No grain. `texelFetch` when flat and at scale 1, sharpening with five taps below 1.
- **Bloom (C):** front ribbons, lights of battles, towns at night. A quarter of the size, dual Kawase to 1/16. Strength .35 by day, .55 at night. Flicker .5-1.5 Hz, ±15%.
- **Reduced motion:** waves, clouds, flicker and wind stand still, the light stays at 10:00, the season steps twice a month, the camera jumps.

### 2.6 Zoom and bend (D)

`bend = w/R`, R = 1.25 x half the diagonal, `w = 1 - smoothstep(1, 1.9, scale/least)`. World campaigns only, and 0 when `post` is off or on the 2D map. Flat distance `ρ = asin(r*bend)/bend`, distance on the screen `r = sin(ρ*bend)/bend`, with the same formula in `camera.ts` and in the composite. `zoomAt` takes the map point with the old bend and places it with the new one. Targets are 1.16x larger while bent, switched at 1.9/2.1 x least scale. Least scale of the world = .92 x the one that covers the height, so a rim of haze (`#8fb0c8`) shows above and below.

**What shows when** is the table in `src/render/lod.ts` (scale; a fade is a smoothstep between two scales):

| Layer | Name | Range |
| --- | --- | --- |
| borders of states | `stateBorders` | .16-.42 |
| borders of provinces | `provinceBorders` | .30-.60, and 14-42 px of the province |
| rivers | `rivers` | .35-.9 of width x scale |
| sea lanes | `lanes` | .2-.7 |
| rails: main, others, ties | `mainRails`, `rails`, `ties` | .42-.70, .9-1.2, 2.0-2.6 |
| ground plans of towns, houses | `footprints`, `houses` | .55-.85, 1.6-2.4 |
| names of towns | `mainTowns`, `towns` | from .95, from 1.35 |
| crowns and furrows in the land | `detail` | .48-1.67, crowns down to 35% under trees |
| trees | `trees` | 1.5-2.3 |
| factories, harbors | `industry` | 1.3-1.9 |
| small models, counters | `smallModels`, `counters` | out, in at .43-.49 |
| base of counters, formations | `counterBase`, `formations` | out, in at 1.6-2.2 |

`FAR` = .46 stays, because the panel depends on it.

**Trees and houses:** one instanced draw over a grid of 8 units that snaps to the view. PixiJS hands `geometry.instanceCount` on, so `gl_InstanceID` gives position, kind and size, and the vertex shader reads biomes and coast and drops empty cells. Rows run from north to south, so they overlap correctly. About 26,000 cells at scale 1.5 and 1440p.

### 2.7 Settings (E)

```ts
// src/render/graphics.ts, numbers in data/graphics.json
interface Quality {                                          // not "Graphics": that is a class of PixiJS
  scale: number; mostPixels: number; format: 'rgba16float' | 'rgba8unorm-srgb'; msaa: 0|4; detail: 0|2|3;
  pictures: 'half'|'full'; inset: boolean; shadows: boolean; water: boolean; clouds: boolean; post: boolean;
  trees: 0|.5|1|1.5; formations: boolean; bakery: number /* pixels */; idle: number; fps: 0|30|60|120;
}
graphics(): Quality;   picked(): { preset, own };   found(): { card, preset };
setPreset(preset | 'auto');   setPart(key, value);   whenGraphicsChange(callback);
// stored as eastern-front.graphics
{ v: 1, preset: 'auto'|'low'|'medium'|'high'|'ultra', own: Partial<Quality>, gpu, found, ms, pixels }
```

| | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| scale of the surface, most pixels | .75, 1.4 M | 1, 2.1 M | 1, 3.7 M | 1, 8.3 M |
| format, MSAA of the surface | rgba8unorm-srgb, 0 | rgba16float, 0 | rgba16float, 4 | rgba16float, 4 |
| layers of detail, pictures, inset | 0, half, no | 2, full, no | 3, full, yes | 3, full, yes |
| shadows, water, clouds, post | off | on | on | on |
| trees, formations | 0, no | .5, yes | 1, yes | 1.5, yes |
| bakery, idle fps | 20 M, 20 | 20 M, 30 | 40 M, 30 | 60 M, 60 |

- `drawing` always has MSAA 4. Without MSAA in `surface`, the coast line is at least 1.6 px wide. Snow, mud and the color of the depth stay on in Low.
- **Water off:** no waves, foam or glint. **Post off:** no bloom, night, vignette or bend.
- **By name of the card** (`WEBGL_debug_renderer_info`): UHD, HD Graphics, Vega, `Radeon(TM) Graphics`, MX, Adreno, Mali → Low. GTX 9x0/10x0/16x0, RX 400-5600, Iris, Arc A, Apple M → High. RTX, RX 5700 and newer, Arc B → Ultra (High above 5 M pixels). Unknown → Medium.
- **Measured once** for each card, size and version, on the first map of a campaign, never on the title: three cameras at High, then the best preset with `ms * [.25,.55,1,1.4] <= 9`. Moves the guess by one step at most.
- **Guard,** only in Auto: after two bad windows of 3 s (card over 15 ms; without a timer, p75 of the interval over 21 ms while our own draw takes under 8 ms) → scale .85, .75, MSAA off, one preset down. With a chosen preset: one hint for each session.
- **Menu:** a section "Graphics" before Sound: presets, the card that was found, switches for shadows, water, clouds, post-processing and edge scrolling, a slider for the resolution, frame limit, motion (system, reduced, full), "Test again". Without WebGL it says so and hides the rest.

## 3. Who does what

A file has one owner. Wishes go to the owner.

### A. Data
**Files:** `scripts/map/paint/*`, `paint.mjs`, `src/art/map/*`, `data/map/{climate.ts,climate.test.ts,rails.json,places.json}`, `gl/{pictures,pictureWorker,tiles,tileWorker}.ts`, `soften.ts`, `battle/season*.ts`, `docs/map.md`.
**Order:** (1) slopes, heights, sea, coast, loader; (2) biomes; (3) climate; (4) detail and noise, normals from a height field, no painted light; (5) rails and places (merge junctions closer than 8 units, a list of places without rails, rank 1 on the shortest ways between cities of states); (6) erosion and the inset of Europe (receiver chosen at random by slope, against a grid pattern on plains).
**Done when:**
- decode(encode(x)): error of slopes under .01 up to .3; sign of the coast right in the middle of every province; its error under 1 unit within 10 units
- climate within 12 days of the table for the places above
- every end of a rail within 1 unit of a town or junction, none in water
- sizes hold; `git diff` empty for `provinces.json`, `battles.json`, `drawing.json`, `provinces.ts`, `regions.ts`
- no upload step over 8 ms

### B. Surface
**Files:** `gl/{ground,relief}.ts`, `gl/shaders/{field,land,water,river,relief}.ts`, `data/mapLook.ts`, `data/look.ts` (`color` stays because of its test for contrast).
**Order:** (1) OKLab, `mapColors`, ramp of the sea, halo gone: works with the old pictures and fixes the largest fault; (2) live light on slopes, with the painted pictures deleted in the same commit; (3) shadows; (4) palette, snow, mud; (5) water, foam, rivers; (6) detail; (7) front band, stripes.
**Done when:** flat land at 10:00 equals the palette within 2 of 255; no inverted relief at any phase; no cut at `uPixel` 1 or at the edge of the inset; time within the table in section 4.

### C. Frame
**Files:** `gl/{frame,post,sky,timing,worldMap,geometry,pool}.ts`, `gl/shaders/{common,ribbon,post}.ts`, `mapStage.ts` and test, `desktop/main.js`.
**Order:** targets and composite with the same look; timer queries (one pass per frame in turn, results dropped after `GPU_DISJOINT_EXT`); sky and night; clouds; bloom; warm-up into the real targets; idle pacing by counted frames; `force_high_performance_gpu` (check the docs of Electron 45).
**Done when:** pictures before and after the split differ by under 2 levels on average; after losing the card twice in a minute the map returns one preset lower and nothing leaks; at speed 5 for 10 s, means of neighboring frames differ by under 1 L; with reduced motion, two frames 5 s apart are identical.

### D. Camera and scenery
**Files:** `camera.ts`, `viewport.ts`, `input.ts` and tests, `lod.ts` and test, `campaign.ts`, `battle.ts`, `titleMap.ts`, `gl/scenery.ts`, `gl/shaders/scenery.ts`, `scripts/art/scenery.mjs`, `src/art/scenery.webp`.
**Order:** (1) `viewport.step(now)` in the one redraw loop (today eased frames show one late); an exact critically damped spring in log scale, W = 18/s; wheel .0022; drag with the middle button; WASD, with "next army" moved from A to G; scrolling at the edge in full screen; arrow keys stay; largest scale 5, in battles 2.5; hover repeated after the camera moves; (2) `lod.ts` in place of scattered numbers; (3) rails, ground plans, trees, houses, factories; (4) bend, last.
**Done when:** `toMap(toScreen(p)) = p` within 1e-6 at any bend, and the point under the cursor stays while zooming; the spring takes the same way within .1% at 30, 60 and 144 Hz; at every scale from .1 to 5 each army shows as something; `placeMark`, `reveal` and `cityUnder` use `toScreen`; nothing pops in a zoom of 10 s recorded frame by frame.

### E. Settings, pieces, proof
**Files:** `src/render/{graphics,when,worldView,motion,layer,stands,overview,pieces}.ts` and tests, `gl/{armies,names,labels,orders,arrows,bakery}.ts`, `models/sprites.ts`, `data/graphics.json`, `data/textEnglish.json`, `settings.ts`, `toasts.ts`, `title.ts`, `index.html`, `src/styles/*`, `vite.config.ts`, `scripts/shots.mjs`, README, STYLE, docs except `map.md`.
**Order:** (1) first of all "before" pictures from the build before stage 1 (section 5), and results of the automatic campaigns with their seeds; (2) `graphics.ts` and menu; (3) leftovers for phones; (4) `gather` in steps of 2^(1/12), counters easing to a new spot in 140 ms, discs alpha .25, plates 15% smaller up close, names of countries down to 25% there; formations (1/3/5/7/9 figures by units, the first one on `stand.at`); (5) guard and measuring when the costs are final; (6) service worker: leave out `inset-*`, cache it when used.
**Done when:** 25 real names of cards, broken storage and the guard with a fake clock are tested; every control has a label; the menu works on the title and in a campaign, and changes show at once; 60 fps with 200 counters in view.

### Stages

| Stage | Merged | What can be played |
| --- | --- | --- |
| 0 | the structure | same as before |
| 1 | B1, A1, C targets, D1, E1-3 | new colors, smooth camera, menu |
| 2 | B2-4, A2-4, C sky | live light, seasons, night |
| 3 | B5-7, C bloom and clouds, D2-3, A5, E4 | water, fire, rails, towns, trees |
| 4 | A6, D4, E5-6 | inset, bend, automatic quality |
| 5 | everyone | score, fix, repeat |

In every stage, the results of the automatic campaigns are identical to those before, and `src/core`, `src/ai` and `data/campaigns` do not change. At the end: `npm run check`, `npm test`, desktop Lighthouse 95+, a new `title-map.webp`.

**The start screen stays light.** `src/render/{graphics,lod}.ts`, `data/mapLook.ts` and everything in `gl/` load only with the map. Nothing that the start screen loads may import them. E: the menu needs `graphics.ts` on the title, so load that section when it opens.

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

- **Low:** 12 ms or less at 1080p and 60 fps on the Radeon in the processor. At 1440p, 30 fps are accepted.
- **Processor for each frame:** median 4 ms or less, 95th percentile 8 ms or less, at speed 3 with a full war.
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
