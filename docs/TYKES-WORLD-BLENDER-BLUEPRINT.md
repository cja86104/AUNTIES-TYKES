# Auntie’s Tykes | The living walk-up
## Master design and implementation blueprint · 28 December 2026 · v1.2 (weather-driven snow and early light takedown)

**A little world that grows with them**

A parent recognizes the house from the street. As they turn up the driveway, they discover what has changed since their last visit. At the step, the light falls across a familiar welcome. The door really opens, and it takes them where they came to go.

**Scope** — The public Yard walk-up only. Creative direction accepted for documentation. This document authorizes no implementation, budget change, deployment or Git operation. The current site is live, and this upgrade stays separate from it until release (§12). The design goal is award-caliber craft, with everyday use by families as the deciding test.

## 01 · Start here in every new chat

Read [AGENTS.md](../AGENTS.md), this entire document, and the latest handoff in §13. Read the actual working tree before planning. Compare it with the evidence below. Use read-only Git inspection. Preserve concurrent edits. Never branch, stage, commit, push, merge, reset or deploy on the owner’s behalf without explicit authorization.

1. Identify the last accepted phase, any open gate and the precise next task. A passing test or an existing file alone does not establish acceptance. If the record and code disagree, report the discrepancy and verify the affected work before advancing.
2. Read the [original design](superpowers/specs/2026-11-21-tykes-world-design.md), [implementation plan](superpowers/plans/2026-11-21-tykes-world.md), [house agreement](superpowers/specs/2026-12-05-yard-her-house-design.md), [budgets](WORLD-NUMBERS.md), [asset ledger](WORLD-ASSETS.md) and [world provenance](../src/world/PROVENANCE.md). Inspect the source and tests for the named phase. Never infer behavior from a screenshot.
3. Apply current owner instructions and repository rules. This blueprint guides the upgrade. Older plans explain the existing build. Keep existing owner restrictions unless explicitly revised. Record approved changes to this design in §13.
4. On authorization, complete **one named phase**. Read back the diff and this blueprint, run §11, update §13, report evidence and stop for review. A request for advice or documentation does not start a build. Never mark a gate passed with missing evidence.
5. Keep work production-quality, strict TypeScript, no suppressions, fabricated results, demo data, unfinished substitutes or new dependencies without permission. No framework migration. No changes to AI routing, existing APIs, authentication, portal data, RLS, billing or business operations. The one approved addition is the read-only weather endpoint in §06A.

**Resume instruction for a new chat**

> Read AGENTS.md and docs/TYKES-WORLD-BLENDER-BLUEPRINT.md completely. Verify the current repository against §13. Tell me the active phase and any unresolved decisions. If I have authorized work, complete only that phase, preserve the live yard and plain site, verify it, update the handoff and stop for my review.

## 02 · What exists and what must survive

Inspection baseline **f0e420f7538e522265f24c79ebbd72a56c693bcb**. Recheck on every handoff. Paths in the table are relative to [src/world](../src/world/).

| Authority | Contract |
|---|---|
| config.ts, worldMode.ts, useWorldMode.ts, PlainViewToggle.tsx | Landing enabled, variant B walk-up. Admin and parent worlds off. Keep variant A, the visit preference, query behavior and plain fallback. Earlier off-by-default notes are historical. |
| LandingWorld.tsx, useStageProgress.ts, WorldWindow.tsx | Pinned, scroll-controlled stage, hint, real projected links and fallback. Preserve the sticky ancestor’s overflow-x-clip. Never replace it with overflow-x-hidden. |
| WorldHost.ts, hostLifecycle.ts, contextRecovery.ts, capabilities.ts, detect.ts | Reuse the session WebGL2 context, host lifecycle, capability decisions and recovery. No parallel renderer or second canvas competing for GPU resources. |
| scenes/yard.ts, geometry.ts, sceneSpec.ts, palette.ts | Seeded yard, YARD_LAYOUT, palette, mesh data, lights, decals, anchors and bounds. Match them before changing silhouettes. |
| camera.ts, matrix.ts | Cubic walk, responsive fit, projected anchors and rest views. Preserve scroll reversibility and access on narrow screens. |
| clock.ts, sky.ts, season.ts, hours.ts, renderState.ts | Eastern calendar, Camp Hill solar cycle, continuous environmental ramps, hours and operational state. Never derive operating status from brightness. |
| renderer.ts, shaders.ts, particles.ts, stringLights.ts | Live daylight, fog, foliage, snow masks, warm windows, porch light, door animation, GPU particles and seasonal bulbs. |
| decals.ts, texture.ts, lettering.ts | Approved rainbow image, live lettering, fallback colors and readable sign faces. Preserve texture order and orientation. |
| governor.ts, frameMeter.ts, lab/WorldLab.tsx | Current governor scales particles down to one quarter. Broader quality controls are proposed work. The lab is development-only. |

Keep the plain landing main byte-identical to the matching e2e/snapshots/home-plain.*.html. Do not refresh snapshots to conceal a regression. Preserve navigation, parent login, linked Allen Code Co. lawn sign and the rest of the public page. No new floating brand or door pill. Preserve en/es/vi parity for any approved new interface text.

**Privacy** — Keep the reference photograph out of the repository, exported assets, packed Blender data, thumbnails and public build. No address, number, geotags, identifiable people, private floor plan, attendance signals, children’s names or personal artwork. The existing approved rainbow-wall image is a separate asset. No claim of licensure. Never publish an asset without documented rights.

## 03 · Art direction and acceptance standard

Make the home feel like a hand-built miniature from an illustrated children’s book. Keep the low-poly character through deliberate planes, soft edge highlights, restrained surface variation and warm bounced color. A leaf should read as a leaf at arm’s length and a group of leaves should read as one beautifully shaped mass from the curb.

- **Silhouette first.** The low ranch roof, striped awning, projecting bay, dark door, open carport and umbrella maple must identify the property even in a small grayscale image.
- **Three depths.** Foreground planting, stone and sign edges move past quickly. The house and maple hold attention. Receding tall trees, spruce, hills and clouds soften into the sky. Keep visual gaps between layers. Reject background hills that obscure the home or leave mobile views empty.
- **Color hierarchy.** Keep the existing palette. White siding and navy shutters anchor it. Brick and wood provide warmth. Maple reds, rainbow colors and garden accents draw the eye. Preserve brand blue #4F77D9, sunny #F5B942, sage #5DC4A6, ink #2b2f3a and canvas #FBFAF7 where used. Keep existing lettering and typography.
- **Detail follows distance.** Spend geometry on visible silhouettes, the passing garden and the door. Use color, bevel highlights and baked contact depth for small recesses. Reject noisy photographic textures, harsh black seams, plastic gloss, oversaturated bloom and repetitive perfect spacing.
- **Calm motion.** One small discovery can lead the eye at a time. Still frames must carry the composition. No intro film, autoplay tour, compulsory wait, looping spectacle, scroll hijacking, artificial camera bob or time-lapse on arrival.
- **Identity boundaries.** No invented gate, picket fence, swing, post mailbox or neighborhood recreation. The wall mailbox stays. Keep the actual proportions and distinctive details of this home.

Review the first view, driveway turn and doorstep side by side at desktop and portrait phone size. Reject an upgrade if it only looks better in Blender, in a single season, or on desktop.

## 04 · Direct the walk

Start with the current four-screen progression and camera. The five visual beats below guide composition. They do not require five mechanical stops or a new spline.

| Progress | Eye → target in existing world units |
|---|---|
| 0% | (15, 1.75, 11.6) → (1.2, 1.4, 4.1) |
| 35% | (8.6, 1.7, 11.2) → (3, 1.1, 4.2) |
| 60% | (7, 1.68, 7.7) → (0.6, 1, 4.6) |
| 100% | (−0.4, 1.6, 6.3) → (−0.6, 1.27, 3.6) |

Current walking field of view is 48 degrees, with fit aspect 1. Import these views into the authoring scene and compare against actual browser projections. The browser is authoritative.

| Beat | What the visitor should notice | Reject if |
|---|---|---|
| 0–20% · Street | Roofline, red maple or winter branches, readable yard sign, time of day. Frame the edges with nearby grass. | A plant hides the sign, house is tiny, sky dominates or the phone loses the property. |
| 20–45% · Driveway | Sign thickness passes close. Flowers, chalk and concrete joints move at distinct depths. | Foreground slides like a flat card or crosses the camera. |
| 45–70% · Turn | Rainbow window becomes a discovery. Recessed frames, brick and interior depth come into focus. | Glare hides the rainbow or a sudden camera turn breaks the walk. |
| 70–90% · Step | Stones lead into ivy, wall mailbox, metal folds and warm sconce. The awning naturally shades the approach. | Geometry clips, lighting jumps or the viewer loses the entrance. |
| 90–100% · Welcome | Door sign is clear day and night. A deliberate activation swings the door and plaque together, briefly revealing a warm entry on the way to /login. | A pause traps scrolling, a sign floats, a second tap is required or navigation waits on an asset. |

Retain direct scroll, touch, reverse scroll, keyboard access, the existing hint and normal continuation into the page. No hold at the door. Never navigate just because scroll reaches 100%. Keep the invisible focusable door link, accessible name, visible keyboard focus, projected bounds and reduced-motion path. Preserve ordinary login access on failure. Test the builder link separately. Keep signage clear of browser chrome and safe areas during rotation and mobile toolbar resizing.

## 05 · Blender art inventory

### House and entry

Use YARD_LAYOUT as the scale reference. The shell is 13 × 7, wall height 2.6, roof rise 1.15 and overhang 0.7. Front faces +Z. Door center x = −0.6, width 0.95, height 2.0. Preserve the left triple window, bay on the right, and open carport beyond. Recheck values against source before export.

| Group | Model and finish | Live behavior |
|---|---|---|
| Shell | Overlapping white siding, softened fascia, soffits, shingle courses, ridge and drip edges. Use simplified courses away from the walk. | Separate snow coverage and clean eave light anchors. |
| Front wall | Recessed mortar, varied brick faces below triple window, dimensional sill, navy shutter louvers. | Contact shade follows recesses. Avoid moiré when moving. |
| Glazing | Recessed frames, restrained sky tint, subtle angle-dependent reflections and shallow room layers. Small brown bay roof on brackets. | Keep the rainbow visible through the bay and the missing-image fallback intact. |
| Entry | Dark recessed door panels, knob, trim, weather strip, nail, ribbon, plaque and striped folded metal awning with supports. | Hinge, hardware and lettering move together. Fixed frame, mailbox, flag base and sconce stay clear of the swing. |
| Porch | Detailed glass fixture, wall mailbox with articulated flag, ivy, worn concrete step, gentle aggregate. | Dusk light reaches the plaque and step. Preserve flag semantics without exposing private activity. |
| Carport | Finished posts, structural joints, white rail and dimensional edges. | Keep open sightlines and correct post light placement. |
| Interior | Shallow invented entry and bay layers, warm wall, shelf, books, wooden toy, curtain and anonymous original art. | Window glow follows existing status. Show parallax through glass and the open door. Never render a private interior map. |

### Signature Japanese maple

Build **winter first**. At (−9.3, 0, 6.2), sculpt an uneven root flare, twin twisting trunks, graceful low divisions, tapering secondary forks and a wide asymmetric umbrella. Review bare against bright snow and a dark sky before adding foliage.

Group foliage by branch and depth. Shape the outer contour with selected recognizable maple leaves, keeping denser interiors economical. Assign stable variation values to clusters so fall and regrowth expose real branching without flicker. Preserve the red family throughout the leaf season. Keep branch tips flexible and roots still. Wind affects connected leaves coherently. Place snow on upward-facing surfaces and bulbs along actual limbs. Update particle bounds and branch anchors with the asset. No floating caps, orphan bulbs or detached shadows after leaf loss.

### Ground and garden

Keep the mown stripes, slab sidewalk, curb, street, drive and cleared path. Sculpt shallow grade changes, recessed beds, irregular beveled stepping stones, grass tufts where pavement meets soil, mulch, stones, ground cover, layered evergreen boxwoods and the existing spruce and taller trees. Seat everything into the terrain. Avoid visible intersections, hovering and depth flicker.

The December house spec includes a driveway flower bed. The inspected yard builder has no dedicated flower bed. Treat it as **new work**. Run the bed along the drive with intentional gaps at crossings and signs. Author clusters with growth, flowering and dormant forms. Keep the walking route and snow-cleared pavement clear. At phone width, test the bed as a framing edge throughout the turn.

## 06 · The calendar is part of the design

Keep one live Eastern clock. Read seasonOn, solarTimes and the current state pipeline. No separate Blender calendar, fixed daylight schedule or four complete season downloads. Snow on the ground, roof and branches is now driven exclusively by the live snowfall reading, not a calendar ramp (owner decision, 2027-01-02). Live weather is a separate layer on top of the calendar, defined in §06A. It never changes a date ramp. Preserve leap years, DST, date rollover and correct return from a suspended tab.

| Existing control | Exact behavior to preserve | Art direction |
|---|---|---|
| leaf | Rises Apr 10–May 10, falls Oct 25–Dec 1 | Buds and small scarlet clusters reveal branches. Full burgundy canopy in summer. Gradual thinning to bare wood. |
| turn | Increases Sep 22–Oct 15, resets Mar 6–20 while bare | Layer scarlet patches across the maple and gold, orange and rose through background foliage. Avoid uniform recoloring. |
| blossom | Apr 10–May 10, peak Apr 25 | Delicate blossom accents and petals. Keep the maple red. Let garden flowers have species-specific schedules. |
| snow | Zero from the calendar; visual coverage follows live snowfall intensity | Uneven drifts on lawns, branch tops, shrubs, signs, spruce and roof. Preserve different roof and ground melt patterns. Keep drive and walk shoveled. |
| lights | Dec 1 through Jan 6 inclusive; one-time takedown Jan 2-6, 2027 | Warm scallops across front eave, carport post, trunks, limbs, bushes and yard sign. Keep ridge, windows and door clear. Dusk strengthens glow. |
| particles | Existing seasonal eligibility, light response and tier budgets. Snow falls only from live weather | Autumn leaves, spring petals, snow, motes and summer fireflies. Keep silhouettes legible and movement sparse. |

**Garden progression** — Spring shoots, daffodils, tulips and fresh greens give way to coneflowers and black-eyed Susans. Autumn brings mums, amber ornamental grasses, seed heads and fallen leaves. Winter leaves stems and evergreen structure; snow appears only when the weather supplies it. Blend adjacent states with stable plant identities. Use local position and seed for variety. No random reshuffle on reload.

**Daily progression** — Predawn retains cool readable silhouettes. Dawn picks out roof edges and leaf rims. Midday exposes contact depth without crushing shadows. Late sun lengthens the shade across the lawn. Blue hour balances warm glass and cool sky. At night the sconce leads to the plaque, snow picks up reflected warmth and the sky retains depth. Preserve daylight-dependent atmosphere even on a closed day. Clouds may soften this light (§06A) but never move sunrise or sunset.

**Operational truth** — Keep hours.ts and the actual event inputs authoritative. Its 08:00–17:30 constants are documented as provisional, never present them as newly confirmed hours. Preserve before-hours, open, after-hours, closure and early-close handling. Trace what reaches the public scene before claiming calendar integration. Do not expose private events or infer occupancy. The sconce follows darkness independently of the open sign.

## 06A · Live weather

Added 28 December 2026 at Chris’s request. The yard already follows the real date and the real sun. It should also follow the real sky over Camp Hill. If it is raining when a parent opens the page, it is raining on her lawn.

**What the visitor sees**

| Real weather | In the yard | Stays the same |
|---|---|---|
| Clear | Today’s sky, sun, stars and shadows, unchanged | Everything |
| Partly cloudy, overcast | Soft layered cloud, cooler light, fainter direct shadow, fewer or no stars | Time of day, sunrise and sunset |
| Drizzle, rain | Fine falling streaks, darker wet pavement, steps and roof, a gentle sheen near the sconce at night | Both signs, the door and the rainbow stay readable |
| Thunderstorm | The heaviest rain, the darkest cloud, stronger wind. **No lightning, no flashes, no sound.** Flashing is a seizure risk and this is a page for families | The welcome still feels warm |
| Snow falling | Flakes and visual snow cover by intensity, from a few flakes to steady snow | Existing snow geometry and clear paths |
| Sleet, freezing rain, mixed | Light rain and light snow together | No ice hazard effect |
| Fog, mist | Hills and tall trees soften first. The house stays recognizable from the street | Door and signs are clear at the step |
| Wind | Wider sway in the maple, flowers and curtains, and slanted rain, snow and leaves | Trunks, signs, door and links hold still |

**Calendar and weather together.** The calendar owns leaves, color, blossom, string lights and garden growth. Weather owns cloud, falling rain and snow, visual snow cover, fog, wetness and wind. Rain suppresses petals, motes, fireflies and butterflies. Falling autumn leaves continue. Wet shading applies only where no snow lies. The snowfall amount drives the existing snow masks in every season, using the existing weather easing. It is a visual proxy, not measured snow depth: coverage fades as snowfall ends or the reading expires. No snow accumulation history is supplied by the current feed.

**When weather is unknown.** With no reading, a failed request, an unrecognized condition or a reading older than 90 minutes, the yard returns to the calendar without any snow, falling or lying. Never guess, never show an error to a family, and never hold an old storm on screen.

**It is decoration.** No temperature, forecast, warning, closure or safety message. It does not affect hours, the calendar, attendance, messages or Ro. Never present it as a source for deciding whether to travel or whether care is open.

### Data source

| Option | Free terms, checked 28 December 2026 | Effect here |
|---|---|---|
| **National Weather Service, api.weather.gov (recommended)** | No API key at present. Open data, free for any purpose. Requires an identifying User-Agent with contact details. Rate limit is not published. Readings can lag by about 20 minutes. The service says a key may be required in future | Nothing to sign up for, no secret to protect, no credit line on her page |
| OpenWeather, free plan | Needs an account and API key. 60 calls a minute and 1,000,000 a month. Commercial use allowed. Visible credit “Weather data provided by OpenWeather” is mandatory | Works, but adds a secret and a credit line that needs the owner’s approval |
| Open-Meteo, free plan | Non-commercial use only | **Ruled out.** This is a business site |

Sources: weather.gov/documentation/services-web-api, openweathermap.org/full-price, docs.openweather.co.uk/faq, open-meteo.com/en/terms. Recheck terms before release.

Keep the provider behind one server module so it can be replaced without touching the scene. If a key is ever used it is server-only and never VITE_-prefixed.

### Data path

1. A visitor’s browser never calls the weather service. It calls one same-origin GET /api/weather, which accepts no input. No visitor location, IP address, cookie or identifier is passed on. The server asks about one fixed public weather station near Camp Hill, never her address.
2. The server validates the reading with the existing zod dependency and returns only normalized values: cloud, rain, snow, fog and wind from 0 to 1, plus the observation time. Provider names, raw text and errors do not reach the page.
3. Cache the answer at the edge for 10 minutes and allow a stale copy while refreshing, so traffic does not multiply upstream calls. Use a short upstream timeout. Return “no reading” on failure and cache that briefly.
4. The page asks only when the world is on, only **after the first frame is drawn**, then every 10 minutes while visible and on return from a suspended tab. Weather must never delay the first frame, the walk or the door. Cancel requests on navigation.
5. Ease between readings. Proposed: about 8 seconds for the first reading, about 60 seconds for later changes. Never pop.

### Fit with the existing renderer

- Add a pure src/world/weather.ts for the weather state, easing, freshness and precedence rules, tested like season.ts and sky.ts. Keep the solar clock and sky calculations; seasonOn supplies zero snow and weatherScene supplies the live weather amount. Apply weather to their results as a separate step.
- The render state’s last vec4 (renderState.ts, slot 9) carries door and three unused values. Use those for cloud, wetness and wind. Keep RENDER_STATE_LENGTH at 40 and update the shader defines and comments in the same change.
- Dim direct sun for cloud **in the shader light calculation**, not by lowering sky.sunIntensity. The sconce, string-light glow and motes read that value, so lowering it would switch on the porch light at noon.
- Fog adjusts the existing fog color and range. Preserve door and sign contrast at 90–100% of the walk.
- Rain is a new particle kind on the existing GPU path, inside the existing tier budgets of 150, 300 and 600 in total. The governor continues to scale it. Do not raise a budget to make rain look heavier. Lengthen streaks first.
- Particle position is speed multiplied by elapsed time. Changing speed or wind frequency mid-flight would make everything jump. Change amplitude, or accumulate a drift offset, and never rescale time.
- WorldHost refreshes state about once a second outside door movement. An 8-second fade at that rate would step visibly, so update state per frame while weather is easing and return to the slower rate afterwards.
- Quantize particle counts so easing does not rebuild and upload the buffer continuously.
- Wetness darkens upward-facing surfaces by normal. It needs no new vertex attribute or tag.
- Measure size early. The last local build put WorldHost at 22.6 kB of its 23.4 kB limit, leaving about 0.8 kB. Keep provider parsing on the server. If weather does not fit, report the measured size and ask before changing the cap.
- Extend the development lab with a weather parameter (clear, cloudy, overcast, drizzle, rain, storm, snow, mixed, fog, none) and a wind value, so every state can be reviewed without waiting for the sky. Lab only, never in the public build.

### Decisions from Chris

Both recommendations accepted 31 December 2026 (§13, Revision 12).

| ID | Question | Recommendation |
|---|---|---|
| W1 | Which weather source? | National Weather Service. Also supply the contact email to put in the required User-Agent |
| W2 | In winter, flakes currently drift down every day from December to mid-March. Should they fall only when it is really snowing? | Superseded 2027-01-02: both falling and lying snow follow live weather only; no date-based snow or snowfall fallback. |

## 07 · Light and small discoveries

1. Bake ambient occlusion only for fixed contact detail beneath eaves, between boards, around frames and at foundations. Keep direct sun, seasonal foliage, open doors and movable objects out of permanent shading. Check for double-darkening at night.
2. Prototype a moving projected canopy shadow driven by the existing solar vector, softened and attenuated near the horizon. Compare with a tightly bounded shadow map only if necessary and measured. Branches cast a winter pattern. Leaf coverage changes summer density. Fade direct shadows as sunlight falls. Remove overlapping proxy shadows only in the candidate after comparison.
3. Add restrained backlight on thin red foliage using sun direction and viewing angle. Keep trunk and evergreen materials opaque. Test daylight against pale sky and snow.
4. Separate diffuse paint, glass, metal and warm light through simple material responses. Keep reflections subordinate to lettering and rainbow art. Preserve the sconce’s fixed position, warm spill and door readability throughout the hinge arc. Avoid expensive full-scene reflections.
5. Use one coherent breeze across grass, leaves, flowers and curtains with phase offsets and anchored roots. Calm it under snow. Its strength follows live wind when a fresh reading exists (§06A), within a gentle maximum. Keep the actual door, hotspots and readable text stationary until interaction.

**Signature detail — sidewalk chalk.** Draw original anonymous sun, rainbow, flower, hopscotch and little-house marks directly on the driveway plane. Use stable Eastern week and day selection so a drawing can appear, gently wear away and change over the week. Preserve perspective and pavement grain. Fade as cold weather arrives even on cleared pavement, and fade it while the pavement is wet. Keep it away from link targets. No analytics, persistent visitor tracking or real children’s drawings.

**Quiet discoveries.** A butterfly lands on a summer bloom, a ladybug travels a nearby leaf, a bird briefly rests on a branch, a loose leaf tumbles over the drive, or a curtain moves behind glass. Tie each to a real anchor, visible distance, time, season and quality tier. Give each a resting state and a cooldown. Allow quiet intervals. Prevent simultaneous competing events and repeated triggers from reversing scroll. Avoid motion under reduced-motion preferences. These are decorative, never interactive obligations. They cannot delay login.

## 08 · Authoring and runtime contract

**Preferred approach** — Blender authors form, surface detail and named attachment points. A deterministic offline export supplies the existing handwritten WebGL2 renderer. TypeScript and shaders remain responsible for the live world. No runtime Blender dependency, general-purpose model loader, engine rewrite or video. The following is the proposed pipeline to validate in Phase 1.

### Authoring

- Record the installed Blender version, export script revision, source location, build invocation and rights. Keep editable masters in an approved private location outside the public bundle. Preserve an accessible editable source and regeneration instructions for the next builder. Never rely solely on local absolute paths.
- Organize named collections for shell, trim, door assembly, fixed porch, bay, interior, carport, terrain, maple wood, maple canopy, evergreens, garden, snow receivers, signs, anchors and review cameras. Separate exportable objects from authoring lights, cameras and references.
- Use roughly one metre per existing unit. Suggested Blender convention maps (x, y, z) to runtime (x, z, −y). Validate with the front normal, door hinge, bay center and maple origin. Apply transforms consistently, preserve pivot coordinates and check winding after mirroring. Match camera projection rather than guessing a lens.
- Use stable object identifiers and deterministic ordering. Preserve sharp edges and intentional split normals. Triangulate evaluated geometry. Remove invisible internal faces only after testing every angle and door state. Share repeated geometry where the measured renderer supports it.
- Create a reproducible export manifest with schema version, mesh identifiers, bounds, counts, anchor positions, palette or material assignments, seasonal groups, source revision, output sizes and checksums. Export twice and compare. Reject invalid transforms, duplicate required anchors, nonfinite attributes, zero-area faces, unknown tags, broken indices and missing sources.

### Runtime integration

- Start with the existing SceneSpec and SceneBuffer. Current stride is 11 floats per vertex covering position 3, normal 3, color 3, tag 1 and variation 1. Indices are Uint16. The builder rejects more than **65,535 vertices per part or merged scene**. Count vertices after splitting normals and material boundaries. Collections alone do not remove this limit.
- Fit the first export inside that contract. Prefer vertex color modulation for static contact depth where appropriate. The current layout has no general UV or separate AO channel. Never overwrite tag or variation to smuggle in new data. A new attribute, multi-buffer path or alternate index width requires an explicit design, tests and measured cost before adoption.
- Map material roles to geometry.ts TAG constants by name. Preserve maple, canopy, snowCap, lawnSnow, roofSnow, window, photo, board, door, doorSign, builderSign, flag, porchGlass and shadow behavior. Maintain stable variation across exports and detail levels. Check shader and CPU bindings together.
- Preserve door.hinge, porchLight, lettering board → doorSign → builderSign order, decal extents, leafBounds, particleBounds, light points, cameraAt, fog, parallax and all current anchor keys. Compare projections numerically and visually. Rebuild bulbs from exported branches and eaves. Never leave attachments at obsolete coordinates.
- Validate version, length, counts and bounds before upload. Load only for the selected world. Keep pure scene construction deterministic. Reuse resources on navigation, cancel stale requests, dispose replaced GPU resources and restore after context loss. Do not create a second running host.
- Keep the live builder intact during development. Register the candidate through a development-only entry using the existing lab or a development-only landing harness that exercises the real scroll and hotspots. No public preview switch, unapproved route or duplicate payload in production. Verify the output directory, including copied public assets. Keep candidate files out of public/ during isolation.
- On candidate failure during development, report it visibly to the builder. Exercise the existing safe public fallback separately. Production must never strand a family behind a blank canvas or missing door. Present a release and rollback design before changing the production import. No silent fallback that conceals failed acceptance tests.

## 09 · Performance and delivery

| Measure | Existing contract |
|---|---|
| Entry script / entry CSS | 100.7 / 11.0 kB gzip |
| WorldHost / other JS chunk | 23.4 / 61.8 kB gzip |
| Layout shift with world on and off | CLS below 0.1 |
| Physical iPhone Safari | Median target 16.7 ms, p95 at most 25 ms |
| Desktop | Median target at most 8 ms. Record draw work and refresh-limited frame intervals separately. |

The December 10 record of 22.22 kB gzip and earlier 36,026-vertex yard are historical. Remeasure before budgeting. The JavaScript limits do not establish a mesh or texture allowance. Propose separate initial and deferred transfer, decode time, GPU memory and draw-call budgets from measured evidence. Obtain approval before raising any cap. Never hide cost by moving data outside the budget script.

**Cold start comes first.** Reproduce the reported mobile first-frame jump on the original walk. Capture navigation, script load, shader compilation, geometry creation, image decode, texture upload, first visible frame and first gesture. Separate cold and warm runs. Check slow load, immediate scroll and a rapid jump to the door. Fix the measured cause before scaling detail. No artificial delay, mandatory loader or visible detail swap.

Keep near-camera silhouettes and door readability on every supported tier. Spend less first on rare decorative motion and particles, then distant detail and costly shadow refinements. Stable lower-cost lighting must retain time and season. Use hysteresis to prevent visible switching. Test any new governor behavior independently. Avoid per-frame allocations and repeated buffer uploads. Maintain reduced motion, tab visibility, context recovery and the plain choice.

## 10 · Implementation sequence and stop gates

Use the common checks in §11 at each phase. Every row ends with a review stop. Record evidence even when a gate remains open. Build real reusable work in the isolated candidate, never a throwaway demo.

| Phase | Deliverable and primary files | Evidence required before advancing |
|---|---|---|
| 0 · Preserve and measure | Reconcile config, yard, camera, host and tests. Capture original reference set, production numbers, cold-start profile and asset inventory. Verify Blender availability, private source storage and preview isolation design. | Record exact revision and local changes, device matrix, baseline screenshots, first-frame findings, proposed asset allowances and outstanding approvals. No visual change. |
| 1 · Prove the pipeline | Export the finished entrance corner including door, frame, plaque, hinge, fixed sconce, trim and a section of siding. Integrate only through the isolated harness. | Two identical exports, valid mesh and anchors, browser comparison at street and step, working door, measured asset cost, failure recovery and clean production artifact. Approve the visual standard before scaling. |
| 2 · Light the corner | Compare contact shading, direct shadow, glass and dusk lighting in shaders.ts and renderer.ts using the real corner. | Same view at four lighting states, moving shade without baked ghosts, readable sign and measured device cost. Decide shadow method and verify mobile startup remediation. |
| 3 · Finish architecture | Complete shell, roof, brickwork, shutters, bay exterior, carport and wall details. Align YARD_LAYOUT, decals, light points and snow surfaces. | All original camera views align. Verify snowy roof, sign faces, awning clearance, flag, carport and no clipping. |
| 4 · Sculpt the maple | Bare wood first, then canopy, background trees, spruce and light routing. Update seasonal groups and bounds. | Compare bare winter, bud stage, full summer, scarlet autumn and partial fall. Verify snow seating, seasonal lights and moving shade. |
| 5 · Grow the landscape | Terrain, steps, grass edges, beds, shrubs, flowers and melt masks. | Four garden states, continuous walk in both directions, unobstructed signs, cleared paths and no floating roots or snow. |
| 6 · Open the home | Add shallow rooms, rainbow, reflections, curtain and entry reveal. Review door transition and fallback. | Verify open and closed windows independently of sunlight, missing photo, daylight and dark login using tap, click and keyboard. |
| 7 · Compose the journey | Refine framing only where comparisons justify it. Add chalk, wind and quiet discoveries. | Five beats on desktop and phone, no hold, no competing movement, predictable chalk aging, reduced-motion pass. |
| 7W · Bring in the weather | §06A in full: weather.ts, server module, lab parameter, sky, rain, snowfall, fog, wetness and wind. Mostly code, so Chris may authorize it any time after Phase 0. Recheck its look after Phases 2, 5 and 7. | W1 and W2 answered. Station confirmed from real readings. Every state reviewed at noon, dusk and night in two seasons. With no reading, the yard is snow-free and follows the remaining calendar controls. Failure, stale and slow-response tests, no lightning, measured chunk size and phone frame time, nothing public in the production build. |
| 8 · Review the year | Tune transitions with fixed lab dates and the real clock. Check lighting, materials, vegetation and motion together. | Complete §11 seasonal evidence, including boundary days, winter night and summer dusk. No unapproved calendar change. |
| 9 · Qualify for release | Profile the complete candidate, optimize measured bottlenecks and run the full regression matrix. Compare a privately built release candidate with live defaults. | All budgets, cold/warm recordings, physical Safari, desktop, accessibility, fallback and isolation evidence. Document unresolved limitations. |
| 10 · Owner review | Present matched old/new views and the working candidate, asset rights, QA results, release diff and recovery procedure. | Owner reviews on her phone. Record explicit acceptance and separate release authorization. No automatic production switch, commit or deployment. |

## 11 · Verification protocol

Run from the repository root. Use the checked-in toolchain. Inspect actual output and exit status. Record exact failing commands and distinguish browser infrastructure failures from app failures.

~~~powershell
git status --short
git diff --check
npm run lint
npm run typecheck
npm test
npm run build
npm run budget
npm run test:e2e
~~~

Read untracked files directly because git diff omits them. Run npm run preview for built-output inspection. Use npm run dev for the lab. Playwright starts its own dev server on port 5199 and requires the existing local environment. Never print secrets. No suppressed warnings, weakened assertions or snapshot replacement to gain a pass. Only the two documented upstream zod annotation warnings are known exceptions.

**Coverage map**

- tests/world*.test.ts covers geometry, cameras, matrices, sky, clock, season, hours, particles, lights, decals, lifecycle, capabilities, mode, i18n, governor and yard contracts. Extend the relevant suites with export validation, stable groups, bounds, attachment transforms, chalk and any new quality logic.
- e2e/engine.spec.ts, yard.spec.ts, landing.spec.ts, plain.spec.ts and switch.spec.ts cover the engine, yard, landing and alternatives. Run equivalent checks against the isolated candidate. A live-yard pass alone cannot certify it. Preserve meaningful probes when geometry changes. Document why any probe moves and show before/after evidence.
- Use the development lab for repeatable state inspection, for example /__world-lab?scene=yard&layout=full&date=2026-12-15&minutes=1080&meter=1. Check lab parameters against lab/WorldLab.tsx. Use actual landing scroll for composition and navigation. Never expose debug controls in the public build.
- Existing Playwright projects use Chromium desktop 1440 × 900 and Chromium phone 390 × 844 with touch and an iPhone user agent. Separately test a physical iPhone in Safari, portrait and landscape. Include narrow portrait, tablet and wide desktop. Record model, browser, OS, viewport, refresh rate, tier, build and cache state. WebKit automation is useful supplementary evidence.

### Required visual evidence

For each representative date below, capture matching original and candidate views at the street, driveway turn and doorstep on desktop and portrait phone. Use local solar times for dawn and dusk. Add 35% and 90% views for occlusion and motion issues. Review real scrolling as well as still images.

| Eastern date | Time | Check |
|---|---|---|
| Mar 1 | Solar noon | Snow-free dormant bed, exposed wood and cleared walk; separately review live snowfall |
| Apr 25 | Morning | Blossom peak, emerging red leaves, garden growth and petals |
| Jul 15 | Noon and after sunset | Burgundy canopy, layered shade, full bed, chalk and fireflies after dark |
| Oct 15 | Late afternoon | Scarlet maple, warm background foliage and long shadows |
| Nov 21 | Morning | Exposed forks, sparse canopy, dormant garden and fallen leaves |
| Dec 15 | Dusk | Snow-free or weather-driven partial snow, and lights following physical branches and trim |
| Jan 15 | Predawn and noon | Full winter structure, no decorative lights, legible welcome and independent porch light |

Test day before, on and after every §06 ramp endpoint, especially Dec 1, Jan 6-7, and the one-time Jan 2-6, 2027 takedown. Include leap day, year rollover, both DST changes and a suspended tab crossing midnight. Verify rising and falling values numerically. Check that the calendar does not replay a full year on scroll. Compare operational states at identical lighting in the lab. Exercise closure and early-close resolver tests without changing live records.

**Weather evidence.** Capture every §06A state at the street and doorstep on desktop and portrait phone, at noon and after dark, on Jul 15 and Jan 15. Add rain on Nov 21 and Apr 25. Confirm both signs, the door and the rainbow are readable in the heaviest rain and thickest fog, and that the porch light stays off at an overcast noon. Test the 90-minute limit, DST, tab resume, a malformed response, an unknown condition, a timeout and a reading that arrives mid-walk. Automated tests use recorded real provider responses and never call the live service.

### Interaction and resilience

- Check direct visits, saved view choice, plain switch both ways, variant A, full B, route changes, back navigation, hard refresh, slow network, resize and fast reverse scrolling. Confirm one context and no accumulating event handlers or GPU buffers.
- Check keyboard order, meaningful names, focus visibility, reduced motion, touch accuracy and ordinary page scrolling. Verify door hit area at multiple progress points and orientation changes. Confirm one activation reaches /login, no credentials needed. Verify the builder sign remains usable.
- Exercise unavailable WebGL2, context loss and restoration, missing photo, corrupt or missing candidate asset, delayed fonts, cancellation during load and background/resume. Confirm useful fallback, readable lettering, no GL errors or unexplained console failures.
- Compare original and upgraded timings under the same conditions. Record first visible frame, worst startup intervals, median, p95, sample count, draw work, geometry, calls, upload and memory estimates. Label estimates. Separate capped frames from rendering cost. Measure CLS, LCP and blocking time with world on and off. No invented readings or inferred physical-device results.
- Store review evidence privately with revision, date, time, viewport, progress, tier and state in filenames. Record links or approved relative locations in the handoff. Keep traces containing session information out of Git.

## 12 · Release and recovery

**Separate from the live account until release.** Build and review only in the local development lab.

- Do not touch the live Vercel project, its environment variables, the live Supabase project, auntiestykes.com or any family data. No migrations. Weather needs no database.
- Treat .env.local as live credentials. Never print them, and never sign in or submit a form while testing the candidate.
- Keep the weather handler in api/_lib/ during development. Add the public api/weather.ts route only in the authorized release, so an ordinary push cannot publish a new endpoint.
- Production code must not request or supply weather before release. With no weather supplied, shared renderer and shader edits must reproduce today’s yard, proven by tests and matched captures.
- Changes in shared files still ship with the next push to main. Each handoff must say plainly whether the working tree is safe to push or must wait. Only Chris commits and pushes. No branches.
- If the owner needs a hosted preview on her phone, propose a separate project with no live credentials and wait for Chris’s approval.
- Release adds one switch that turns weather off and returns the calendar-only yard without removing the upgrade.

Before release, verify the candidate can replace only the selected yard implementation while retaining the same host, plain view, variant behavior and navigation. Validate a private production build with the intended import and version-matched assets. Confirm no lab, private source, debug flags or duplicate world downloads. Keep the previously verified production artifact and its matching assets available for recovery. Identify the exact last approved deployment and owner-controlled rollback action before cutover.

Stop release for blank canvas, broken login, missing plain fallback, unreadable signage, incorrect seasonal or operational state, exposed private content, unexplained regressions or exceeded limits. If a problem appears after an authorized cutover, report the reproduction and affected devices immediately. The owner can restore the prior verified deployment and matching assets. Recheck landing, plain switch, door and calendar after restoration. Do not change backend state or delete the original implementation as a cleanup step.

## 13 · Living handoff

**Current phase** - Live Yard follow-up (Revision 16). Carport braces turned the right way round, after the lap edges in Revision 15. **Next action** - Chris reviews the braces, restores the missing accessibility dependency and matching Chromium test browser, and runs the full checks and physical iPhone Safari review before release. The full-year review (Phase 8) and the owner's sign-off (Phase 10) have not been done.

**Revision 16 - 2027-01-02 - Carport braces**

Starting at 3472476, clean working tree. A visitor pointed out that the carport braces looked short and unfinished. All three were modelled backwards: each started at the top of its post and ran down into open air. Turned each one half a turn in place, so its foot is in the post and its head is in the beam. Same size and color. Chris then spotted that the middle post was braced on one side only, so it gained a fourth, matching brace toward the back: each opening between posts is now braced at both ends.

Changed in src/world/art/architecture.bin itself: the x and z positions and normals of the 72 original brace vertices in the "Carport gable" group, and 24 vertices (12 triangles) added for the fourth. Every other vertex and triangle is unchanged. Manifest updated, src/world/yard.bin rebuilt with npm run yard:bake (51,478 vertices, 251,852 bytes). New test in tests/worldArt.test.ts checks that all four braces meet their post and the beam; the architecture index fingerprint there was updated for the added brace.

**The private Blender master (architecture.blend and architecture.py, Revision 7) still has the three braces backwards and no fourth.** It was not available here. Fix them there before the next export of this layer; until then a fresh export brings the fault back and the new test fails.

**Revision 15 - 2027-01-02 - Carport siding**

Starting at 7c98466, clean working tree. The existing architecture export already has 16 sloped side-wall courses, but the identical face shading and horizontal undersides disappear under diffuse light and near eye level. Added 15 downward-facing beveled lap joints, positioned from the actual decoded side-wall course endpoints, through the offline assembly in src/world/art/entrance.ts. Existing architecture.bin, all Blender masters, front siding, carport posts, shadow shaders, weather and independent porch light untouched. No change to address/privacy, portal or database code. Rebuilt src/world/yard.bin with npm run yard:bake; added regression coverage in tests/worldArt.test.ts. No files deleted. Total 51,454 vertices and 251,803 bytes (+60 vertices, +458 bytes), below 60,000 and 300,000. No new draw call or runtime dependency.

Verified 581/581 unit tests, including all 15 joints, preserved source indices/geometry, and exact baked-file round trip. Targeted ESLint and app/API/test/scripts TypeScript checks exit 0. Full lint remains at 23 errors in e2e/landing.spec.ts because the declared @axe-core/playwright is missing; npm run typecheck and npm run build exit 2 for that missing package. Direct Vite bundling succeeds with only the two documented zod warnings. Budget exits 1 on the same pre-existing entry script 105.5/100.7, CSS 11.1/11.0 and world 23.6/23.4 kB caps. No limits changed.

Visual review: desktop 1440x900 and phone 390x844 at the walk start, Jan 2 noon, overcast (e2e/screenshots/carport-siding-desktop.png and carport-siding-phone.png, ignored local review captures). Used installed Chromium 160.0.8195.19 as supplementary evidence, not the missing pinned test browser. Both captured the joints, one context and zero GL or page errors. Pinned Playwright test execution still blocked by missing Chromium 1255; physical iPhone Safari unverified. A prior roof pixel test still assumes January calendar snow; update and verify that test in a separate validation pass. No Git mutation or deployment.

**Revision 14 - 2027-01-02 - Live snow only and early string-light takedown**

Chris requested that snow appear only through the live weather and that the decorative lights come down now. The calendar no longer supplies snow or flakes. The existing live-weather easing drives the snow masks, including roof, ground and branches, from the observed snowfall intensity. This does not measure real snow depth or retain accumulation after snowfall ends. No new provider, endpoint, dependency, asset, database or deployment. The recurring Dec 1-Jan 6 light schedule remains; Jan 2-6, 2027 is the sole exception. The independent porch light remains unchanged.

Starting at 4adde5a, clean working tree. Modified src/world/{season,particles,renderer,types,weather,weatherLook}.ts, tests/{worldSeason,worldParticles,worldStringLights,worldWeatherLook}.test.ts, e2e/yard.spec.ts and this blueprint. No files deleted. Existing snow geometry and shaders retained.

Checks: npm test 580/580, exit 0. Targeted ESLint over the changed runtime and unit test files and tsc --noEmit for app, API, test and scripts configs each exit 0. Full npm run lint (1429 errors), npm run typecheck (exit 2), npm run build (exit 2), and npm run test:e2e (exit 1) blocked by missing declared @playwright/test in local node_modules; browser test execution and iPhone Safari remain unverified. Direct Vite production bundling succeeded for diagnostic sizing, with only the two known upstream zod warnings. npm run budget exit 1: entry 105.5/100.7, CSS 11.1/11.0, world 23.6/23.4 kB. A read-only HEAD baseline build with the same Windows toolchain was already over all three caps: world 23,554 bytes before versus 23,551 after, entry 105,509 versus 105,503, CSS 11,050 unchanged. No budget changes.

Next action: restore the declared Playwright installation, rerun full validation and review the actual desktop and iPhone Safari views before Chris commits and pushes. No Git mutation or deploy. The release gate remains open.

**Revision 13 - 2026-12-31 - The swap**

*Decisions from Chris.* The weather states look correct. The string lights stay. The upgrade is to replace the live yard, tonight if he judges it done.

*What changed.* The shaders and renderer of the upgrade are now src/world/shaders.ts and renderer.ts. src/world/candidate/ and devRenderer.ts are gone: shadow, chalk, journey, weatherLook and weatherFeed moved to src/world/, and the Blender exports with the code that places them to src/world/art/. WorldHost.ts loads the yard, follows the weather once the first frame is drawn, and shows the plain landing if the yard cannot load. api/weather.ts is the public route. LIVE_WEATHER in config.ts is the off switch.

*One file.* npm run yard:bake packs the drawn yard and all five exports into src/world/yard.bin: 251.4 kB to download, 51,394 vertices, every number exact. It is compressed by us, because hosts commonly send unknown file types uncompressed, and the five exports would then have been 812 kB. It is unpacked with DecompressionStream (Safari 16.4 and later). Older browsers get the plain landing. A test fails while yard.bin is out of date.

*Size.* World script 36.2 to 23.4 kB, inside the original 23.4 kB limit. Visitors no longer download any building code. Builds also strip shader comments (vite.config.ts). The retired Open / Closed sign's lettering was removed.

*Proof it is the approved yard.* Against the Phase 7W version: 0 of 1,600,000 color values different in each of eleven views, six calendar dates and five weather states. The built site against the development site: 0 pixels different.

*Checks, Linux, Node 22, software rendering.* lint, typecheck and build exit 0 with only the two known zod warnings. Unit tests all pass. Browser tests 136 of 138: the two failures are the sign color check known since Phase 0. Two yard.spec.ts tests were rewritten because the windows are no longer flat panes. npm run budget exits 1 on the entry script and entry CSS, both over before this work.

*Caution: speed.* With no graphics card, at phone size, the first frame came at 1.8 to 2.8 s against 1.1 to 1.4 s for the live yard, and the median frame gap was 217 ms against 67 ms. That is not a phone measurement. It does mean a real iPhone reading (?meter=1, target median 16.7 ms, p95 at most 25 ms) should come before release. If it is slow, the first saving is fewer shadow samples in sunReaching (shaders.ts).

*Not done.* iPhone Safari. A real weather reading: with WEATHER_CONTACT unset the yard follows its calendar. The owner has not seen the winter change W2 (flakes only when it is really snowing).

*To undo after release.* In Vercel, promote the previous deployment (Instant Rollback). Nothing in the database changed.

*Safe to push?* **Pushing this releases it.**

**Revision 12 - 2026-12-31 - Phase 7W, bring in the weather**

*Decisions from Chris.* W1: National Weather Service, with his own email as the contact. W2: once a fresh reading exists, flakes fall only when it is really snowing. The owner still has to see W2 before release.

*Base.* cfd01dd, committed by Chris. No commit, branch, dependency, migration, asset or deployment by this phase.

*Files.* New: src/world/weather.ts, src/world/candidate/weatherLook.ts, src/world/candidate/weatherFeed.ts, api/_lib/weather.ts, tests/worldWeather.test.ts, tests/worldWeatherLook.test.ts, tests/weatherServer.test.ts, e2e/weather.spec.ts. Changed: src/world/candidate/{renderer,shaders}.ts, src/world/lab/WorldLab.tsx, vite.config.ts, CLAUDE.md, this document. No deletions.

*Built differently from 06A, on purpose.* All of it lives in the candidate renderer, so WorldHost.ts, renderState.ts, shaders.ts, renderer.ts and particles.ts did not change. The renderer fills the three spare render-state values itself, eases on every frame it draws, and keeps its own copy of the governor for rain and snow. Rain and live snow use one buffer uploaded once. Easing changes only how many are drawn. They fall in a box that follows the visitor, so the same budget looks fuller.

*Behavior.* Cloud dims only the direct sun in the shader, so the porch light stays off on a dark noon. Rain wets paving and the roof, washes the chalk out, and stays off the carport floor, the awning and lying snow. Leaves keep falling in rain. Petals, motes and fireflies stop. No lightning, flashes or sound. A failed, malformed, unrecognized or 90-minute-old reading returns to the calendar yard, with nothing said.

*Server.* Station KCXY, Capital City Airport, New Cumberland. The contact comes from the server-only WEATHER_CONTACT variable, because this repository is public. There is no api/weather.ts, and a test fails if one appears. At release: add that route around answerWeather, set WEATHER_CONTACT in Vercel, start the feed from the landing after the first frame, add the off switch in section 12, and update the guard test.

*To review.* /__world-lab?walk=1&candidate=1&weather=rain, with clear, cloudy, overcast, drizzle, rain, storm, snow, mixed, fog or none, optional wind=0 to 1, and date and minutes as before. For the real sky, put WEATHER_CONTACT=<email> in .env.local, restart npm run dev and use weather=live. Only the local dev server answers it.

*Checks, Linux, Node 22.* lint, typecheck, test (573/573) and build exited 0, with only the two known zod warnings. **The production build is byte-identical to a build of cfd01dd.** With no weather, six dates and walk positions match cfd01dd exactly, 0 of 1,600,000 color values different in each. weather.spec.ts passed 14/14. candidate, landing, plain and yard specs: 94 of 100 passed. The same 6 fail on cfd01dd in this environment: the known sign color check, and two console checks that object to the stand-in database address used here. Software rendering, not device timing.

*Budget.* npm run budget still exits 1 on the unchanged entry script (105.4 of 100.7 kB) and entry CSS (11.1 of 11.0 kB). WorldHost is 22.5 of 23.4 kB today. **First measurement of the release size:** a private build with the candidate in the live renderer's place gives a WorldHost of 32.2 kB at Phase 7 and 36.2 kB with weather. Both are over the 23.4 kB cap. Not raised. Decide before Phase 9.

*Not done.* No real reading has been seen. The service's address could not be read from the build environment. The unit tests use observations written from its published schema, not recorded ones, so the 06A rule on recorded responses and the station check stay open. Physical iPhone Safari and GPU timing also stay open. Night lawn signs are still dark, as in earlier phases.

*Safe to push?* Yes. Nothing visitors download changes.

**Revision 11 - 2026-12-31 - Phase 7, compose the journey**

Chris authorized continuation after Phase 6. This section creates src/world/candidate/journey.ts, src/world/candidate/chalk.ts and tests/worldJourney.test.ts. It edits src/world/candidate/{renderer,shaders}.ts, src/world/lab/WorldLab.tsx, e2e/candidate.spec.ts, docs/WORLD-ASSETS.md, src/world/PROVENANCE.md and this handoff. Retain the pending Phase 6 files above base 46317a0 including interior.bin and its manifest. No deletions, dependencies, Git writes, changes to the public walk or portals, cap changes or deployment.

Review C:/workspace/Tykes-Phase7/Phase-7-Journey.html. Matched Chromium views at 0, 24, 52, 79 and 100 percent on 960x600 and emulated 390x844. Before is Phase 6. The original opening cropped the daycare sign. Increasing fitAspect was ineffective at the 80 degree cap. A portrait-only target adjustment eases out by 32 percent. No change to eye positions, desktop path, scroll timing, door interaction or release switch. Inspect motion at /__world-lab?walk=1&candidate=1&date=2026-07-15&minutes=794. Remove candidate=1 for the live yard. Use 2026-07-19 for worn chalk, 2026-12-21 for winter, &flags=wetness for the fully wet chalk test. Still captures may show a local offline data notification from unavailable network requests.

The five original chalk motifs rotate on Eastern Mondays. Mipmapped 512 square RGBA, about 1.33 MiB including mipmaps, generated on the client at startup and on week changes, no mesh bytes or draws added. Existing 51,394 vertices and 287,929 Node gzip bytes. The actual weather feed is reserved for 7W. Grass, flower stems and heads, tree crowns and curtain hems share a snow-damped breeze. Mid and high allow a short bay curtain gust and one autumn leaf lifting on separate intervals, attenuated by distance, season and light. Scroll does not start events. Low and reduced motion disable these discoveries. The shadow cache stays at rest. No Blender regeneration required. Keep the prior private masters and manifests. Record a fresh comparison if any export changes the curtain bounds or the anchored leaf near (3.237, 6.446) with variation 27/256.

Validation on Windows. npm run typecheck, npm run lint and npm test passed with 531/531. The first run caught browser types in the Node-only calendar tests and hard-coded chalk colors. Split the drawing module and used the existing palette without changing compiler settings or palette guards. npm run build exited 0 with only the known two zod annotation warnings. npm run budget exited 1 with the same entry script 105.5 / 100.7 kB and CSS 11.1 / 11 kB. World passed at 22.5 / 23.4 kB. git diff --check passed.

Playwright via Vite on 127.0.0.1:5309 and C:/workspace/Tykes-Phase5/isolated.config.ts. Ran candidate.spec.ts --workers=1 --trace=off --timeout=90000 --grep "one click|works from the keyboard|builder link|reduced motion". Six click, keyboard and resize checks passed. The two reduced-motion cases initially expected the calibration fallback. Corrected them to check the actual walk photo and zero canvases. They timed out while captures were running and both passed in isolation with the same timeout. All eight passed across runs. Browser runner warned about ignored NO_COLOR. All 26 gallery images decoded in Chromium. No GL errors in capture runs. No physical Safari, GPU timings or live precipitation evidence. Check the brief curtain and leaf movements on hardware before release. Existing dim night lawn signs and cold-start risk remain.

**Revision 10 - 2026-12-31 - Phase 6, open the home**

Chris authorized the next phase after the garden. No cap or release change. Base at handoff is 46317a0. Created src/world/candidate/interior.bin and interior.manifest.json. Repacked src/world/candidate/architecture.bin and architecture.manifest.json. Edited src/world/candidate/{entrance,load,shaders,tags}.ts, src/world/lab/WorldLab.tsx, tests/worldCandidate.test.ts, e2e/candidate.spec.ts, docs/WORLD-ASSETS.md, src/world/PROVENANCE.md and this blueprint. No deletions, dependencies, Git writes or deploy. Public landing, portals and data untouched. Open /__world-lab?walk=1&candidate=1 for review. Remove candidate=1 to recover the original yard. light=old excludes both garden and interior.

Fictional shallow recesses replace the opaque bay and window panels. The lit shader cuts the front backing in the existing frames, projects a reflection onto the glass plane and uses the existing windowGlow schedule. The original runtime rainbow sits behind the frame. A missing image leaves a warm wall. Folded curtains are stationary until Phase 7. The entry shows a train, bunting, framed landscape and books. No identifying image or floor plan is embedded. The outward door, lamp, hotspot, swing and routing remain unchanged. Preserve that timing.

Private C:/workspace/Tykes-Phase6/ contains interior.blend and interior.py. Use Blender 5.3.1 from that directory with `blender -b --factory-startup --python-exit-code 1 -P interior.py -- export` to export the saved master. Omit -- export only to rebuild it from the script. `python pack.py` repacks the Phase 3 architecture export in the sibling Tykes-Phase3 folder. Copy verified bin and manifest pairs together. Master reload gave identical SHA-256 despite denied thumbnail and extension cache writes. Original Allen Code Co. work recorded in both rights files. Architecture decoded identically, saving 13,308 bytes. Interior adds 3,124 vertices and 1,562 triangles, 50,708 raw bytes and 7,941 Node gzip bytes. The Python manifest reports 7,715 with a different compressor. Five files total 287,929 / 300,000 Node gzip bytes. Yard 51,394 / 60,000 vertices.

Review C:/workspace/Tykes-Phase6/Phase-6-Interior.html. All 44 embedded views decoded in Chromium. Desktop 960x600 and touch emulation 390x844, July 15 at 13:14 and 21:30, open and closed, plus missing photo at 13:14. December 21 at 17:00 has zero direct sun and windowGlow 1 open versus 0.1 closed. Both July 21:30 overrides correctly dim to 0.1 outside the hours ramp. No GL errors in these runs. Click and touch reached /login in daylight and after dark. Inside holds the real swing endpoint only for the screenshot. Software rendering gives no hardware timing evidence. Physical iPhone Safari, GPU timing, phone sign framing and dim lawn signs remain outstanding.

Targeted Playwright via Vite on 127.0.0.1:5309 and C:/workspace/Tykes-Phase5/isolated.config.ts, `playwright test candidate.spec.ts --workers=1 --trace=off --timeout=90000 --grep "one click|keyboard|damaged interior|no Blender export"` with that config. Desktop 1440x900 and Chromium phone, exit 0, 10/10. Initially two desktop tests timed out polling the door over the automation connection, including an isolated retry. In-page measurement saw 117 to 752 px in 621 ms in one diagnostic. Moved the test measurement to animation frames with identical >300 px and 10 second bounds. No app timing change. Playwright reported NO_COLOR ignored under FORCE_COLOR.

npm run build exited 0 with only the two known zod annotation warnings. No candidate binary or lab reference in dist. npm run budget exited 1 with unchanged entry script 105.5 / 100.7 kB and CSS 11.1 / 11 kB. World chunk passed at 22.5 / 23.4 kB. Keep these separate from the candidate geometry limits. Initial typecheck rejected the test's Node Buffer passed directly to the hash. Reused the typed byte array. Final npm run typecheck, npm run lint, npm test (528/528) and git diff --check exited 0.

**Revision 9 · 2026-12-31 · Phase 5, garden walk**

Started from 2054b87 plus uncommitted Phases 3 and 4. Preserved those changes. Added src/world/candidate/garden.bin and garden.manifest.json. Repacked candidate/trees.bin and trees.manifest.json. Updated candidate/{asset,entrance,load,shaders,shadow,tags}.ts, src/world/lab/WorldLab.tsx, tests/worldCandidate.test.ts, e2e/candidate.spec.ts, docs/WORLD-ASSETS.md, src/world/PROVENANCE.md and this handoff. No deletions, new dependencies, Git mutations or deployment. Development preview /__world-lab?walk=1&candidate=1. Omitting candidate returns to the original yard. The light=old comparison keeps the earlier landscaping because the original lighting shaders lack garden roles.

The garden replaces the original hedge block, snow caps on those bushes, stepping stones and stripe strips. It uses a shallow contoured lawn with a shader stripe, eleven irregular beveled stones, five tapered borders, river stones, grass, evergreen layers, staggered bulbs, summer cones, autumn flowers, seed heads and leaf litter. Seasonal thresholds are shared by color and shadow passes. Lawn snow is masked separately from the clear crossing. Ramps use the existing leaf, blossom, turn and snow values. Keep the original hedge anchor layout for the existing bulbs.

Private editable source and evidence live under C:/workspace/Tykes-Phase5. From that directory use Blender 5.3.1 with `blender -b --factory-startup -t 2 --python-exit-code 1 -P garden.py -- export`. Omitting the final two arguments overwrites the master from the script. Back up manual edits first. Reopening garden.blend produced the same SHA256 e984dc261a2b3270505b52d08f2bcb36ffe6bb23b3a4058677dd44b4c25d23d1. The thumbnail and Blender extension cache were unwritable. Both master and export saved. Run pack.py with Blender's -P option against the unchanged Tykes-Phase4 private tree export for ATYK v2. Delta indices recover 70,809 bytes gzip. Verified identical decoded tree arrays, groups and anchors against Phase 4. V1 remains supported for the entrance and architecture.

The garden adds 12,216 vertices before removing old geometry, yielding 48,486 total of 60,000. Node gzip totals 293,296 bytes of 300,000 for the four files. Only 6,704 bytes remain. Reclaim space before Phase 6 by evaluating the same lossless packing for the two v1 exports. Test actual transfer encoding before release.

Phase-5-Garden.html contains 48 verified captures at 0/35/60/85% for six dates (spring, summer, autumn, holiday night, winter and thaw). Chromium 960×600 and touch-emulated 390×844 traversed to 100% and back to 0% in steps on all six dates with one context and no GL errors. The earlier local data fetch alert remains visible on some frames. The existing phone framing and nighttime signs remain open. Physical iPhone Safari, real GPU timing and smooth continuous scrolling under load are unverified.

git diff --check, npm run lint, npm run typecheck, npm test (526/526) and npm run build passed with only known zod build warnings. npm run budget failed on unchanged entry JS 105.5/100.7 kB and CSS 11.1/11.0 kB. WorldHost passed at 22.5/23.4. No .bin files in dist. Candidate Playwright filters for damaged garden, no Blender export and one click reported 5 of 6 passing before the runner stalled on shutdown and was interrupted. Desktop login timed out under tracing, including in isolation. The same desktop test passed in isolation with --trace=off in 29.4 s at the original 30 s limit. A separate 1440×900 software-rendered walk reached /login after 16.3 s from scroll. The cause of the timing variance remains unconfirmed. Keep this open for performance work. No release approval.

**Revision 8 · 2026-12-30 · Phase 4, seasonal trees**

Starting from 2054b87 plus the uncommitted Phase 3 work. Kept all previous edits. Added src/world/candidate/trees.ts, trees.bin and trees.manifest.json. Updated candidate/{entrance,load,shaders,tags}.ts, src/world/lab/WorldLab.tsx, tests/worldCandidate.test.ts, e2e/candidate.spec.ts, docs/WORLD-ASSETS.md, src/world/PROVENANCE.md and this handoff. No deletions, dependencies, live builder edits, commits or deployment. Omit candidate=1 in the lab to compare with the original.

The candidate replaces the original tree block while preserving its ground contact ellipse. The shared seasonal controls drive buds, layered red fans, late leaf loss, snow ridges and a strand of 149 bulbs placed on the new limbs. Four distant trees and a tiered spruce share the export. The breeze moves the upper maple and leaves together. The cached sun shadow follows the solar and seasonal state, not each wind oscillation. Particle bounds come from the exported canopy. A future change to yard part order or hedge lighting must recheck the tree and strand boundaries.

Private source and evidence under C:/workspace/Tykes-Phase4. Run Blender 5.3.1 from that directory with `blender -b --factory-startup -t 2 --python-exit-code 1 -P trees.py -- export` to export saved edits to trees.blend. Without the final two arguments the script rebuilds and overwrites the master. Keep a backup before rebuilding. The bulb points are stored in the scene's bulbs property. Update these if branches are repositioned. Reopening the master produced identical bytes, SHA256 872ac9bcbaea68ce8f3d31c4da735e74a08abc25753e2634c83a610628c93d81. User thumbnail and extension cache writes were denied, but Blender saved and reopened the master.

Reviewed the bare silhouette before foliage, then adjusted the forks, eave clearance and snow. Phase-4-Maple.html contains 24 final captures, street and turn at 960×600 and 390×844, April 13, July 15, October 15, November 21, December 15 night and January 15. Chromium reported one context and zero GL errors on all 12 walks. The portrait turn still crops part of the maple. Keep camera review for Phase 7. Remaining Phase 3 issues including real Safari and desktop GPU timing still apply.

Final candidate 43,524 vertices of 60,000. Trees 11,378 vertices and 244,886 bytes raw. All three assets total 288,198 bytes gzip using Node, leaving 11,802 of 300,000. Confirm actual transfer encoding before release. npm run lint, npm run typecheck, npm test (523/523) and npm run build exited 0 with only known zod build warnings. npm run test:e2e -- e2e/candidate.spec.ts --workers=1 --timeout=60000 with the walk, click, context recovery, missing tree and export isolation filters reported 10/10 passing. Runner stalled on shutdown and was interrupted. npm run budget exited 1 on the unchanged 105.5/100.7 entry script and 11.1/11.0 entry CSS. WorldHost passed at 22.5/23.4 kB. No release approval.

**Revision 7 · 2026-12-30 · Phase 3, exterior**

Starting at 2054b87. The private Phase 1 folder in Revision 4 was unavailable. Kept the entrance binary intact and authored a separate editable layer on top of the existing shell. The Blender file contains the new layer only. Roof courses with continuous pitch, ridge, fascia, soffits, lap siding, corner boards, staggered brick faces, shutter louvers, sash, bay trim, corbels, posts, braces and rail cap share the existing yard buffer. No new draw pass. The first roof showed aliasing and the first ridge exceeded the snow plane. Corrected both before final captures.

Private workspace folder Tykes-Phase3 under C:/workspace holds architecture.blend, architecture.py and Phase-3-Architecture.html. Retain these separately from Git. In that directory run Blender 5.3.1 with `blender -b -t 2 --factory-startup --python-exit-code 1 -P architecture.py -- export` to export saved edits. Omitting `-- export` rebuilds the master from the script and overwrites it. Keep a separate copy before rebuilding. Reopening the saved master gave identical bytes, SHA256 1cc7030d15811fccf6ca9e30858eb9f0b191b9aebea815c60d0cdac27462815e. Blender could not write user thumbnail and extension caches. The saved master reopened successfully.

Added src/world/candidate/architecture.bin and architecture.manifest.json. Changed src/world/candidate/{load,entrance}.ts, src/world/lab/WorldLab.tsx, tests/worldCandidate.test.ts, e2e/candidate.spec.ts, docs/WORLD-ASSETS.md, src/world/PROVENANCE.md and this document. No deletions. Unchanged live yard. Candidate only at /__world-lab?walk=1&candidate=1. To compare with the live yard omit candidate=1. No deployment or Git operation required to switch back.

Final count 51,122 of 60,000 vertices (8,878 remaining), 280,508 bytes combined raw artwork, 113,193 bytes combined Node gzip. npm run lint, npm run typecheck, npm test (519/519) and npm run build passed after test typing corrections. Only the known zod build warnings. npm run budget failed on the existing entry JS 105.5/100.7 and CSS 11.1/11.0 kB. WorldHost 22.5/23.4 kB. No candidate binaries in dist. Do not increase limits.

All 22 candidate Playwright cases reported passing on desktop and phone Chromium with one worker. Reviewed 24 captures at 0/35/60/100 percent on 960×600 and 390×844, July noon, January noon and December night. All six runs had one context and no GL errors. Existing local data alerts appear in some desktop views. The clipped phone yard sign, dark lawn signs, earlier yard color checks, physical Safari performance and real GPU timing remain open. The lab meter element only renders outside walk=1. No release approval.

**Revision 6 · 2026-12-29 · Phase 2, light the corner**

*State.* Starting revision adcd7f8, which carries the first-frame fix and is on GitHub.

*Decision: one cached shadow map.* A flat projected canopy shadow would need its own pass for the lawn, the wall, the step and the door, on every frame, and could not carry the awning, the eaves or an opening door. One map covers all of them. It is kept between frames and redrawn only when the sun moves a tenth of a degree, the leaves, blossom or mailbox flag change, or the door swings. That is at most once a minute, 868 times on the longest day and 523 on the shortest, plus every frame of a door swing. It fades out before the sun reaches the horizon.

*Also new.* Cooler skylight in shade and warm light thrown up from sunlit ground. Polished metal and window glass with a restrained sky reflection. An amber lantern after dark whose roof shades the wall above it. The brightest whites ease in, so snow, roof and siding keep their edges in winter noon light, one of the Phase 0 weaknesses. The live shade painted on the door is removed in the candidate because the real awning now does it. The drawn ground blobs stay only as faint contact shade.

*Files.* New: candidate/renderer.ts, shaders.ts, shadow.ts, tags.ts, src/world/devRenderer.ts and tests/worldCandidateLight.test.ts. Changed: candidate/asset.ts and the export, lab/WorldLab.tsx (light=old), src/world/WorldHost.ts (two lines that let the lab swap the renderer in development only), and both candidate tests. The shaders are the live ones with named passages exchanged, and fail a test if a passage moves. The renderer is a copy of the live one plus the map, and replaces it at release. A change to renderer.ts before then must be made in both.

*Model.* The awning, lantern, mailbox and lockset have metal roles. A gap between the awning’s slope and its scallops let a line of sun through and is closed. 12,356 vertices as before, 199 kB, 84 kB gzip, sha256 starts f01c986b95204674. Exports repeat exactly.

*Checks, Linux.* Lint, typecheck, test, build and budget exited 0. 423 of 423 unit tests passed. **The production build is byte-identical to a build of adcd7f8.** Browser tests with software rendering: 114 of 116 passed. The two failures are the yard sign color check from Revision 3. An unused counter was removed after that run; every check above and the phone candidate tests were repeated after it.

*Cost.* One more texture: 8 MB on mid and high tier, 2 MB on low. No extra draw call on an ordinary frame. With software rendering at phone size the median frame gap went from 67 to 100 ms. That is not a phone measurement, but it says the smoothing costs something per pixel, so **the iPhone reading decides whether to keep nine samples**. Fewer samples on slower tiers is the first saving.

*Known limits.* Shadows hold still while the leaves sway. The open doorway is still a flat panel until Phase 6. The yard sign, builder sign and maple are still very dark at night. The photo and lettering uploads after the first frame remain.

*Safe to push?* Yes. Nothing visitors download changes.

**Revision 5 · 2026-12-29 · Phase 1 accepted, live first-frame fix**

*Approved by Chris.* The Phase 1 look is the visual standard for the rest of the house. The deeper awning stays. The first-frame fix goes to the live yard now, ahead of the upgrade.

*Fixed.* src/world/WorldWindow.tsx now gives the host the visitor’s place on the walk before the first frame, so the yard no longer opens on the hero-card view and jumps. This is a live change, separate from the candidate. Starting revision 2e52a2a.

*Test.* e2e/landing.spec.ts records the camera of every frame. The new test failed on the old code with the camera at (13, 7, 38) and passes now on desktop and phone, on a first visit and on coming back from another page. A second test confirms the hero card keeps its own view.

*Checks, Linux.* Lint, typecheck, test, build and budget exited 0. 413 of 413 unit tests passed. Entry script 99.8 kB, entry CSS 11.0 kB, WorldHost 22.5 kB, all unchanged. Browser tests with software rendering: 108 of 110 passed. The two failures are the yard sign color check from Revision 3. Not measured on an iPhone.

*Still open.* The photo and lettering uploads right after the first frame (Revision 3) can still cause a brief hitch on a phone. An iPhone ?meter=1 reading, W1 and W2 are still needed from Chris.

*Safe to push?* Yes. To undo it, restore src/world/WorldWindow.tsx from 2e52a2a.

**Revision 4 · 2026-12-28 · Phase 1, prove the pipeline**

*Answers from Chris.* Blender 5.3 is installed on his PC. Source files live in the private folder AUNTIE 3D REMODLE on his Desktop, outside this repository. The allowances in Revision 3 are approved: up to 60,000 vertices and 300 kB for new artwork. The 40,000 test in tests/worldYard.test.ts guards the live yard and is unchanged until release. Not yet answered: the first-frame fix, an iPhone reading, W1 and W2.

*Built.* The front door corner in Blender 5.3.1: six-panel door, casing, threshold, hinges, lockset, ribbon and bow, welcome sign, lantern, mailbox and flag, folded awning with scallops, ivy in leaves, bevelled step, and lapped siding across the whole front. Contact shade is baked per vertex into its own byte, never into tag or variation. The door group and the fixed porch do not shade each other, so an open door leaves no ghost.

*Files.* New in src/world/candidate/: asset.ts, entrance.ts, load.ts, entrance.bin, entrance.manifest.json. New tests/worldCandidate.test.ts and e2e/candidate.spec.ts. Changed: lab/WorldLab.tsx (candidate=1 and walk=1), scripts/budgetCheck.ts and its test (the build check refuses the candidate in production). Source, scripts, export and review images are in the private folder, with a README covering regeneration and rights.

*Format.* One binary, version 1: palette names and tag names in the header, 13 bytes per vertex plus indices. The decoder checks the version, lengths, counts, bounds, colors, tags and indices before returning. The existing renderer and shaders are unchanged.

*Evidence.* Two exports are byte-identical, and so is one after rebuilding the .blend from scratch. sha256 5e783a72d907df974e511c81ab36647fac748304bde5d364bbd72c3cfbd93aea. 12,356 vertices, 199 kB, 84 kB gzip. The full yard with it is 46,094 vertices and 2.14 MB of mesh data, against 36,258 and 1.68 MB. No extra draw call. Decode about 3 ms and swap about 23 ms in Node on the test machine, not a phone.

*Checks, Linux.* Lint, typecheck, test, build and budget exited 0. 413 of 413 unit tests passed. **The production build is byte-identical to a build of f0e420f.** Browser tests with software rendering: 103 of 106 passed. Two are the yard sign color check from Revision 3. One landing test timed out with two browsers sharing the machine and passed 3 of 3 alone. The full browser run came before a last style-class change to the lab’s failure message; lint, types, unit tests and build were rerun after it.

*Design changes to approve.*
- The awning is about 0.4 deeper than the live one. The live door swings through its own awning. The new one opens underneath it. At the final desktop view the awning is just above the frame.
- The hinge moved to the door’s outside corner so the open door clears its casing.
- The siding, first planned as a section, covers the whole front so old and new do not meet mid-wall. The carport side wall is still flat until Phase 3.

*Known limits.* The open doorway is still a flat warm panel until Phase 6. Round bushes beside the new ivy now look plain, Phase 5. No sun shadows yet, Phase 2. Not measured on an iPhone or a real desktop GPU. The .blend was made and opened with the 5.3.1 module, not yet in the Blender app on Chris’s PC.

*Safe to push?* Yes. Nothing visitors download changes. Leave the “Claude outputs” folder out of the commit.

**Revision 3 · 2026-12-28 · Phase 0, preserve and measure**

*State.* Revision f0e420f7538e522265f24c79ebbd72a56c693bcb. Measured in a separate clone with no .env.local and no route to Supabase. Files changed in the repository: this document, one row in WORLD-NUMBERS.md and one pointer in CLAUDE.md. No application code, asset, dependency or production change. The working tree is safe to push.

*Checks, Linux, Node 22.24.0.* Lint, typecheck, test, build and budget all exited 0. 399 of 399 unit tests passed. Only the two known zod build warnings. Entry script 99.8 kB, entry CSS 11.0 kB (at its cap), WorldHost 22.5 kB of 23.4, largest other chunk 58.8 kB, all gzip.

*Browser tests.* 92 tests with software-rendered Chromium 1243, not the 1255 build Playwright 1.65.2 expects. 78 passed on the first run. 14 failed, 12 of them because the test environment blocked the database address and web fonts. Those 12 passed with local stand-ins. **2 remain failing here:** “the yard sign shows pink letters” on desktop and phone. From the distant lab camera the lettering averages to dark purple, below the test’s pink threshold, even with Fraunces loaded. The lettering is crisp on the real walk. Whether this fails on Chris’s Windows GPU is unknown. The latest e2e results in the repository folder show a missing Playwright browser, in the one report inspected, not an app failure.

*Cause of the first-frame jump: found.* The first frame is drawn before the scroll position reaches the host, so WorldHost falls back to spec.camera, the hero-card view at (13, 7, 38), then snaps to the walk start at (15, 1.75, 11.6). It happened in 5 of 5 production-build runs, desktop and phone, cold and warm, for 1 to 3 frames, while the canvas was fading in. Passing the current progress to the host before module.acquire in WorldWindow.tsx removed it in 5 of 5 runs of a scratch copy. That fix is not applied. Add a test that asserts the first drawn camera when it is.

*Other startup work.* Straight after the first frame the main thread also uploads the 1287 × 1323 rainbow photo (29 to 147 ms here) and the 1024 × 1769 lettering (16 to 80 ms). Layout shift was 0 in all runs. These are software-rendering timings on a 2-core machine, useful for order and cause, **not** as device performance. The frame meter discards any gap of 250 ms or more, so ?meter=1 cannot show the worst startup stall.

*Scene today.* 36,258 vertices, 13,330 triangles, 1.68 MB of mesh data in GPU buffers, 383 string-light points, up to 8 draw calls. **tests/worldYard.test.ts caps the yard at 40,000 vertices**, well below the 65,535 limit in §08. About 3,700 vertices are free before that test must change.

*Reference set.* 90 captures: 9 dates and times from §11, five positions (0, 35, 60, 90, 100%), desktop 1440 × 900 and phone 390 × 844, motion frozen, real sign fonts, drawn camera checked before each shot. Delivered to Chris as a zip with the scripts that made them. Not in this public repository.

*Baseline weaknesses to improve, seen in the captures.*
- On the 390-pixel phone the opening view cuts off the start of “Auntie’s” on the yard sign.
- In winter noon light, siding, roof and snow merge into flat white and the house loses its edges.
- After dark the yard sign, builder sign and maple nearly disappear.

*Discrepancies.*
- The public landing never passes calendar events to the world. A closure or early close does not change the windows, although the resolver supports it.
- If the settings request fails, public visitors see a “Could not load your data” message with the raw technical error over the yard.
- AGENTS.md is older than CLAUDE.md. It still says parents can see attendance corrections, which contradicts the owner’s private-corrections rule. Where they differ, follow CLAUDE.md.

*Proposed preview isolation.* Put candidate code and its exported mesh under src/world/candidate/, imported only by the development lab. Add a walk mode to the lab that uses the real scroll stage and door link. Add a candidate marker to FORBIDDEN_IN_DIST so the budget check fails if any of it reaches production. Keep nothing under public/.

*Proposed allowances, not approved.* Up to 60,000 vertices in the single existing buffer, at most 300 kB transferred for the mesh, loaded only when the world is on, and at most two more draw calls. Today’s raw mesh arrays would be about 420 kB gzip, so the export must be compacted. Confirm against the Phase 1 corner before relying on these numbers.

*Not done.* Physical iPhone Safari, real desktop GPU timing, tablet, landscape and Lighthouse. Blender could not be checked from here, only the project folder is connected.

*Open items for Chris.* (1) Apply the first-frame fix to the live yard now, or hold it for the upgrade. (2) Is Blender installed, and which version. (3) A private folder outside this repository for Blender source files. (4) The isolation design and allowances above. (5) An iPhone ?meter=1 reading. (6) W1 and W2 in §06A, needed only for phase 7W.

**Revision 2 · 2026-12-28** — Live weather added to the design at Chris’s request: new §06A, phase 7W, weather evidence in §11 and live-account separation in §12. The earlier rule against an imported weather service in §06 is replaced. The §01 rule on APIs now allows one read-only weather endpoint. Documentation only. No code, asset, dependency, account, environment or deployment change. No build or tests were run for this revision. The nearest weather station and a real provider response have not been verified and belong to phase 7W. W1 and W2 are open. Next action is unchanged: Phase 0, when authorized.

**Revision 1 · 2026-12-28** — Blueprint written against the revision in §02. No Blender asset, new renderer behavior, preview route or implementation phase has been delivered. Existing production remains the reference. No design or asset budget increase approved.

**Next authorized build task when requested** — Phase 0, preserve and measure. Begin with the working tree and baseline evidence. Investigate cold-start stutter before adding geometry. No need to redesign the creative direction. The exact exporter format, shadow method, private Blender source location and new asset budgets remain engineering decisions to validate.

**Documentation-session measurements** — Current local build reported 100.1 kB entry script, 11.0 kB entry CSS and 22.6 kB WorldHost gzip rounded by the budget script. All passed. 399 unit tests passed. These are reference observations, not Phase 0 acceptance or physical Safari evidence.

### How to append each handoff

Keep prior entries. Update the current phase and next action at the top of this section. Each dated entry must state the following.

1. Phase, revision, working-tree changes, exact files created, modified or deleted and any unrelated work left untouched.
2. Visual decisions accepted, rejected or still under review. Include who approved changes to scope, caps or release.
3. Blender source location, version, regeneration command, manifest, rights record and resulting asset sizes where applicable.
4. Commands, exit codes, counts, warnings, browser failures, device evidence, missing checks and comparison against budgets.
5. Links to matched views and timing evidence, remaining defects, recovery instructions and production status.
6. One precise next action, its prerequisites and whether approval is pending. Stop after the named phase.

**Final creative test** — From the curb it must be her home. On the walk it must feel like this particular day. At the door it must be easy to come inside.
