<!-- space-planner · README styled per stanisic-dev README-STYLE.md -->
<p align="center">
  <a href="https://stanisic-dev.github.io/space-planner/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="docs/media/banner-light.png">
      <img alt="space-planner — To-scale 3D room planner in the browser" src="docs/media/banner-dark.png" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/stanisic-dev/space-planner/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/stanisic-dev/space-planner/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/space-planner/releases"><img alt="Release" src="https://img.shields.io/github/v/release/stanisic-dev/space-planner?style=flat-square&color=ff8a3d"></a>
  <a href="https://github.com/stanisic-dev/space-planner"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white"></a>
  <a href="https://threejs.org"><img alt="Three.js" src="https://img.shields.io/badge/Three.js-r187-111?style=flat-square&logo=threedotjs&logoColor=white"></a>
  <a href="https://stanisic-dev.github.io/space-planner/"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-ff5a1f?style=flat-square&logo=googlechrome&logoColor=white"></a>
</p>

# space-planner

**To-scale 3D room planner in the browser**

> **A Vendreel project.** Originally published at [stanisic-dev/space-planner](https://github.com/stanisic-dev/space-planner) by Stanišić and mirrored here by Stefan Ristić ([esardev](https://github.com/esardev)), co-founder of [Vendreel](https://vendreel.com). The commit history and the MIT license are unchanged.

Draw a floor plan in metres, put doors and windows in the walls, furnish it, then orbit around it or walk through it
in 3D. Every wall has a real length you can type, every piece of furniture has its real size, and the planner tells
you when a sofa blocks a door or a wardrobe goes into a wall. No account, no upload, no backend: the plan lives in
your browser and in the link you share.

<p align="center">
  <a href="https://stanisic-dev.github.io/space-planner/"><img alt="Open the live demo" src="https://img.shields.io/badge/%E2%96%B6%20%20Live%20demo-stanisic--dev.github.io%2Fspace--planner-ff5a1f?style=for-the-badge"></a>
</p>

![space-planner — draw a balcony, add a door, furnish it, switch to 3D, change the light and walk through](docs/media/hero.gif)

[Full clip (MP4)](docs/media/hero.mp4)

## Background

At [Vendreel](https://vendreel.com) we build cinematic, spatial presentations for architecture, interiors and real
estate, and the planner studio there is where this started: people want to see whether their room actually works —
where the bed goes, whether the door still opens, how it feels in the evening — before anyone renders anything.

This repository is that idea rebuilt from scratch as a small, standalone, browser-only tool with its own tests. The
interesting part is not the 3D. It is the plan model underneath: walls as a planar graph, rooms found by walking its
faces, openings that stay valid when you stretch a wall, snapping that knows about corners, angles and T-junctions,
and collision checks that run on every edit. All of that is pure TypeScript in `src/core`, covered by unit tests, and
the 2D editor and the 3D scene are just two views of it. It contains none of Vendreel's code, data or prompts.

## What it does

| | |
| --- | --- |
| **Draw** | Walls corner by corner or a rectangle in one drag. Type an exact length while drawing (`3.5`, `350 cm`, `3 m 20`, `2400 mm`, `12'6"`). Corners snap to wall ends, onto walls (the wall is split, so both rooms are detected), to 15° angles and to the grid. Drag a corner or a whole wall to reshape; joined walls follow. |
| **Rooms** | Closed loops become rooms automatically, with centreline and clear floor area (wall thickness subtracted). |
| **Doors and windows** | Click a wall to add one. They are clamped to fit, kept off the corners and each other, and slide along the wall when dragged. |
| **Furnish** | 23 parametric low-poly pieces at real sizes — sofas, beds, kitchen runs, bath — built in code, so they rescale cleanly when you change width, depth or height. Pieces that belong against a wall snap flush to it. |
| **Warnings** | Overlapping furniture, furniture in a wall, in a door's swing, or outside every room is outlined in red with a sentence saying by how many centimetres. |
| **3D** | Walls built around their openings, framed windows, doors standing ajar, procedural oak / walnut / tile / concrete / carpet floors, wall colour, ceiling height, cut-away walls, live dimension labels. Drag furniture in 3D too. |
| **Light** | Day, evening and night presets with soft shadows; floor lamps and bedside lamps switch on after sunset. |
| **Walk** | First-person walk-through at eye height, with collision against walls and tall furniture, through doors only. Keyboard and mouse look on desktop, a joystick on touch. |
| **Your models** | Import a `.glb`, type its real width, and it is scaled uniformly and behaves like any other piece. |
| **Keep and share** | Undo/redo (drags merge into one step), save/open JSON, a share link that packs the whole plan into the URL fragment, autosave, PNG screenshot and a 12-second 360° turntable video (MP4 or WebM). |

Dark and light themes, works down to 390 px with bottom sheets, keyboard shortcuts for everything (`?` in the app),
and `prefers-reduced-motion` turns the motion off.

## Quick start

```sh
npm ci
npm run dev        # http://localhost:5173
npm run verify     # types, lint, format, unit + e2e tests, build
```

## Architecture

```mermaid
flowchart LR
  subgraph core["src/core — pure TypeScript, unit-tested"]
    U["units.ts<br/>parse · format"] --> P["plan.ts<br/>walls · openings · items · rooms"]
    G["geometry.ts<br/>SAT · polygons"] --> P
    P --> S["snapping.ts"]
    P --> C["collision.ts<br/>warnings"]
    P --> W["walk.ts<br/>collision for the eye"]
    P --> X["serialize.ts<br/>file · share link"]
    H["history.ts<br/>undo / redo"]
  end
  APP["main.ts<br/>state · inspector · keys · files"] --> H
  APP --> E["ui/editor2d.ts<br/>canvas plan editor"]
  APP --> T["three/scene.ts<br/>Three.js view"]
  E --> P
  E --> S
  T --> P
  T --> F["three/furniture.ts<br/>parametric meshes"]
  T --> W
```

One immutable `Plan` object is the single source of truth. Every edit is a pure function (`addWall`, `splitWall`,
`moveVertex`, `fitOpening`, `snapToWall`…) that returns a new plan; the app pushes it into `History`, recomputes the
warnings and asks both views to redraw. The 3D scene diffs the plan against what it last built: walls and floors are
rebuilt only when the structure changes, a moved chair just gets a new transform. Walls are cut into a handful of boxes
around their openings (`wallpieces.ts`) instead of CSG, which keeps rebuilds cheap.

More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tech stack

- **TypeScript 5** in strict mode, no framework
- **Three.js r187** — WebGL renderer, PCF soft shadows, ACES tone mapping, `OrbitControls`, `CSS2DRenderer`, `GLTFLoader`
- **Canvas 2D** for the plan editor
- **CompressionStream** (deflate-raw) + base64url for share links, **MediaRecorder** for the turntable
- **Vite 8** for dev and build, **Vitest 5** with V8 coverage, **Playwright** for e2e
- **ESLint 9 + Prettier**, GitHub Actions on Node 22 and 24, GitHub Pages

## Project structure

```text
src/
  core/        units, geometry, plan, snapping, collision, placement, walk, history, serialize, view, wallpieces
  ui/          editor2d.ts (canvas editor), dialogs.ts (modal + toast), icons.ts (SVG)
  three/       scene.ts (3D view), furniture.ts (parametric meshes), materials.ts (procedural floors)
  app/         library.ts (furniture panel)
  main.ts      app shell: state, inspector, keyboard, files
test/          Vitest unit tests for src/core
e2e/           Playwright smoke tests (desktop + phone, WebGL via SwiftShader)
tools/         private-data check, hero recorder, screenshot helper
```

## Testing

```sh
npm run test:coverage   # 119 unit tests, thresholds 95 % lines / 90 % branches, enforced in CI
npm run test:e2e        # builds once, then drives the real app in Chromium at 1440 px and 390 px
```

The unit tests cover what can go wrong silently: length parsing in every notation people type, polygon area and
centroid, the separating-axis overlap test, room detection on L-shapes, T-junctions and two rooms sharing a wall,
wall splitting that carries its openings to the right half, openings clamped to shrinking walls, snapping priority,
wall snapping for furniture, the walk collider at door openings, undo groups, and the file format — round trips,
rounding to the millimetre, and refusal of malformed, oversized or duplicate-id input. Current coverage of `src/core`:
99 % statements, 96 % branches, 100 % lines.

The e2e suite draws a room, adds a door, furnishes it, undoes and redoes, switches to 3D, changes the light, walks,
saves a file and restores a plan from its link — on a desktop and a phone viewport, failing on any console error or
native dialog.

## Limits

- One storey; no stairs, sloped ceilings or curved walls.
- Room detection follows wall centrelines, so clear areas of irregular shapes are close approximations (exact for
  rectangles).
- Imported `.glb` models stay in the tab: they are not stored in the plan file or the share link.
- Software WebGL (no GPU) works but runs at a lower frame rate; shadows are the first thing to cost.

## Roadmap

- Measure tool for arbitrary distances in 2D and 3D
- Multi-select and grouping
- Export to SVG/PDF floor plan with dimensions

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Logic changes go into `src/core` with
a test; the UI stays keyboard-accessible, themed and usable at 390 px.

## License

[MIT](LICENSE) © 2026 Stanišić

## Credits

Built by **Stanišić** — founder & lead engineer (Vendreel). Co-authored with **[Stefan Ristić](https://github.com/esardev)**, co-founder of Vendreel.

---

<p align="center"><sub>Part of the <a href="https://github.com/stanisic-dev">stanisic-dev</a> portfolio.</sub></p>
