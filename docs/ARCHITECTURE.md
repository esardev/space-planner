# Architecture

## The model

Everything is in metres. A `Plan` holds walls (centreline `a → b` plus thickness), openings (a door or window placed
on a wall by its offset from `a`), items (catalog type, centre, rotation, real width/depth/height) and a few room-wide
settings (ceiling height, floor material, wall colour, light preset). The plan's `y` axis grows down the screen and
becomes `+z` in the 3D scene.

Plans are immutable. Every operation in `src/core/plan.ts` returns a new plan, and the app keeps them in
`History<Plan>`. Pointer drags and typing into one field push with a group key so the whole gesture is one undo step.

## Rooms

`detectRooms()` treats walls as an undirected planar graph. Endpoints are merged within a millimetre, the outgoing
edges of each vertex are sorted by angle, and every directed edge is followed by always taking the next edge clockwise
at its far vertex. That traces each face exactly once; faces with positive area are rooms, the single negative one is
the outside. Drawing a wall that ends in the middle of another wall splits that wall first, so T-junctions are real
vertices and both rooms appear. Clear area subtracts a half-thickness strip along each wall and adds the corner squares
back (exact for rectangular rooms).

## Openings

`fitOpening()` is the single gatekeeper: it clamps width to the wall, keeps a 5 cm margin from the wall ends, keeps the
sill and head under the ceiling and rejects overlap with another opening on the same wall. It runs when an opening is
added, dragged, edited, when a wall is stretched or a vertex moved, and when a file is loaded — so an opening can never
end up hanging outside its wall.

## Snapping

The editor snaps in a fixed priority: an existing wall end, then a clean angle from the anchor with a rounded length
(15° and 5 cm), then a point on an existing wall, then the grid (5 or 10 cm depending on zoom). The capture radius is in
screen pixels converted to metres, so snapping feels the same at every zoom. `Alt` disables it for one drag.

## Collision and warnings

Furniture footprints are rotated rectangles. `convexOverlap()` is a separating-axis test that returns the penetration
depth, so warnings can say "by 12 cm" and anything under 2 cm (pieces standing flush) is ignored. Items are checked
against each other, against wall rectangles, against each door's swing zone, and against the room polygons. Rugs are
flagged as flat and may lie under furniture.

## 3D

`Scene3D.sync()` compares a structural key (walls, openings, height, floor, colour) and per-item keys with what it
last built. Structure changes rebuild walls and floors; an item whose shape is unchanged only gets a new transform.
Walls are split into boxes around openings by `wallPieces()` (a pure, tested function) and share one unit box geometry
scaled per piece, so there is nothing to dispose. Floors are `ShapeGeometry` per room with UVs in metres, so procedural
plank textures keep their real size. Rendering is on demand: the loop runs only while the camera moves, you walk or
drag.

The walk mode keeps the eye a 22 cm circle that cannot cross walls except inside a door opening, and cannot enter
furniture taller than 30 cm; blocked moves slide along the obstacle axis by axis (`walk.ts`).

## Files and links

`toDocument()` writes a versioned JSON document rounded to the millimetre. `fromDocument()` validates every field and
throws a `PlanError` with a readable message rather than loading half a plan. Share links are the same JSON compressed
with `CompressionStream('deflate-raw')` and base64url-encoded into the URL fragment (`#p1.…`); the fragment never
reaches a server, and decompression stops at 1 MB.
