# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [1.0.0] — 2026-12-10

### Added

- 2D plan editor on a canvas: draw walls corner by corner or drag out a rectangular room, type exact lengths
  (`3.5`, `350 cm`, `3 m 20`, `12'6"`), snapping to wall ends, walls, 15° angles and the grid, T-junctions split
  the wall they land on so both rooms are detected.
- Doors and windows on any wall, clamped to fit, slid along the wall by dragging.
- Room detection by planar face walking, with centreline and clear floor area per room.
- Furniture library of 23 parametric low-poly pieces at real sizes; drag, rotate with a handle or `R`, nudge with the
  arrow keys, wall-standing pieces snap flush to the nearest wall.
- Placement warnings: furniture overlapping furniture, walls or a door's swing, or standing outside every room.
- 3D view in Three.js: walls built around their openings, framed windows and doors, procedural oak / walnut / tile /
  concrete / carpet floors, wall colours, ceiling height, cut-away walls, live dimension labels.
- Day, evening and night lighting with soft shadows; lamps light up in the evening.
- Orbit camera, drag-to-move furniture in 3D, and a first-person walk with collision (keyboard, mouse look,
  on-screen joystick on touch).
- Import your own `.glb` model and give its real width; it is scaled uniformly and treated like any other piece.
- Undo/redo with grouped drags, keyboard shortcuts, save/open JSON, share link that packs the plan into the URL,
  autosave, PNG screenshot and a 12-second 360° turntable video (MP4 or WebM via MediaRecorder).
- Dark and light themes, responsive layout down to 390 px with bottom sheets, reduced-motion support.
- 119 unit tests (99 % statements, 96 % branches of `src/core`), Playwright e2e on desktop and phone viewports,
  CI on Node 22 and 24, GitHub Pages demo.

[1.0.0]: https://github.com/stanisic-dev/space-planner/releases/tag/v1.0.0
