# Tykes World — provenance

Every file in the world, where it came from, who owns it, and what changed.
Every task that creates a world file adds its row here (plan
`docs/superpowers/plans/2026-11-21-tykes-world.md`, task T0.3).

The Allen Code Co reference repository was not reachable from the machine
used on 2026-12-04, so files marked "planned port" are still to be ported.
Files written that day say "new". When a planned port is done, give the
source file's path here.

| File here | Source | Ownership | What changed |
|---|---|---|---|
| `scripts/budgetCheck.ts` | new, 2026-12-04 (plan names AllenCode `tools/budget/check.mjs` as the model; not reachable that day) | Chris Allen / Allen Code Co | Written fresh in strict TS from the plan's interfaces |
| `scripts/budget.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `src/world/matrix.ts` | planned port: AllenCode `src/world/matrix.js` | Chris Allen / Allen Code Co (own work) | JS to strict TS |
| `src/world/frameMeter.ts` | planned port: AllenCode `src/world/frameMeter.js` | Chris Allen / Allen Code Co (own work) | JS to strict TS |
| `src/world/governor.ts` | planned port: AllenCode `src/field/governor.js` | Chris Allen / Allen Code Co (own work) | JS to strict TS |
| `src/world/capabilities.ts` | planned port: AllenCode `src/field/capabilities.js` | Chris Allen / Allen Code Co (own work) | JS to strict TS |
| `src/world/contextRecovery.ts` | planned port: AllenCode `src/field/contextRecovery.js` | Chris Allen / Allen Code Co (own work) | JS to strict TS |
| e2e helpers | planned port: AllenCode `e2e/{world,pixels,worldtoggle}.spec.js` | Chris Allen / Allen Code Co (own work) | JS to strict TS |
| `src/world/types.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `src/world/clock.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | Mirrors `api/_lib/ai/clock.ts` (same zone, same Intl approach) |
| `src/world/season.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `src/world/hours.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | Closure rules mirror `src/lib/schedule.ts` |
| `src/world/palette.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | Colors from `src/lib/tokens.ts` |
| `src/world/sky.ts` | new, 2026-12-04; sun position uses the NOAA general solar position equations (public domain, US government) | Chris Allen / Allen Code Co | — |
| `src/world/config.ts`, `src/world/worldMode.ts` | new, 2026-12-04 (plan names AllenCode `src/world/worldSwitch.js` as the model; not reachable that day) | Chris Allen / Allen Code Co | Written from the plan's rules |
| `src/world/worldState.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `playwright.config.ts`, `e2e/plain.spec.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `src/world/matrix.ts`, `src/world/camera.ts` | new, 2026-12-04 (replaces the planned AllenCode port; not reachable that day) | Chris Allen / Allen Code Co | Standard column-major WebGL matrices |
| `src/world/geometry.ts` | new, 2026-12-04; PRNG is mulberry32 (public domain) | Chris Allen / Allen Code Co | — |
| `src/world/renderState.ts`, `shaders.ts`, `renderer.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `src/world/particles.ts`, `governor.ts`, `frameMeter.ts`, `capabilities.ts`, `detect.ts` | new, 2026-12-04 (replace the planned AllenCode ports) | Chris Allen / Allen Code Co | — |
| `src/world/hostLifecycle.ts`, `contextRecovery.ts`, `WorldHost.ts`, `WorldWindow.tsx`, `sceneSpec.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | — |
| `src/world/scenes/calibration.ts`, `src/world/lab/WorldLab.tsx`, `e2e/engine.spec.ts`, `e2e/labHook.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | Lab is development only |
| `src/world/scenes/yard.ts`, `e2e/yard.spec.ts` | new, 2026-12-04 | Chris Allen / Allen Code Co | The Yard, built from the T2.1 builders in the owner's palette |
| `src/world/LandingWorld.tsx`, `useWorldMode.ts`, `useStageProgress.ts`, `src/components/HomeHero.tsx`, `e2e/landing.spec.ts` | new, 2026-12-05 | Chris Allen / Allen Code Co | HomeHero holds the approved hero text and photo, moved out of Home.tsx unchanged |
| `src/world/texture.ts`, `decals.ts`, `PlainViewToggle.tsx`, `e2e/switch.spec.ts` | new, 2026-12-05 | Chris Allen / Allen Code Co | The porch photo and the plain-view switch |
| `src/world/art/asset.ts`, `entrance.ts`, `entrance.bin`, `tests/worldArt.test.ts`, `e2e/walk.spec.ts` | new, 2026-12-28 (blueprint Phase 1) | Chris Allen / Allen Code Co | The Blender entrance and its reader |
| `src/world/shadow.ts` and the light in `renderer.ts` and `shaders.ts`, `tests/worldLight.test.ts` | new, 2026-12-29 (blueprint Phase 2) | Chris Allen / Allen Code Co | Released with the Yard upgrade |
| `src/world/art/architecture.bin`, `architecture.manifest.json` | Blender 5.3.1 export, 2026-12-30 (Phase 3) | Allen Code Co | Original architectural layer generated with Codex. Loaded beside the approved entrance. |
| `src/world/art/trees.ts`, `trees.bin`, `trees.manifest.json` | Original Blender 5.3.1 export and integration written with Codex, Phase 4, 2026-12-30 | Allen Code Co. | Replacement for yard tree geometry and maple light strand |
| `src/world/art/garden.bin`, `garden.manifest.json`, `asset.ts`, `trees.bin`, `trees.manifest.json` | Phase 5, 2026-12-31 | Allen Code Co. | Original Blender garden and lossless delta encoding of tree and garden indices, created with Codex. |
| `src/world/art/interior.bin`, `interior.manifest.json`, `architecture.bin`, `architecture.manifest.json` | Phase 6, 2026-12-31 | Allen Code Co. | Original fictional rooms made in Blender 5.3.1 with Codex. Existing rainbow supplied at runtime. Phase 3 architecture re-encoded with delta indices. |
| `src/world/chalk.ts`, `journey.ts` | Phase 7, 2026-12-31 | Allen Code Co. | Original chalk paths and motion logic with Codex. Uses existing palette, garden, trees and interior. |
| `src/world/weather.ts`, `weatherLook.ts`, `weatherFeed.ts`, `api/weather.ts`, `api/_lib/weather.ts`, their tests, `e2e/weather.spec.ts` | new, 2026-12-31 (Phase 7W) | Chris Allen / Allen Code Co | Live weather, written with Claude. Data: National Weather Service, open data |
| `src/world/yardFile.ts`, `loadYard.ts`, `yard.bin`, `scripts/bake-yard.ts`, `scripts/yardBake.ts`, `tests/worldYardFile.test.ts` | new, 2026-12-31 | Chris Allen / Allen Code Co | The packed Yard and its reader, written with Claude |
