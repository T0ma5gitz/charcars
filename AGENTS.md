# CharCars: working rules

CharCars is Charlie's 3D car-customisation garage, a Wardstar Games app (accent `#FF842B`).
It is a standalone, buildless static web app with its own URL, manifest scope and local save data.

## Hard rules
- Keep CharCars independent. Do not bundle it into a shared portal, share a manifest scope or
  storage with the sibling apps, or touch either GTA project.
- HTTPS hosting only. No accounts, no paid services, no analytics, no third-party requests at runtime
  (fonts, three.js and the model are all served from this folder).
- Do not substitute sprites or placeholder models for the Blender cars.
- Every release: `node tools/stamp.mjs X.Y.Z`, or phones keep the old version. It writes the version
  (`js/version.js`, `CACHE` in `sw.js`) and each car's content hash (`js/cars.js`). Run without a version
  it only checks.
- Never put the car GLBs (or anything big) back in `CORE`: an update must install in seconds, because iOS
  drops a long one and the phone then stays on the old version. The page keeps cars in the `charcars-cars`
  cache (`keepCar`), which outlasts updates.

## Layout
- `web/`: the deployed site and nothing else. `index.html`, `css/`, `js/`, `vendor/three` (r170),
  `fonts/` (OFL), `icons/`, `assets/cars/<id>.glb`, `manifest.webmanifest`,
  `sw.js`.
- `blender/`: the cars' source. Six cars: `hatch` (Rocket), `saloon` (Ronin), `coupe` (Kitsune),
  `muscle` (Outlaw), `razor` (Razor, mid-engined: `cc_mid.py` has its luggage tub, V12 and rear bay;
  its `bonnet` is the front lid and its `boot` the engine cover),
  `badger` (Badger, off-roader: `cc_offroad.py` has its ladder chassis, live axles, springs and shared hardware).
  - `build_car.py` rebuilds one car from scratch (`CC_CAR=<id>`): body, details, wheels, 14 slots × 10
    variants, the automated fitment checks, `<id>.blend` and `out/<id>-raw.glb` (git-ignored).
  - `car_<id>.py` is each car's spec: body loft, doors (`RDOOR_*` for rear doors), glass, lamps,
    wipers, engine bay, underside, hinge angles (`OPEN`) and the numbers that refit the shared kit
    (`SPLIT_*`, `EX_*`, `SK_*`, `AR_*`). `cc_spec.py` picks the spec from `CC_CAR`.
  - `cc_rear.py` holds every car's rear bumpers (`DESIGNS[car]`, ten each) and the ten shared
    diffusers (`make_diffuser`). A bumper is about its own form; everything under the tail belongs to
    the `diffuser` slot. No bumper dips below `ZONE_Z` inside `|x| < ZONE_X`, and diffuser strakes stay
    out of the exhaust outlets (`LANES`).
  - Car-specific panel designs (front bumpers, grilles, bonnets, spoilers): the hatch's are in
    `cc_var_front.py` / `cc_var_rear.py` (which also has the exhausts); the others are `var_<id>.py` (named by `PARTS` in the
    spec), built on the helpers in `cc_var_kit.py`. Splitters, skirts, arches, exhausts and alloys
    are shared and refit from the spec.
  - A `PARTS` module may also bring its own set for any shared slot, just by defining `make_splitter`,
    `make_skirt`, `make_arches`, `make_roof` (with `RF_CODES`/`RF_LABELS`), `make_diffuser` or
    `RB_DESIGNS` (`part_modules()` in `build_car.py`). The Badger does for all of them; its limits
    (what swings where, what stays on the ground) are at the top of `var_badger.py`.
  - `cc_kit.py` holds the per-car detail kit (factory lamps, wipers, engine bay, interior, underside).
  - `cc_lamps.py` holds the swappable lamps (`headlight hl00-09`, `taillight tl00-09`, the same ten
    designs on every car; `hl00`/`tl00` are the car's factory lamps). A `LampFrame` maps a car's
    right-hand lens patch to (u across, v up, n out); designs are laid out in that frame and sit
    under the lens, so they fit every bumper and bonnet. The left lamp is the mirror (child
    `Lamp_L__<code>`). Faces are oriented as they are built (the variants are exported with
    `recalc=False`), so keep new primitives oriented: z out in their local frame.
  - `fit/<id>.json` holds each car's fitment dimensions; `fit/<id>_report.json` the last check run.
  - The hatch must stay byte-identical when shared code changes (record the md5 of
    `out/hatch-raw.glb` before a change and compare after; v4.2's lamp slots changed it on purpose). New spec knobs default to values that change nothing
    (offsets 0.0, multipliers 1.0).
- `tools/`: dev-only. The static server, the Playwright mobile test, the WebKit WebDriver test,
  icon rendering, `preview.html`, `look.mjs` (render a GLB from set views) and `sheet.mjs` (a 5×2
  contact sheet of one slot's 10 variants, for reviewing that designs read as distinct).
- Deploy: `main` holds the whole project; `web/` alone is published to the `gh-pages` branch with
  `git subtree push --prefix web origin gh-pages` (Pages: branch `gh-pages`, root).

## Rebuilding the car
Blender runs as the `bpy` 5.x Python module (pip), in a venv at `/opt/bvenv`:

```
python3 -m venv /opt/bvenv && /opt/bvenv/bin/pip install bpy
cd tools && npm install && npm run car   # all six cars: build + checks + meshopt into web/assets/cars
CARS=saloon npm run car                  # one car
```

Each car must print `fitment checks: N run, 0 failed` (v4.3: hatch 351, saloon 354, coupe 354). Do
not ship a GLB from a run with failures.

- Kit pieces keep their source windings (`recalc=False`): recalculating normals on an open panel can turn
  it inside out, which the app (front faces only) shows as a hole. Give new parts the right winding.
- `doorAxis: 'x'` in a car's `cars.js` entry makes scissor doors; it must match `OPEN` in the spec.
- `cc_stance.py`: after the fitment checks, every variant gets a `drop` extra (how far the body can
  come down at each of `CAMBERS`) and the root a `stance` extra; the app's Drop slider stops at the
  lowest of the fitted parts. Variants with a `hide` extra are measured with the fixed parts they
  leave in place.
- `cc_roof.py`: roof parts `rf00-07` on every car, sampled from the `paint_roof` surface.
- `cc_tops.py` (spec `CONVERTIBLE = True`, the Kitsune): `split_canopy` splits the greenhouse into
  `Canopy`, `Glass_Canopy` and the door glass `DoorWin_L/R`; `rf08` soft top and `rf09` targa. Their
  motion is data (`SoftTop` extras: pivot, rows, phi, stagger, deck, puff, fold; `TopSeg_*` empties:
  `path` keyframes [t, y, z, angle] and `rest`; `DoorWin_*`: `win_dir`, `win_dist`, `win_clip`).
  `web/js/tops.js` plays the same formulas back; the checks sample 41 moments of each.
- `cc_kits.py`: three body kits per car. One smooth space warp (`Warp`) reshapes the stock shell,
  doors, bonnet, boot, floor, engine bay and cabin tub plus a chosen part design for every
  overridden slot, so the pieces still meet; it is zero above the belt and eases to zero at the
  doors' leading edges (doors swing out past the panel ahead). Pieces: `kit__kN` (with `hide`,
  `slots`, `track`, `PlateMount__kN`, `Flame__kN_i` and `KitGround_*` children),
  `kitdoor_l/r__kN`, `kitrdoor_l/r__kN`, `kitbonnet__kN`, `kitboot__kN` (with `PlateMountR__kN`).
  The kit checks count only contacts the kit itself makes (faces that touched on the stock car are
  the welds between shell, floor and engine bay).
  Per-kit warp keys beyond the presets: `shelf` (a skirt step below the doors' bottom edge, so the
  doors stay flat; use it on four-door cars, where a swell between the arches bunches up at the
  door gaps), `seam` (the ramp back up ahead of a door gap), `ledge` (drops the swell's top edge
  below the wing's shoulder) and the `rivets` add-on round each flare.

## Cars in the app
- `web/js/cars.js` is the registry: id, name, kind, GLB and card picture, hinge angles (must match
  the spec's `OPEN`), framing landmarks (`geo`: nose, axles, tail, roof), stock paint and plate, and
  the per-car part meters (`intensity`). Camera presets in `main.js` are drawn around the hatch;
  `mapPreset` moves them onto another car by its landmarks.
- Car picker: the menu's Garage button (`#btnGarage`) opens the Garage (see below; the old
  build pill and per-car cards are gone). `switchCar()` drives the old car out and the next one in
  (`sfx.driveOff/driveIn/settle`), keeping loaded cars cached. The old car stays in the scene, out
  of shot, until the next one is added, so the light count never changes mid-drive.
- Builds carry `car`; `garage.openCar(id)` reopens the build last used on that car
  (`charcars.v1.currentByCar`) or makes its stock build. Builds without a `car` are the hatch's.
- Wheels: `WheelSpin_*` (tyre, disc, alloy) turns with `car.roll(metres)`; the caliper does not.
- `car.body` is a group holding everything but the `Wheel_*` mounts: `setBodyAttitude(pitch, roll,
  lift)` tilts it on its springs (the rev roll, the swap's squat and dive) while the wheels stay on
  the ground. Lights and anything else that rides on the car go in `car.body`.
- Scenes: `backdrops.set(id, fade)` cross-fades (`renderFade` draws the old scene to a target and
  blends it over the new one; progress steps per frame so a slow first frame cannot skip it).
  Every scene is built and compiled at launch (see Launch preload). A car swap keeps the current scene.
- Card pictures are captured from the app (photo mode, workshop, overview, glow off), cropped to
  16:10 at 320×200 WebP.
- `tools/car-checks.mjs` checks swaps, per-car builds, rear doors, paint panels, every
  part on every car, reload and migration.

## Naming contract (Blender → web)
- Each car's GLB follows the same contract.
- Slots are empties `Slot_<slot>`. Variants are `<slot>__<code>`, with a `label` extra. A variant's
  extra parts are its children.
- Slots: `fbumper fb00-09`, `rbumper rb00-09`, `diffuser df00-09`, `splitter fs00-09`, `grille gr00-09`, `bonnet bn00-09`,
  `skirts sk00-09`, `arches ar00-09` (with a `track` extra that widens the wheels),
  `spoiler sp00-09`, `exhaust ex00-09`, `headlight hl00-09`, `taillight tl00-09`, `roof rf00-07`
  (+ `rf08/rf09` tops on the Kitsune, with `top` and `hide` extras).
- Body kits: slots `kit`, `kitdoor_l/r`, `kitrdoor_l/r`, `kitbonnet`, `kitboot`, codes `k1-k3`
  (`car.setKit()`, `build.kit`; `car.hidden` holds the slots a kit overrides). They are not in
  `SLOTS`; the Parts tab shows them as the "Body kit" chip.
- Lamps: `LampPos_Head_L/R` and `LampPos_Tail_L/R` mark where the real lights go. `hl06` is the
  lamp that moves, and each car has its own kind: bonnet pop-ups (`cc_popup.build`, spec `POPUP`), a
  drop-down `shutter`, or `hideaway` doors in a deep-set face. Moving parts are `PopPod_*` under empties
  `PopUp_*`: turned about local X by `open` (radians), or moved by `back` then `slide` (three.js axes).
  Photo Mode's slider holds them with `car.setPop(0..1)` (`null`: follow the headlights again).
  Bonnet pop-ups live in slot `popup` on the bonnet's hinge and follow the headlight slot's code; their
  pods may overlap things under the bonnet, but every bonnet design must keep off the lids (checked:
  'pop-up lids lie on bonnet__*'). `car.update()` raises them with the headlights
  (`car.wink()` on select). Lamp materials: `lamp_led` (headlights), `lamp_red` (tail),
  `lamp_sig` / `lamp_sig_red` (the signature, `car.setSignature()`, `build.fx.sig`), `lamp_amber`,
  `lamp_chrome`, `lens_clear/red/smoke/yellow`.
- Hinges: `Hinge_Door_L/R` (Blender Z), `Hinge_RDoor_L/R` (saloon rear doors, Z), `Hinge_Bonnet`
  (X) and `Hinge_Boot` (X). Angles are per car (spec `OPEN`, mirrored in `cars.js` `open`); hatch:
  doors ∓62°, bonnet +52°, boot −75°. three.js uses the same signs: Blender Z becomes three Y.
- Wheels: `WheelLib` holds `Tyre`, `BrakeDisc`, `Caliper` and `Alloy__al00-09`, built for the right side.
  A car can also have `TyreRear` (spec `TYRE`, `TYRE_REAR`), alloys of its own (`cc_wheels.OWN[car]`) and
  an alloy that brings tyres (`ALLOY_TYRES` -> `Tyre__alXX`, `TyreRear__alXX`; never wider than the car's
  own, because the checks use those). The root's `tyre_r` is the outside radius. `car.js _tyreKey` picks.
  The app clones them into `Wheel_FL/FR/RL/RR` and mirrors the left side.
- Diffusers have children `Fill_l/c/r_<code>` that close the left, centre and right exhaust outlets. An
  exhaust's `lanes` extra names the outlets it uses; `car._fillOutlets()` hides those fills.
- `PlateMount__fbXX` sits under each front bumper. `Flame__exXX_i` empties carry a `radius`.
- Materials are matched by name (`paint_<panel>`, `trim_*`, `glass`, `lamp_*`, `rim`, …).
  See `web/js/materials.js`.
- Box UVs are normalised: 1 UV unit = 5 m. Tiling textures use repeat = tiles-per-metre × 5.
- Panel variants (bumpers, bonnets, grille noses) are sculpted with `cc_sculpt.py`: start from a
  copy of the stock panel, keep its boundary (the seam) fixed, and shape it with the 2D primitives
  (`plateau`, `ridge`, `step`, `band`). Their crease lines are cut into the mesh (`cut_iso`) so folds
  stay straight and crisp. Bolt-ons must sample the real surface (`front_pt`, `top_pt`,
  `sample_line`, `strip`, `blade`, `surface_plate`); never place louvres or vents with plain boxes at
  a guessed height. Sample louvres from the surface *before* the opening is cut (`snapshot()`).
- Adding a part: model it in the right `cc_var_*.py` / `var_<id>.py` function, add a fitment check
  in `build_car.py`, rebuild, then add its intensity in `INTENSITY` in `web/js/main.js` (shared
  slots) or the car's `intensity` in `web/js/cars.js` (its own panel designs).
  Exhaust tips are visual only; the engine's sound is the build's own `engine` settings.

## Sound
- Everything is synthesised live with Web Audio: no samples and no downloads.
  - `audio.js` owns the AudioContext, the mix buses (`engine`, `music`, `amb`, `sfx`) and the
    engine voices.
  - `sound.js` holds the music, the scene ambience and the mod effects.
- Audio starts on the player's first touch, because iOS requires a user gesture. There is no mute
  button (v4.17): sound is always on, and the phone's own switch and volume control it.
- Launch (`js/splash.js`): one Start button. Its tap unlocks audio and runs the sequence: draw
  (dial and letter outlines from the Unbounded font, traced with `pathLength` dashes;
  `sfx.launchDraw`), rev (the needle is drawn every frame from `rpmAt()`, the same curve that
  drives `sfx.launchRev`, using the audio clock so they stay in sync), thud (`sfx.launchBoom` plus a
  ripple) and swoosh (`sfx.launchWhoosh` and the zoom). `sfx.holdBg` keeps music and ambience off
  until `sfx.releaseBg()` at the end. Timings live in `LAUNCH`/`REV` in splash.js and the matching
  CSS delays under `#splash.intro`. No tagline. The thud ripple is HTML (`.splash-fx`), not SVG,
  so nothing clips it; splash.js centres it on the dial.
- Boot order: nothing appears half-ready. The scene isn't drawn while the splash covers it
  (`coverScene`). The car is set up, framed (camera held pulled back), shader-compiled and drawn
  behind the logo, and the zoom waits for that (`beforeZoom`, with a slim bar if the download is
  slow). On the zoom, the camera glides in to the overview while the top bar and sheet arrive
  (`body.booting` then `body.arrive`). Set-up waits for the thud if the rev is playing, so it
  can't stutter the needle. Tests tap `.splash-start` (`apptest.mjs`,
  `webkit-test.mjs`, `launch-checks.mjs`).
- Engine: `build.engine` holds the deck's settings (`ENGINE_KEYS`: cyl, redline, idle, response,
  bass, burble, growl, rasp, bright, metal, drive, and the `preset` id). `voiceOf()` turns them into
  synth parameters; `ENGINE_PRESETS` are the deck's presets and each car's stock engine is named in
  `cars.js`. `audio.start()` cranks a starter motor before the engine catches (`{crank:false}` to
  skip); `sweep/place/hold` pan and level it for the car swap.
- Turbo flutter, pops and flames are off by default. Keep them opt-in.
- Keep the music subtle: the background bed measures around −42 dBFS RMS.

## UI stability
- `renderPanel()` rebuilds the panel but restores its vertical scroll and every horizontal row's
  position, per tab. Give a row a `data-key` when its contents depend on state (e.g. `opts-<slot>`),
  and add `data-reveal` if it should start at the selected item the first time it is shown.
- The sheet is fixed to the lower third in portrait (`js/sheet.js`). It only changes height when
  the screen width changes or the height changes a lot (rotation), never for Safari toolbars or the
  keyboard. There is no drag handle and there are no side buttons: panels open by tapping the car.
- Top bar: a 3-column grid. Left: the wordmark alone (`.wordmark.logo`, up to 27 px). Centre:
  the profile picture (`assets/profile-sm.webp`); tapping it grows `assets/profile.webp` to fill
  the screen, and a tap outside the circle shrinks it back. Right: the menu button (`#btnMenu`, 50 px), which
  opens `#menu` with Playground (`#btnPlay`), Garage (`#btnGarage`) and Photo Mode (`#btnPhoto`).
  `tools/profile-checks.mjs` checks the bar.
- No helper or explanatory text in the panels. Short feedback toasts are fine.
- The tab bar is a 7-column grid of icon + short label; keep labels to one short word so they fit
  a 56 px column on an iPhone Air (420 px wide).
- Don't move the camera on repeated selections; only slot and tab changes frame a view.

## Scenes (v4.5)
- `js/scenes.js`: the scene list, the sky shader, the light keyframes and `Backdrops` (build, cache,
  cross-fade, lighting, environment maps). Builders are step generators: `set()` runs one to the end
  at once (`drain`), `buildAll()` steps through each with a pause between steps (the launch preload).
- `js/scenekit.js`: shared tools. Noise (`noise(seed)`: `n`, tiling `t`, `fbm`, `tfbm`, `ridged`),
  textures (`pixTex`, `surface` and `canvasSurface` give albedo plus a normal map from height),
  `tube`, the tree builder (`makeTree(kind, seed, colourway)` for `sugi`, `pine`, `maple`, `sakura`;
  leaf cards and bark from two atlases), `bakeImpostors` (renders tree variants into an atlas for far
  billboards) and the atmosphere.
- Atmosphere: `atmo(material, extra)` patches a material so `ATMO` (height fog with sun glow,
  applied before tone mapping) replaces three's fog. `ATMO` is shared, so each scene keeps its own
  values in `s.atmo` and `Backdrops._useAtmo(s)` puts them in place before drawing (cross-fades
  draw two scenes in one frame). Scenery materials that should melt into the distance must go
  through `atmo()`. The car is not patched.
- `js/scene-fuji.js`: the road is a curvature plan integrated from the car outwards (`roadLine`;
  `s` runs +z through the car, kappa > 0 bends uphill). `nearestField` finds the nearest road sample
  for any point; `landform().H(x, z)` is the one height function (road bench, gutter, verge, cut
  face, cliff, valley, far ridges). Two meshes sample it: a road-aligned corridor (fine across the
  road edges) and a polar far mesh, which sinks itself out of sight under the corridor. Keep the road
  dead straight and level for |s| < 26 (the car drives in and out along it) and the lay-by verge on
  the hill side (the hero camera stands there).
- Fuji (v4.29): `layby(s)` is the hill-side lay-by's depth and `terrace(s)` the blossom shelf below the road.
  Keep the sight line from the lay-by past the car to `FUJI` clear: no props at x 6 to 22, z -2 to -24.
  `js/fuji-meet.js` holds the buildings and props: one mesh coloured per vertex (`Solid`) and one for everything
  printed or made of cloth (`Prints`, one atlas; `fx` = sway, phase, night glow, kind). Lettering comes from
  `js/kanji.js` (outlines of only the characters used). `js/fuji-life.js` holds what moves, nearly all of it
  in shaders from one clock, `X.time`; `X.night` (0 to 1) lights everything after dark. There are no extra real
  lights: pools on the ground are in `POOLS`, and lamp panels in `envScene` light the paint.
- Each scene's ambience plays in its own `room` (`Ambience` in sound.js). Connect new sounds to `this.out` or through
  `_voice`, never straight to the bus, or they won't fade with the scene.
- A scene may offer `life` (`update(dt, camera, carId, calm)`; `hold = true` stops it for checks), `ground(x, z)` and
  `solids` (boxes `[x0, x1, top, z0, z1]`). `loop()` in main.js draws a living scene at 30 fps, lets it rest after 65-75 s
  untouched, and never redraws shadows for it. `landKeepOut` keeps the camera out of ground and solids.
- `web/assets/scenery/meet.bin` (1 MB) is four light copies of the game's own cars, made by `tools/bake-meet.mjs`
  (needs meshoptimizer: `MESHOPT=<dir>`). Bake again if those cars' bodies change. It isn't in `CORE`.
- `js/scene-workshop.js`: static props are merged per material (`buckets`) to keep draw calls low.
  The reflection environment is a simplified copy of the room with bright lights (`envScene`); the
  light controls recolour it through `rig.apply` and `_rebuildEnv`.
- Keep the turntable and bay lines, the `Ground` names and the y = 0 floor: the car, its contact
  shadow and the tests depend on them. The camera's far plane is 6500 m for Fuji's distance.

## Shadows (v4.6)
- Shadow maps are always on (`PCFSoftShadowMap`) but redrawn only when needed:
  `renderer.shadowMap.autoUpdate` is false. `requestRender()`, any car animation, a scene switch,
  `applyLight` and each pass of a cross-fade set `needsUpdate`. Camera moves don't (the controls'
  change listener only sets `dirty`), because the shadows don't depend on the camera.
- Fuji: `rig.sun` is the only caster, with a 60 m box round the car (2048 map). Below the horizon
  `_fujiLight` moves it to the moon's direction and colour. `shadow.intensity` softens shadows at low
  sun. Casters: the car, the corridor terrain, rails, props and modelled trees. Land materials use
  `envMapIntensity` 0.45, because sky light isn't shadowed and would wash the shadows out.
- Workshop: `rig.key` casts over a 12 m box (1024 map, intensity 0.75).
- Car meshes cast unless transparent or additive (glass doesn't block light); all receive. Decals
  receive. The soft contact shadow under the car stays as ambient occlusion.
- Shadow cameras also see layers 1–2. Photo Mode's mask puts the car on them, as well as layer 0.

## Home (v4.12)
- `scene-home.js`, `buildHomeGen(renderer, sky)`, wrapped by `homeGen` in scenes.js (exposure 1.05,
  `cloudCover` 0.55, a light haze so the town 1.5–2.5 km away stays visible). `s.sunAz` (degrees) turns
  `_fujiLight`'s sun for a scene; Home uses 75 so the late sun lights the drive.
- Layout: 0.05 m per pixel of the aerial, turned so the car is at the origin facing -z, the garage
  behind it (+z), the turning head and the lane on -z. Compass: -z is east (the garage door), +x
  south. The house is built in its own frame (front towards -z) by `homeHouse` and turned by `HOUSE`
  (rotation -90°) to face south: its back (French doors, cream gable) faces the drive across the side
  garden, its door-wing gable faces the road in line with the garage door, and its front faces
  away. The side garden's wall (1.45 m) runs from the garage along the back of the bark bed (with a
  splayed corner) to the side gate at the corner of the house (dark boards, half-moon top, timber
  frame), then turns towards the road; a sandstone path runs from the front door up the east side
  to the gate, with stepped sleeper beds (`slT`) and sleeper steps between it and the road.
- `landform()` is radial about `C`: `roadH` (the road falls 5% from the turning head towards the
  front of the house), a level terrace for the house (`PLOT`, `PLOT_Y`), a brow, then the valley
  (`-44 * (1 - exp(-(r - 44) / 55))`) and the far side's rise, all the way round. `polar(deg, r)`
  places things by bearing; `SOUTH` is the bearing of south. There are no neighbouring houses: the
  villages and towns (`town()`) ring the far side, the biggest to the south with the spire and the
  warehouses, as seen from the front windows.
- Ground: one polar mesh. What covers it comes from a splat map: three 1024² canvases over
  64 m x 64 m, one material per channel (block paving, gravel drive, asphalt, bark, sandstone, red
  pavers, brick border, soil; none = lawn), drawn as plan shapes in `splatMaps()`. The
  material textures share one `DataArrayTexture` (albedo) and one for normals, so the shader stays
  within the texture units. Block paving is a 45° herringbone of 200 x 100 mm blocks (1.6 m tile).
  Fallen leaves are procedural (`LEAF_GLSL`), also on the lane.
- Buildings come from small helpers: `wallFrame` (a wall's local frame), `holedWall` (extruded
  with real openings), `windowUnit`, `doorUnit`, `gableRoof`, `hipRoof`, `gableTri`, collected by
  `Parts` and merged per material.
- Plants: leaf cards on the tree leaf atlas with vertex tints (`bush`, `tufts`); a loose ring of
  modelled trees round the brow; baked impostors for the woods, the hedgerows and the town's trees; the
  town is two InstancedMeshes (walls and roofs with instance colours).
- `hero_home` frames the car from the turning head with the back of the house over the wall. Ambience `_home()` with `woodPigeon`.
- Props (`home-props.js`): `bikes()` builds each bike upright from a few numbers (wheel radius,
  wheelbase, size `k`, colours, extras such as the cable lock), turns the bars about the head tube,
  lays it on its non-drive side and drops it onto the ground; keep them at |x| > 1.7, clear of the
  cars' drive line at x = 0. `barbecue()` places the smoker, pizza oven, chiminea, planter and gas bottle on the
  back patio. Materials are in `PROP_MATS`.
- Photo Mode slider focus: `phSlider` rows enter solo on their first `input` during a press
  (`soloStart`), which marks the row `.solo` and its ancestors `.solo-path`; `#photoUI.solo` CSS fades
  every non-path sibling, the top bar, tools and shutter. Any pointerup/cancel or blur ends it.
- Zoom: `zoomLimit()` in main.js lets the camera pull back to 30 (42 in Photo Mode) in outdoor
  scenes, 9 (16) in the workshop; call it whenever the scene changes.
- Privacy: no house number, street name or number plate in the scene, the repo or the docs.

## Whilton Mill (v4.11)
- `scene-whilton.js`, `buildWhiltonGen(renderer, sky)`, wrapped by `whiltonGen` in scenes.js (its
  envScene, exposure 1.05, `cloudCover` 0.45, a denser, nearer haze). It shares Fuji's sky shader and
  `_fujiLight`, so the time of day and stars work the same way. `SKY_UNIFORMS.cover` thickens the
  clouds; `_fujiLight` sets it from `s.cloudCover` (0 for Fuji).
- The layout is a closed centripetal Catmull-Rom through points traced on the aerial (`RAW`, in
  pixels; 0.118 m per pixel), turned so the pit straight runs along z and the car is at the origin
  with the centre line 0.9 m to its right. The pit apron and clubhouse are on -x. Each 0.5 m sample
  carries a frame, a smoothed curvature, kerb weights (inside the tighter bends, outside the
  tightest) and a racing-line offset. A chamfer distance field (0.5 m) drives the worn verges,
  ground flattening and the placement of tyre walls and trees.
- Track ribbon: concrete in 4.5 m bays, rubber on the racing line, red and white kerbs painted on,
  a chequered start line, damp patches that shine. Ground: mown grass with stripes, earth at the
  verges, and a patchwork of fields with hedge lines beyond about 150 m.
- Karts: six, built from extrusions and tubes, merged by material; liveries teal (geometric) or red;
  numbers from one atlas. Tyre walls: one InstancedMesh of lathe tyres. The oak (`oak` in
  scenekit's SPECIES) uses leaf atlas rows 2–3 (green); the atlas is 4 rows now, so card v is
  row / 4. Fuji's trees use rows 0–1 as before.
- `OUTDOOR` in main.js lists the sky-lit scenes for Photo Mode's time-of-day controls.
  `hero_whilton` frames the car from the track side (side +1).
- Ambience `_whilton()` in sound.js: a breeze bed, birdsong, rooks, and `kartPass`, a synthesised
  single-cylinder that swells, pans past and fades.
- Trademarks are left off: the podium board carries plain lettering and the banner has no brand.


### Wet track (v4.15)
- `trackMaterial` paints the wet: `tPud` (standing water) and `tDamp` (sheen) from three scales of
  `tMacro` plus a crown bias (water to the edges) and a dry line along `vRL`; four hand-placed `blob`
  puddles sit where `hero_whilton` sees the car in them (world coords, around the origin).
  Puddles: albedo darkened, roughness .035, normal map flattened, extra `getIBLRadiance` (the sky),
  and the planar car reflection mixed in at `opaque_fragment`.
- `puddleReflector()`: `track.onBeforeRender` renders only the car (scene children with
  `userData.isCar`, set in car.js) and the scene's lights, on layer 4, from the camera mirrored in
  y = 0.004, into a half-float target of at most 1200 px on its long side (≤0.6 × the buffer).
  Clear alpha 0, so the puddle mixes by the target's alpha; five taps soften it. Skipped for
  override-material passes and when the camera is below the water. It costs one extra draw of the
  car per frame, and only while the track is drawn.
## Launch and preload (v4.10)
- Three stages, kept apart: the logo sequence (splash.js: tap, draw, rev, thud, zoom; it never waits
  and carries no loading indicator), then the loading page (`#loadPage`), only if anything is still
  loading, then the garage. `onZoom` in main.js picks where the zoom lands: `revealApp()` if
  `isReady`, otherwise `showLoadPage()`, which holds (ring spins on the compositor, the number moves
  between steps, at least 0.9 s on screen) and then fades into `revealApp()`. Music and ambience start
  when the garage appears.
- `preloadAll()` starts as soon as the app opens, so the time the Start button waits counts. It runs in
  small steps (`gate`), which pause from the tap until the logo has zoomed away (`launchOverP`), so the
  sequence stays smooth. A late tap therefore usually skips the loading page. An app switched away and
  back is never relaunched (no splash, nothing to load). After iOS discards it, the cars come from
  the offline cache, but the shaders are compiled again.
- What it does: the other cars' GLBs download (`fetchCar`, with progress) and are set up (`loadCar`
  parses the fetched bytes); `backdrops.buildAll(onStep, gate)` builds both scenes; `warmAll()`
  compiles every shader: each car in each scene with everything shown (all parts, kits, tops, lamps;
  `frustumCulled` off), every paint and wheel finish on the real materials (`compileAsync`, for
  the screen and a render target), a decal, Photo Mode with every pass and every particle, each scene
  change both ways and one cross-fade each way. `data-preloaded="1"` on <html> when done.
- Why the scene change both ways: three.js draws a frame's shadow maps before it updates the light
  list, so the first frame after a scene change draws shadows with the previous scene's lights, which
  are separate shader variants.
- The exhaust-pop light always rides on the car on show (dark until a pop), so the light count,
  and every shader, is the same whatever exhaust is fitted.
- A warm-up decal's material is kept (`warmKeep`): disposing it would release its shader.
- A tap on Start that lands mid-step waits for that step. The longest steps are the first draws, where
  the GPU links that pass's shadow shaders (about 2 to 4 s under software rendering here). Phone
  timing has not been measured.
- `tools/preload-checks.mjs` counts GPU programs: none may be added by scene switches, car swaps,
  finishes, parts, kits, roofs, lamps, underglow, decals or Photo Mode after launch. Known gap: a car
  swap started during a scene cross-fade can still compile one small shadow shader.
  `tools/launch-checks.mjs` covers both paths: a quick tap lands on the loading page, and a late tap
  goes straight into the garage with no long frames while the logo plays.
- Under software rendering the full preload takes about 60 to 90 s (tests wait up to 300 s for ready).

## Body kit glass (v4.18)
- `web/js/kitlock.js`: `glassChip()` dresses the Body kit chip in frosted glass. Taps 1 to 4 crack it
  (seeded cracks from the first tap point; each segment shows from tap n) and never change the
  tab; tap 5 shatters it into clip-path shards that fly off with gravity, then `kitSplash()`
  explains kits. Unlock is in localStorage `charcars.kitsUnlocked`. A fitted kit unlocks it, and test
  browsers (`navigator.webdriver`) skip it unless the URL has `?kitlock`. The sounds are
  `sfx.glassCrack(n)`, `glassShatter()` and `kitUnlock()`.
- Splitter endplates (`cc_var_front.make_splitter`, `endplate_end`): a yz-plane plate at the plate's
  outer end (`xe`), its top sampled 31 times and kept in front of every front bumper (`fy`, 2 mm
  steps, the lower of each neighbouring pair), and never above the plate top under a bumper. fs09
  hangs its dive planes on the endplate's outer face, ahead of every bumper's corner.
- Splitters and dive planes follow the bumper (v5.1): `splitter_line` is its bottom edge and `corner_line` its plan
  outline at a height, both as points with outward normals. `canard()` lofts a dive plane along that line.
- Alloys: `rooted()` carries a rim-reaching spoke out under the lip (r 0.2315), so no gap shows.
- Home: `homeFit()` and `homeKeepOut()` keep the camera at z <= 4.7 (4.95 when orbiting); the
  garage's front wall is at z = 5.4.

## Sound clean-up (v4.16)
- audio.js installs a janitor on AudioNode connect/disconnect and on every source's start(): when a
  source ends it is disconnected, then each node downstream with no inputs left, stopping at nodes
  marked long-lived. Long-lived nodes are those made inside `keepNodes(fn)`: `_initNodes()` (buses,
  reverb, waveshaper) and `Sound.ready()` (music, ambience and effects outputs). Anything made
  elsewhere is treated as one-shot. A new node that must outlive the sounds feeding it has to be made
  inside `keepNodes`, or it will be unplugged when its first input ends.
- Check: count nodes whose recorded outputs are non-empty across many car swaps (it should stay flat).

## Garage sheet (v4.17)
- `#library` is full screen and slides up from below (`.closed` = translateY(100%)). `openLibrary()`
  builds the list, then removes `.closed` two frames later, so the slide never starts in the frame
  that builds the cards. `reshootOld` waits 1.1 s, until the slide is over. The sort button
  (`#garSort`) sits outside the scrolling filter chips, so it is never cut off.

## Garage portraits (v4.16)
- `studioShot(root)`: swaps the workshop backdrop in (as `renderFade` does), draws the car from
  `_tdir` (three-quarter front) into a 2:1 scissored corner of the canvas, framed from the visible
  meshes' box, copies it to a 640×320 JPEG, restores the scene and draws the view again, all in one
  task. `thumb()` reshoots only when `thumbDirty` (set by `commit()`) or `thumbV !== THUMB_V`.
  `reshootOld()` dresses idle cars (`dress()`) to photograph old builds while the garage is open.

## Mirrored decals (v4.24)
- `decal.mirror` draws a second copy from the same data (`mirrored()` in `js/decals.js`); nothing extra is
  saved. `build.mirror` is only the default for new decals (since v4.28 each decal has its own switch).
- Text and roundels are never flipped. On the bonnet, roof and bumpers a decal stays single while it
  crosses the centre line. Decals are placed in their panel's own space, so open doors don't matter.

## Staying cool (v4.23.1)
- The view is drawn on demand: with the engine off and nothing moving, **zero** frames may be drawn
  (count `renderer.info.render.frame`). Anything that keeps `anim`/`dirty` on for good heats the phone
  until iOS slows it down; it shows as a frame rate that sinks and only recovers after a minute away.
- `audio.borrowed`: the app itself started the engine (`start({ borrow: true })`: car swaps, previews) and
  must stop it. Never use `audio.running` alone to decide whether the player wants the engine on.
- `js/pace.js` picks the resolution from frame times (pure logic, run it in node); `paceView()` applies
  it. It gives up for a minute when fewer pixels don't help (Low Power Mode caps pages at 30 fps).

## Per-car behaviour (`web/js/cars.js`)
- `doorAxis: 'x'` scissor doors; `bootAxis: 'y'` a side-hinged tailgate; `names` / `panels` rename slots
  and paint panels in the UI (`slotName`, `panelName`); `geo.fit` pulls whole-car views back for a tall car.
- `lift` (metres): the Stance height slider raises the body instead of lowering it. `LiveAxles` and
  `Springs` stay with the wheels, and `setStance` stretches `Springs` (0.20 m long at stock height).
- Every Blender material name needs an entry in `materials.js`; the console logs `unmapped material` if not.

## Garage and showroom (v4.15)
- `#library` is a list of `.gc` cards (`renderLibrary`): filters (`garView`) show once there are 2+
  builds; the last item is `.gc-new`, which calls `enterShowroom()`. The modal opens and closes with
  the `.closed` class (no snapping).
- Showroom: `body.showroom` slides `#topbar` and `#sheet` away; `#showroom` holds the arrows, the
  title (`SR_TITLES`: per-car DOM + CSS animations `.t-rocket` / `.t-ronin` / `.t-kitsune` / `.t-outlaw`) and
  Start/Back. `srPump()` serialises everything: each car is a `stockBuild(..., id)` with
  `preview: true` (`Garage.save` ignores previews) brought in by `switchCar(id, { build, fast, quiet,
  view: 'showroom' })`. Start drops `preview`, names it `garage.freshName()` and saves it; Back
  switches to the build it came from.
- `switchCar(id, opts)`: `opts.build` may be the same car (it drives out and back in).
- Stock paint is `STOCK_PAINT` (gloss white) for every car; a new install seeds one stock Rocket.
- Display fonts (OFL, licences in web/fonts): Racing Sans One, Yuji Boku and Mochiy Pop One
  (and Yellowtail, Monoton and Black Ops One, whole Latin sets),
  subset to just the letters used (`unicode-range`). Add a letter, re-subset (fontTools).

## Welcome tour (v4.7)
- `web/js/tour.js`: a welcome card, then spotlight steps (car, `#tabs`, `#btnMenu`).
  It runs 1.3 s after the launch settles when `localStorage['charcars.toured']` is unset, and
  stores `done` or `skipped`. main.js's `startTour()` passes the hooks (the car's screen box,
  a drag listener on OrbitControls, the slow auto-turn). The Garage's Replay button resets it.
- Outside the spotlight a full-screen layer swallows taps; on the car step that layer gets an
  even-odd `clip-path` hole so drags reach the canvas. Captions are placed clear of the spotlight.
- Automated browsers (`navigator.webdriver`) never see it unless the URL has `?tour`, so the other
  suites are unaffected. `tools/tour-checks.mjs` drives it; check 420×912 and 375×667.

## Photo Mode
- `js/photofx.js` is the post-processing chain, used only in photo mode and for captures:
  1. Scene to an MSAA half-float target with depth.
  2. Car mask: body on layer 1, wheels on layer 2, rendered with flat override colours.
  3. Motion blur: background streaks along the car's screen-space travel (`car.forward`), and
     rotational blur on the wheels (`car.wheelRadius`).
  4. Depth of field: one-pass golden-angle gather with bokeh shapes.
  5. Particles: drawn after DoF as per-particle bokeh sprites, occluded by scene depth.
  6. Bloom, then the final pass (tone mapping, filters, vignette, grain, chromatic aberration).
  
  Keep the normal garage view on the plain renderer; it must stay cheap.
- Lighting lives in `scenes.js` (`applyLight`).
  - Workshop: kelvin, tint and brightness.
  - Fuji: time of day drives sun and moon position, sky keyframes (`SKY_KEYS`) and the stars.
  - The environment map is rebuilt, throttled, so reflections match.
- Lamps: `car.setupLampLights()` adds real spot lights for the headlights and point lights for the
  taillights, at intensity 0, so toggling never recompiles shaders. `build.fx.tail` follows
  `build.fx.lights` until it is set on its own.
- The result viewer (`#photoResult`) caps the picture's height to the screen minus its chrome, so
  Done and the × always stay on screen on every phone and in landscape. Done, the ×, a backdrop
  tap and Escape all close it. `tools/result-checks.mjs` checks this; run it at several sizes
  (e.g. `VW=402 VH=874`, `375 667`, `874 402`).
- The photo panel (`renderPhotoPanel`) keeps its scroll and each chip row's scroll across rebuilds
  (`phMem`). Options that come and go are built as invisible `.ph-layer.ghost` layers in the same
  grid cell (`.ph-stack`), so the panel is always the size of its largest state. Panel children
  are `flex:none`: they must never shrink, or they spill over the tool tabs.
  `tools/jump-checks.mjs` taps options in every scrolling row of the sheet and of each photo tool,
  and fails if anything moves. It also checks the panel stays above the tabs. Run it at 375×667
  and 402×874.
- Settings persist in `charcars.photo` and `charcars.light`. `tools/photo-checks.mjs` checks every
  tool and screenshots each effect.

## Testing
```
cd tools && node serve.mjs .. 8099 &
node apptest.mjs ../test-shots [script.mjs]   # Chromium, 390×844, touch; VW/VH env to resize
VW=420 VH=912 node apptest.mjs ../test-shots v3-checks.mjs   # iPhone Air portrait UI checks
# WebKit (WebKitGTK MiniBrowser over WebDriver):
#   apt-get install webkit2gtk-driver xvfb
#   Xvfb :99 & DISPLAY=:99 WebKitWebDriver --port=4444 &
#   DISPLAY=:99 node webkit-test.mjs ../test-shots
```
`window.__charcars` exposes the car on show, garage, framing, `switchCar` and capture helpers for
tests. `VW=420 VH=912 node apptest.mjs ../test-shots car-checks.mjs` runs the multi-car checks.

## Stock faces and the loading messages (v4.19)
- `blender/cc_faces.py` draws each car's factory lamps (`EYES`, `TAILS`) and the mouth shapes
  (`grin()`); the matching bumper and grille are `fb00` and `gr00` in each car's parts file. A lamp
  whose skin should join the bodywork uses `masked()`. Leave a hair's gap to the grille: skins that
  overlap fail the "headlights vs grille" check.
- Quick look while designing: `CC_CAR=<id> CC_CODES=00,03 python blender/build_car.py` builds only the
  designs ending in those numbers, with no kits and no checks, to `blender/out/<id>-quick.glb`.
  `tools/look.mjs` renders it (raw and quick GLBs only: the preview page has no meshopt decoder).
- Loading page: `loadStage` / `loadPark` in `main.js` say what `preloadAll` is doing; `LOAD_MSGS` holds
  the lines for each stage and `loadMessages()` cycles them. New car: add nothing, its name is used.
- Garage portraits carry `THUMB_V`; bump it when a stock car's looks change so they are re-shot.

- The app draws only the front of a face; `tools/preview.html` and the Blender sheets may draw both. Look
  at new lamps in the app itself, with the lights on. A headlight frame (`LampFrame.M`) is left-handed, so
  `Lamp.at` flips what it places. `lens_beam` is the lens that glows (`setLights`).
- `?quick` opens the app without the launch warm-up in test browsers, for quick screenshots; run
  `tools/preload-checks.mjs` without it after changing materials or `warmAll`.

## Pictures on the car (v4.25)
- `js/pics.js`: a decal of kind `image` holds only a picture id (`d.pic`) and a trim (`d.cut`). The picture
  itself (at most 1024 px, JPEG, or PNG if see-through) is in IndexedDB `charcars-pics`. It must never be
  sent anywhere: the splash (`picSplash`, once, `charcars.picsOk`) promises that.
- `loadPics(build)` before drawing a build off screen (garage portraits); on screen a decal redraws itself
  when its picture arrives. `tidyPics` drops unused pictures at launch only.
- Pictures are never flipped on the mirrored side, as they may have words in them.

## Arches on low noses (v4.25)
- `ArchSkin` in `cc_var_side.py` walks outward along the body from the arch's edge, so an arch follows a wing that
  folds flat over the wheel. The profile is scaled to the room before the bonnet and door lines. Since v5.1 every
  car's arches use it: `arch_flare()` lofts a flare on it, `louvre_panel_at()` lays vents in the panel.
- `ARCH_WRAP = True` in a car's spec (Razor, Kitsune) is for a bonnet line within about 120 mm of the front arch. It carries
  a body kit's front swell over the wheel (`over` in `cc_kits.py`) and leaves out the stock arch moulding.

## Memory (v4.27)
- iOS closes a page that holds too much memory, with no error. Anything made per scene change, per slider
  step or per swap must be freed.
- `pmrem.fromScene()` returns a render target: dispose the target, never its `.texture` (that frees nothing).
  `Backdrops._setEnv` does it. A scene's environment map is only rebuilt when the light has changed (`envKey`).
- `photoFX.dispose()` and `backdrops.trim()` run after the launch warm-up, on leaving Photo Mode and after a
  scene fade. three.js makes the targets again by itself on the next draw; the shaders stay compiled.
- Splashes (`.ks`): one opaque background layer. No `backdrop-filter` over the 3D view, no animated layers
  bigger than the screen.

## Stickers (v4.28)
- `js/surface.js`: the car's skin as flat triangle lists in chunks with boxes, in "rest space" (the body's
  own space with every hinge and lamp lid shut). `cast()` is the fast raycast (glass, wheels and trim block
  it), `wrap()` lays a picture on: clips the triangles under it, drops faces turned away (`minZ`) and
  anything lying more than 12 mm under something else. A few milliseconds, so it runs live in a drag.
- Each piece of a decal is a child of the panel mesh it lies on, so it follows hinges, lids and hidden parts.
  After changing which parts are on show, call `decals.rebuildAll()`.
- Saved data is as before (`panel`, `p`, `n` in the panel's pivot space, `size`, `rot`) plus `wrap: true`.
  Without `wrap` a decal is an older one: cut to its own panel. `decals.put()` sets it.
- `js/stickers.js`: touch handling. It listens on the canvas in the capture phase, ahead of OrbitControls,
  and turns those off only while a sticker is held. `tick()` does at most one placement a frame; `draw()`
  moves the outline after each drawn frame. `rot` on flat panels is measured from the nose; crossing onto one
  keeps the sticker the same way up (`upright`).
- Looking straight down, the near plane moves in to cut away lights and beams above the car (`loop()`).
- `#ver` shows only until Start is tapped.
- `js/texcare.js` (v4.28.1): on an iPhone some Home textures came up empty, which leaves a surface black
  (seen once, not reproduced; short memory is the likely cause). `sendPictures()` uploads a scene's textures gradually before its first draw; `healPictures()`
  reads each one's smallest mip back and uploads empty ones again (after launch, on a scene change, and when
  the app returns). Keep CPU copies of textures: healing needs them.

## The Playground (v5.0)
- Files: `js/play.js` (the conductor: flow, steps, camera, drag strip, laps, scores), `play-ride.js` (the car's physics and
  each car's tune), `play-world.js` (the island and its toys), `play-damage.js`, `play-fx.js`, `play-sound.js`, `play-ui.js` and
  `css/play.css`. All of it loads only when the Playground is first opened.
- Physics: Rapier 0.14 (Apache-2.0), vendored in `web/vendor/rapier/` (2 MB). It is NOT in `CORE`; `sw.js` keeps it in the
  lasting cars cache and main.js fetches it quietly 9 s after launch. A new version needs a new file name.
- `playHooks` in main.js is the only way in and out. `take(id)` makes that build current and hands over its car;
  `_borrow()` / `_return()` in play.js must put back everything they change (lights, shadows, wheels, materials, flames), because
  it is the garage's own car. While `playing` is set, main's `loop()` and `resize()` do nothing else.
- Fixed 1/60 s steps, drawn in between. `ride.held` means the world is carrying the car (loop, cannon): skip `ride.step`.
- The car is four sprung rays under one box, not wheels with colliders. Tunes are in `TUNES`; part levels nudge them.
- Damage is a shader: up to eight dents on clones of the body's materials. The clones share `clippingPlanes` by reference
  (the Kitsune's door glass depends on it).
- Smoke and glow sprites are pulled towards the camera in depth, so the ground doesn't cut them in a hard line.
- Saves: `localStorage['charcars.play']` (stars, records, drag level, best lap's ghost).
- Checks without a browser: `node --import ./tools/three-node.mjs tools/play-world-checks.mjs [car ...]` sends robot drivers
  round every attraction; `tools/play-physics.mjs` measures the cars on a flat pad.

## Final polish (v5.1)
- `CC_CHECK=1` with `CC_CODES=...` runs the fitment checks on just those designs. A failure names where the clash is.
- `cc_shape.cut()` pockets are closed shells with a back. Never leave an opening that shows the ground through the car.
- Panels lying just behind the paint (`under`, `arch_liner`, `interior_main`) use `BEHIND`, a small depth offset in
  `materials.js`. Without it single dark pixels flicker through the bodywork.
- Scene cards show `web/assets/scenery/<id>.webp`, shot from the app's own scenes. A new scene needs one, listed in `sw.js`.
- Photo Mode opens without moving the camera (stepping back put it in a tree at Home): `enterPhoto` picks the lens that
  keeps the car's size, and `exitPhoto` restores the camera. Check the opening shot in every scene, not just the workshop.
- Three.js compiles a separate shader per material side. In a scene's `envScene` use plain front-sided materials for things
  that only show at night, or the first dusk compiles one (`preload-checks.mjs` counts them).
- Browser checks take minutes under software rendering. `launch-checks.mjs` loads the app three times: allow ten minutes.

## Fisheye (v5.2)
- Two parts. `fishEye(fn)` in `main.js` moves the camera in and widens it while `fn` runs, so the middle of the car keeps
  its size and its near end swells; it stops short of the bodywork and puts the camera back afterwards. `renderPhoto` then
  draws through a still wider lens (`fishM`), and the last pass in `photofx.js` bends that picture back.
- Anything that turns a screen point into a ray, or a 3D point into a screen point, in Photo Mode must run inside
  `fishEye()` and use `fishScale()` (see the tap to focus and `carFocus`).
- With the fisheye on, the buffers are 1.25 times bigger with half the antialiasing samples (`fishSS`): about the same memory.

## Scene changes (v5.2.1)

- Every change of scene on show goes through `sceneMove()`, never `zoomLimit()` + `frame()`: the scenes have different limits,
  and a limit put on at once is a camera snap. `sceneMove` works the whole way out first (`tween.path`): it eases inside
  the new scene's limits while the old picture fades. Until it arrives, `homeKeepOut`, `landKeepOut` and
  `controls.maxDistance` are held off. `tools/scene-move-checks.mjs` guards it.
