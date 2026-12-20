# CharCars v2

Charlie's true-3D car-customisation garage: one bespoke hot hatch, 100 swappable parts, paint, decals,
sounds, two scenes and a photo mode. It's a Wardstar Games app.

## New in v2
- **Controls panel.** It starts in the lower third of the screen in portrait. Drag or flick the grab
  handle (or the tab bar) to change its size:
  - **Peek** shows one row: the parts, colours, decals or scenes for the current tab.
  - **Third** is the default size.
  - **Full** takes over the whole screen.

  It remembers the size you last used. In landscape it stays docked on the right.
- **Steady UI.** Tapping an option, swatch or tab no longer scrolls the panel or its rows back to
  the start. Picking a part leaves your camera where you put it; only choosing a different slot or
  tab moves the view.
- **Music and ambience.** Gentle generated music plays in the background: lo-fi keys with a soft
  beat in the workshop, and sparse pentatonic plucks at Fuji. Each scene has its own ambience:
  - **Workshop:** room tone, light hum, ratchets, clanks, an air gun and the compressor.
  - **Fuji:** wind, birdsong, cicadas and the odd crow.

  Each layer has its own switch and volume in the Sound tab.
- **Workshop sounds.** Each change you make has its own sound:
  - Paint makes a spray hiss and alloys get the wheel gun.
  - Bumpers, bonnets and spoilers make bolt ratchets and panel clunks.
  - Grilles make clip snaps, and splitters and skirts get a driver.
  - Exhausts make a pipe clank, and decals a peel and squeegee.
  - Plates make screws, and doors make latches and thunks.
  - Scenes, lights and the photo shutter have their own sounds too.
- **Exhaust voices.** Each of the 10 exhaust tips has its own tone, from a quiet OEM hum (01) to an
  unhinged metallic race-cam snarl (10). The meter on each tip matches how wild it sounds. Tap one
  in the Sound tab to fit it and hear it.
- **Extras off by default.** Turbo flutter, pops and bangs, and flames start switched off; turn them
  on in the Sound tab. Builds saved by v1 are switched off once, on upgrade.
- **New app icon.**

## What's in v1
- **The car.** A bespoke 3-door hot hatch modelled in Blender from a script. It has a cabin, an engine
  bay and an underside. The doors, bonnet and boot are separate objects on hinges, and each paintable
  panel has its own material.
- **Parts.** Every slot has 10 options, each modelled separately: front bumper, splitter, grille,
  bonnet, wings/arches, side skirts, rear bumper, exhaust tips, spoiler and alloys. The automated
  checks (240) pass, including:
  - doors, bonnet and boot opening against every compatible part
  - exhausts in every rear bumper
  - splitters under every front bumper
  - tyres on every track width
  - lamps against bumpers and grilles
- **Paint.**
  - Paint the whole car, or each of 13 panels on its own.
  - Finishes: gloss, metallic, pearl, candy, satin, matte, chrome, carbon and forged carbon.
  - Wheel colour, wheel finish and lip, plus calipers.
  - Window tint, and seat, dash and stitching colours.
  - Headlights.
- **Plates and decals.**
  - UK-style front and rear plates with editable text.
  - Text and shape decals with colour, size, rotation, flip, drag-to-move and nudging, on the
    panel you choose. They ride with the doors, bonnet and boot, and appear in photos.
- **Sound.** Stationary engine with start, rev and blip, optional turbo flutter, overrun pops and
  bangs and exhaust flames, and mute.
- **Scenes.** A workshop and a Mount Fuji pass. Silverstone, Whilton Mill and London are listed as
  coming later.
- **Garage.** A local library: save automatically, open, duplicate, rename and delete builds. It
  comes seeded with "Dad's terrible spec", which you can edit.
- **Photo Mode.** Hides the UI, gives free camera and lens control, and exports a clean PNG through
  the share sheet where supported, or Save image plus press-and-hold as a fallback.
- **Launch.** A cold-launch splash that respects reduced motion. Home Screen icons at 180, 192 and
  512 px, standalone manifest, and an offline cache.

## Run locally
```
cd tools && npm install && node serve.mjs .. 8099
# open http://localhost:8099/web/
```

## Deploy (GitHub Pages, free HTTPS)
The site is only the `web/` folder, published to the `gh-pages` branch:
```
git subtree push --prefix web origin gh-pages
```
In the repository, Pages is set to deploy from branch `gh-pages`, folder `/ (root)`.

See `AGENTS.md` for the build pipeline and conventions.
