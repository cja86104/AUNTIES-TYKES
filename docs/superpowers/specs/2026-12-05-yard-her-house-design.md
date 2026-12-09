# The Yard becomes her house — design (approved in chat, 2026-12-05)

## Why
The Yard was a generic storybook house. Parents drop off at the owner's real
house every day; seeing it on the landing is worth more than any effect.
Chris supplied a photo of the front (kept out of the repo).

## Goals
- As much of her house as possible, in our low-poly style: a long, low
  one-storey ranch, shallow roof along the street, wide white eaves, white
  siding with faint lines, navy shutters, brick base under the triple window
  (left), dark front door with a striped metal awning, concrete step, ivy
  beside the door, wall mailbox, bay window with a small brown roof (right),
  carport with a railing on the right end.
- Her red Japanese maple carries the seasons (bright red spring, burgundy
  summer, scarlet autumn, bare with snow in winter). Boxwood hedges and
  ground cover along the front (evergreen). Tall green trees and a spruce
  behind (the spruce holds snow). Striped lawn, sidewalk, driveway.
- The rainbow photo hangs inside the bay window (the bay's big centre pane).
- Added for effect (owner's yes): an "Auntie's Tykes" sign in the empty lawn
  (carries Open/Closed), a flower bed the length of the driveway that changes
  with the seasons, stepping stones from the driveway to the step, white
  string lights on the eaves in December.

## Non-goals / anti-goals
- No house number or anything else that pins the address. The photo file
  never enters the repo or the bundle.
- Not a photo-real copy. No picket fence, gate, post mailbox or swing (she
  has none).

## Approaches
1. Remodel the existing Yard scene in place (chosen): same scene id, host,
   shaders and tests; only the builder and a few palette entries change.
2. A new scene beside the old one: doubles the bundle for no gain.
3. A photo-textured facade: breaks the low-poly look and the seasons.

## Build order (Chris: stop after 2)
1. The house. 2. The yard, maple and backdrop. 3. Sign, flower bed, seasons,
string lights. 4. The walk-up and the door.

## Calls made by the builder
- Colors stay inside the token palette: navy = console mixed with the
  rainbow blue; burgundy/scarlet from rose ink and rainbow red.
- The maple is its own tag (12) so it can be red all year and still thin.
- The interim open/closed sign stays at its old spot until section 3.
