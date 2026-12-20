# CharCars: working rules

CharCars is Charlie's 3D car-customisation garage, a Wardstar Games app (accent `#FF842B`).
It is a standalone, buildless static web app with its own URL, manifest scope and local save data.

## Hard rules
- Keep CharCars independent. Do not bundle it into a shared portal, share a manifest scope or
  storage with the sibling apps, or touch either GTA project.
- HTTPS hosting only. No accounts, no paid services, no analytics, no third-party requests at runtime
  (fonts, three.js and the model are all served from this folder).
- Do not substitute sprites or placeholder models for the Blender car.
- Bump `CACHE` in `web/sw.js` on every release, or phones keep the old version.

## Layout
- `web/`: the deployed site and nothing else. `index.html`, `css/`, `js/`, `vendor/three` (r170),
  `fonts/` (OFL), `icons/`, `assets/charcars.glb`, `manifest.webmanifest`, `sw.js`.
- `blender/`: the car source.
  - `build_car.py` rebuilds everything from scratch: body, details, wheels, 9 slots × 10 variants,
    the automated fitment checks, `charcars.blend` and `charcars-raw.glb`.
  - `cc_*.py` are its modules.
  - `fitment.json` holds the shared fitment dimensions for future base cars.
  - `fitment_report.json` holds the last check run.
- `tools/`: dev-only. The static server, the Playwright mobile test, the WebKit WebDriver test,
  icon rendering and `preview.html`.
- Deploy: `main` holds the whole project; `web/` alone is published to the `gh-pages` branch with
  `git subtree push --prefix web origin gh-pages` (Pages: branch `gh-pages`, root).

## Rebuilding the car
Blender runs as the `bpy` 5.x Python module (pip), in a venv at `/opt/bvenv`:

```
python3 -m venv /opt/bvenv && /opt/bvenv/bin/pip install bpy
cd tools && npm install && npm run car   # build + checks + meshopt-compress into web/assets
```

The build must print `fitment checks: N run, 0 failed`. Do not ship a GLB from a run with failures.

## Naming contract (Blender → web)
- Slots are empties `Slot_<slot>`. Variants are `<slot>__<code>`, with a `label` extra. A variant's
  extra parts are its children.
- Slots: `fbumper fb00-09`, `rbumper rb00-09`, `splitter fs00-09`, `grille gr00-09`, `bonnet bn00-09`,
  `skirts sk00-09`, `arches ar00-09` (with a `track` extra that widens the wheels),
  `spoiler sp00-09`, `exhaust ex00-09`.
- Hinges:
  - `Hinge_Door_L/R` (Blender Z ∓62°)
  - `Hinge_Bonnet` (X +52°)
  - `Hinge_Boot` (X −75°)
  
  three.js uses the same signs: Blender Z becomes three Y.
- Wheels: `WheelLib` holds `Tyre`, `BrakeDisc`, `Caliper` and `Alloy__al00-09`, built for the right side.
  The app clones them into `Wheel_FL/FR/RL/RR` and mirrors the left side.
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
- Adding a part: model it in the right `cc_var_*.py` function, add a fitment check in
  `build_car.py`, rebuild, then add its intensity in `INTENSITY` in `web/js/main.js`.
  A new exhaust tip also needs a voice in `EXHAUST_VOICES` (`web/js/audio.js`), and its meter
  level must match how wild that voice sounds.

## Sound
- Everything is synthesised live with Web Audio: no samples and no downloads.
  - `audio.js` owns the AudioContext, the mix buses (`engine`, `music`, `amb`, `sfx`) and the
    engine voices.
  - `sound.js` holds the music, the scene ambience and the mod effects.
- Audio starts on the player's first touch, because iOS requires a user gesture. The top-bar
  button mutes everything.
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
- Turbo flutter, pops and flames are off by default. Keep them opt-in.
- Keep the music subtle: the background bed measures around −42 dBFS RMS.

## UI stability
- `renderPanel()` rebuilds the panel but restores its vertical scroll and every horizontal row's
  position, per tab. Give a row a `data-key` when its contents depend on state (e.g. `opts-<slot>`),
  and add `data-reveal` if it should start at the selected item the first time it is shown.
- The sheet is fixed to the lower third in portrait (`js/sheet.js`). It only changes height when
  the screen width changes or the height changes a lot (rotation), never for Safari toolbars or the
  keyboard. There is no drag handle and there are no side buttons: panels open by tapping the car.
- Top bar: a 3-column grid. Left: the wordmark with the build-name pill stacked under it. Centre:
  the profile picture (`assets/profile-sm.webp`); tapping it grows `assets/profile.webp` to fill
  the screen, and a tap outside the circle shrinks it back. Right: the mute and photo buttons,
  sized (50 px) to match the height of the left stack. `tools/profile-checks.mjs` checks this.
- No helper or explanatory text in the panels. Short feedback toasts are fine.
- The tab bar is a 7-column grid of icon + short label; keep labels to one short word so they fit
  a 56 px column on an iPhone Air (420 px wide).
- Don't move the camera on repeated selections; only slot and tab changes frame a view.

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
`window.__charcars` exposes the car, garage, framing and capture helpers for tests.
