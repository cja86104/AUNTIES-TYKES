# Tykes World — numbers

The record for the Tykes World budgets (spec §7, plan T0 and T7). Add one
row per phase. Sizes are gzipped kilobytes (1000 bytes) from `npm run build &&
npm run budget`. Frame times come from `?meter=1` on Chris's iPhone (Safari)
and on a desktop. Lighthouse runs against `npm run preview`. Lighthouse cannot
judge phone GPU work, so the iPhone reading is the one that counts.

## Targets

| Measure | Target |
|---|---|
| Entry script growth | at most 1.5 kB gzip over row zero |
| World chunk | 23.4 kB gzip for the approved yard |
| CLS, world on or off | under 0.1 |
| iPhone frame time | median 16.7 ms, p95 at most 25 ms |
| Desktop frame time | median at most 8 ms |

## Sizes (gzip kB)

| Row | Date | Entry script | Entry CSS | Largest other chunk | World chunk | Notes |
|---|---|---|---|---|---|---|
| Row zero (before any world code) | 2026-12-04 | 99.2 | 10.4 | 58.8 (vendor-supabase) | — | Chris's Windows build. Only the two known zod Rollup warnings. Limits set: entry script 100.7, entry CSS 11.0, any other chunk 61.8. |
| T2 estimate (not a real build) | 2026-12-04 | 99.2 (unchanged: nothing in production imports the world yet) | 10.4 | 58.8 | ≈ 11.5 | `WorldHost.ts` bundled alone with esbuild 0.21, minified, gzipped, in a scratch folder. The real chunk first appears in T3.3, when the landing imports `WorldWindow`; measure it there and set its limit to that plus 5 %. |
| T3.3 (landing wired, world off by default) | 2026-12-05 | 100.0 (+0.8 over row zero; cap 100.7) | 10.6 | 58.8 | 16.6 (limit set to 17.5) | Chris's Windows build. LandingWorld chunk 1.7 kB, loaded only with the world on. |
| T3.5 (photo, lettering, footer switch) | 2026-12-05 | 100.5 (+1.3; cap 100.7) | 10.7 | 58.8 | 17.8 (limit 18.7) | Chris's Windows build. Lab debug code now dropped from production. Entry has 0.2 kB headroom left: T4/T5 world code must load on demand. |
| Yard signs, string lights, walk hint, no text panel, builder credit (2026-12-09) | 2026-12-09 | 100.7 (+0.3 over the same build of a7027ed; at the cap) | 11.0 (at the cap) | 58.8 | 22.2 (**OVER** 18.7; a7027ed on the same build already 19.2) | Claude's Linux build (a copy with Linux packages), not Chris's Windows build, so re-measure there. The world chunk was over its limit before this change (the 2026-12-05 house remodel); these changes add 3.0 kB (Fraunces lettering and paragraph wrapping, plaque/turnY, sign and bulb shaders, the string-light layout, the phone-width camera fit, the builder's sign). Entry CSS reached its 11.0 kB cap with the credit pill's classes. The lights add no scene vertices (549 bulbs as points; the Yard stays at 36,026 vertices). Limit left as it is for Chris to decide. |
| Approved yard with linked builder sign and plain-hero fallback | 2026-12-10 | 100.7 | 10.9 | 58.8 (vendor-supabase) | 22.22 | Windows production build of `cb26ac5`. Chris approved the 23.4 kB limit, calculated from the measured size plus 5%, rounded up to 0.1 kB. |
| Blueprint Phase 0 baseline (no code change) | 2026-12-28 | 99.8 | 11.0 (at the cap) | 58.8 (vendor-supabase) | 22.5 | Claude's Linux build of `f0e420f`, not Chris's Windows build. Yard: 36,258 vertices, 13,330 triangles. |
| Yard upgrade with live weather, in place of the first yard | 2026-12-31 | 105.3 (**OVER** 100.7; 105.5 before this work) | 11.1 (**OVER** 11.0, as before) | 58.8 (vendor-supabase) | 23.4 (limit 23.4) | Claude's Linux build. Plus `yard.bin`, 251.4 kB, already compressed: 51,394 vertices. Before baking and trimming the same yard came to 36.2 kB of script |

## Frame time (ms)

| Row | Date | iPhone median | iPhone p95 | Desktop median | Desktop p95 | Notes |
|---|---|---|---|---|---|---|
| Row zero | — | — | — | — | — | No world yet |
| T2 lab, `layout=window` | 2026-12-04 | — | — | 33.3 | 33.5 | Desktop. The 30 fps cap for window layouts held for 600 frames; this shows the cap, not headroom |
| T2 lab, `layout=full` | 2026-12-04 | not measured | not measured | 16.7 | 16.9 | Desktop, 600 frames, the screen's refresh held. iPhone waits for a deployed build: the lab is dev-only and Chris's phone cannot reach the dev server. The draw-work readout was added afterwards so the desktop "8 ms or less" target can be read next time |

## Lighthouse, `/`

| Row | Date | World | Mobile LCP | Mobile CLS | Mobile TBT | Desktop LCP | Desktop CLS | Desktop TBT |
|---|---|---|---|---|---|---|---|---|
| Row zero | pending | off | pending | pending | pending | pending | pending | pending |

## Admin idle cost

| Row | Date | World | CPU while idle on the dashboard | Notes |
|---|---|---|---|---|
| Row zero | pending | off | pending | |
