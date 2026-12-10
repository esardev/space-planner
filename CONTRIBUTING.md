# Contributing

Thanks for looking. Issues and pull requests are welcome.

## Setup

```sh
npm ci
npm run dev        # http://localhost:5173
npm run verify     # types, lint, format, unit tests with coverage, build, e2e, private-data scan
```

Node 22 or newer. The e2e suite needs a Chromium: `npx playwright install chromium`, or point `CHROME_PATH` at an
existing binary. It runs WebGL through SwiftShader, so it works on machines without a GPU.

## Layout

- `src/core` — the model and every rule: units, geometry, plan operations, room detection, snapping, collision,
  placement, walking, undo history, file format. Pure TypeScript, no DOM, no Three.js, fully unit-tested.
- `src/ui` — the 2D canvas editor, the modal/toast and the SVG icons.
- `src/three` — the 3D scene, the parametric furniture and the procedural floor textures.
- `src/app` + `src/main.ts` — the app shell: state, library, inspector, keyboard, files.

## Rules of thumb

- **Logic goes into `src/core` with a test.** If the UI needs a new rule (a snap, a limit, a check), write it as a pure
  function first. Coverage thresholds are enforced in CI (95 % lines/statements/functions, 90 % branches).
- **Plans are immutable.** Every edit returns a new `Plan`; the app pushes it into `History`. Never mutate in place.
- **No new runtime dependencies** without a good reason. Three.js is the only one.
- **UI:** SVG icons, both themes, keyboard access, no native `alert`/`confirm`/`prompt`, works at 390 px.

## Commits

Conventional commits (`feat(editor): …`, `fix(scene): …`, `docs: …`). Small, one idea per commit.
