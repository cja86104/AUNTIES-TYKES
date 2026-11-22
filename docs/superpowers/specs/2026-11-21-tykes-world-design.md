# Tykes World: Design Spec

Date: 2026-11-21. Status: draft for Chris's review; the plan is `docs/superpowers/plans/2026-11-21-tykes-world.md`. Written by Claude (planning session) for Opus to build. Nothing in this document has been built.

## 1. Purpose and why now

Aunties Tykes is Chris's number one client (the owner is his sister-in-law, and she is particular). He wants to do something special for her: the three sides of the app (the public landing, the admin console, and the families' portal, about ten families) become one small, living 3D place, a home daycare's house, yard and big tree, that follows the real clock and the real seasons, with Ro (the owner calls her Roxie) living in it.

It is also the template for the next Allen Code Co world (allencodeco.com is the proven reference, and this is the "family-friendly, small, warm" sibling). Chris, 2026-11-21: allencodeco.com is the minimum standard; "not a super long walk down a road but for a daycare… a home daycare with ten [families] with Ro"; "she won't take something like mine" (so: warm, soft, her palette, not dark or technical).

Success means:
1. A visitor, the owner and a parent each see the same place from their own door, and it feels crafted, not templated: depth, light, motion with meaning, at least the polish of allencodeco.com.
2. Nothing the owner has approved is lost: her colors, the rainbow-wall hero photo, her Caveat note, the parent login, every page and every task works exactly as today, one tap from the world.
3. It is a skin over what exists: same routes, same store, same RLS boundary, same Ro (including her locked voice). Zero new data, zero new permissions.
4. Every frame on time on Chris's iPhone (Safari) and a laptop, measured and recorded; the plain site is always one switch away.
5. It is non-denominational and multi-country friendly: no holiday, religious or national imagery, in any language.

## 2. Hard constraints (copied from the repo's CLAUDE.md and Chris's standing rules)

- Palette: only colors from `src/lib/tokens.ts` and mixes of them (plus white for walls and snow). Fonts Nunito (display) and Inter (body) for all DOM text. The owner's colors do not change.
- Keep the landing's approved content unchanged: the rainbow headline "Welcome to your Auntie's Tykes portal.", its paragraph, the "Parent login" and "Get in touch" buttons, `/hero-rainbow-wall.jpg` with its alt text, and the Caveat note signed "— AUNTIE".
- Aunties Tykes is NOT a licensed facility; no copy says otherwise. No prices anywhere in the world.
- No `@ts-ignore`, `as any`, `eslint-disable`, `ignoreBuildErrors`, no mock or placeholder data in shipped code. `npm run lint`, `npm run typecheck`, `npm test` exit 0 with zero warnings; `npm run build` adds no new warning.
- Ro's voice is LOCKED: do not touch `src/lib/roPlayback.ts`, `src/lib/speechParts.ts`, the TTS model or voice, or the `api/` Ro functions. The world may only read `useRoPlayback` and `useRoSession` state.
- The security boundary stands: parent-side world data comes only from `useFamilyScope` (RLS mirror); no parent world code reads another family's rows. No new tables, columns or RLS in the world itself.
- i18n: every new visible string exists in en, es and vi at exact key parity.
- Owner product rules: anything new gets a way to be noticed (see decision D6); reports and Ro rules are unaffected because the world adds no content or tool.
- Chris makes every commit. Never create a branch. Work in named phases with a stop after each; "Stop" steps replace commit steps. Chris runs `npm install` himself after any dependency change.
- Built on the side: the world is lazy-loaded, off by default until the owner approves each side, and removable. The live app is unchanged until a side's default is flipped.
- Everything borrowed from Allen Code Co or any other source is recorded in `src/world/PROVENANCE.md` (what, from where, license/ownership, what changed).

## 3. The world

One place, three doors. The same scene description, the same clock and season engine, three stations.

| Side | Station | What it is | How big |
|---|---|---|---|
| Landing | The Yard (outside) | Her house, porch, path, fence, mailbox, swing and one big tree, under the real sky. The rainbow-wall photo hangs on the porch wall. The front door is the Parent login. | Variant A: replaces only the hero's photo card (the headline, paragraph, buttons and note stay as they are). Variant B: full-bleed hero behind the text with a short 1.5-screen dolly from the yard to the front door. The owner picks on her phone. |
| Admin | The Office (inside) | A cutaway of the room where she works. Ro at her desk with a lamp. A window onto the same yard, sky and season. Wall calendar, filing cabinet, inbox tray, clipboard, cubby shelf: each a real button that opens the real page, with unread badges as physical cues (flag up on the mailbox, papers in the tray). Ro's pending approvals appear as a note on the desk she taps. | A window panel at the top of the dashboard (collapsible), and a slim strip on every other admin page. The normal sidebar stays as is. |
| Families | The Cubby (their corner) | Their own cubby with a hook per child (a backpack on it when that child is checked in today), a mailbox for messages, a shelf for documents and an invoice tray when one is open, and the same window onto the yard. | A window panel on the parent dashboard, and a strip elsewhere. No Ro. |

Time: lighting follows the Eastern clock (`DAYCARE_TIME_ZONE`), never the visitor's device clock (families live in many countries). Sun and sky follow real sunrise and sunset for Camp Hill, PA by date; dawn glow before sunrise. The windows glow and the "Open" sign goes on during hours of care and the sign reads "Closed" on a calendar closure (the same closure the schedule resolver honors).

Season: one pure engine maps the Eastern date to four seasons with smooth transitions, in her palette: autumn turns the canopy gold, orange and rose and lets leaves drift; the tree thins and goes bare; snow settles on branches, roof and ground; spring blossoms in her rose; summer is her teal-green. No holidays in any of it.

Ro: a resident, not a widget. Idle at her desk, listening while the owner speaks, thinking while a reply is on its way, speaking while her voice plays (driven by `useRoPlayback`, read-only). The realistic 3D face ("Roxie") is its own gated phase (T8) because it needs an asset and an iOS proof.

Assistants: the scene config has an `assistants` list (room, anchor) so a second assistant can be added later. Only Ro is built now.

## 4. Architecture

- Engine: hand-written WebGL2 in TypeScript strict under `src/world/`, in the same family as the Allen Code Co world (shared ancestors: `matrix`, `frameMeter`, `governor`, `capabilities`, `environment`, `contextRecovery`, the budget checker and the `?world=` switch), but a different renderer: flat-shaded lit low-poly meshes (hemisphere plus sun light, fog, soft blob shadows, emissive windows, tree sway in the vertex shader) and a GPU-driven particle pass (leaves, petals, snow, dust motes, fireflies at dusk). No new runtime dependency.
- One WebGL context for the whole session, in module scope (like `roPlayback.ts`), because `App.tsx` remounts a layout's whole subtree on every navigation. A `<WorldWindow scene layout state />` placeholder adopts the single canvas on mount and releases it on unmount; a navigation moves the canvas, it never recreates the context.
- The scene is data: pure builders produce a `SceneSpec` (merged geometry with per-vertex tags: canopy, snow cap, window, sign, shadow; anchors; hotspots; rest camera). State (season, sky, open sign, unread flags, Ro presence) reaches the GPU as uniforms, so the clock and the data change the picture without rebuilding it.
- Hotspots and labels are real DOM buttons positioned from projected anchors, so keyboard, screen reader, translation and the existing routes all work. The world never replaces a link.
- State adapters: `useAdminWorldState` (unread counts, today's roster counts from `buildDayRoster`, calendar closures, Ro's pending approvals) and `useParentWorldState` (only `useFamilyScope`). Pure mappers are unit-tested; the hooks are thin.
- Switch (ported from Allen Code Co): `?world=0|1`, remembered for the visit (`sessionStorage`, key `tykes:world`), "Plain view" toggle in the footer and menus, and `WORLD_DEFAULTS` per side in `src/world/config.ts`, all `false` until the owner approves that side. Reduced motion, no WebGL2 or a lost context that cannot recover all mean the plain site exactly as today, no empty box.
- Dev-only lab route `/__world-lab` (guarded by `import.meta.env.DEV`, absent from `dist`) renders any scene with fixed fixtures so browser tests need no Supabase login. Lab fixtures are test fixtures, never shipped.

## 5. Approaches considered

1. Hand-written WebGL2, lit low-poly plus particles (chosen). Smallest bundle (target about 30 kB gzip for the world chunk, loaded only when the world is on), same engineering family as the proven Allen Code Co world, full control of the look and of iOS behavior. Cost: more of our own code (lighting, geometry builders).
2. three.js. Faster to get meshes and later the avatar, but roughly 150 kB gzip or more on every world visit for features a rectilinear low-poly house does not need, and it breaks the "no new dependency" habit. Revisit only if approach 1 cannot hold the frame budget (gate in T2) or, scoped to Ro's face alone, if the avatar spike needs it (T8).
3. Pre-rendered video or layered 2.5D parallax illustration. Cheapest on the GPU and safe, but it cannot follow the real clock and season continuously or react to live state, so it is not the world Chris asked for. Kept only as the idea behind the plain-view fallback poster if ever needed.

## 6. Craft (the bar: at least allencodeco.com)

Every frame on time at every station; no loader and no layout shift; real depth (fog, parallax from pointer, light that changes as you watch); motion that means something (leaves only when the tree has them, the mailbox flag rises because there is unread mail, windows glow because it is open, light shafts through the office window, Ro's lamp answers when she speaks); hover, focus and touch states on every hotspot; type at the app's own sizes; soft, warm, hand-made in feel (rounded geometry, gentle palette, no sharp tech aesthetic). Chris reviews screenshots at each stop and the owner sees only her own iPhone.

## 7. Performance and verification

- Row zero before any code, then a row per phase in `docs/WORLD-NUMBERS.md`: gzip size of the entry script, entry CSS and each chunk; frame time median and p95 on Chris's iPhone (Safari) and desktop with `?meter=1`; Lighthouse (mobile and desktop) LCP, CLS and TBT with the world off and on for the landing; idle cost on the admin dashboard.
- Targets: iPhone median at the display's refresh (60 Hz: 16.7 ms), p95 at most 25 ms; desktop median at most 8 ms; entry script growth at most 1.5 kB gzip over row zero; world chunk limit set from the T2 measurement plus 5 percent; CLS under 0.1 with the world on or off.
- Unit tests (Node's built-in runner) for every pure module; Playwright e2e for rendering, pixel probes, hero preservation and plain-view; `npm run budget` in CI of record.
- Lighthouse on this machine cannot measure phone GPU work (same finding as Allen Code Co W6); the iPhone `?meter=1` reading is Chris's, and phases 'stop' on it.

## 8. Phases (a stop after each)

- T0: Provenance, numbers ledger, row zero, budget checker, Playwright.
- T1: The pure core: clock, season, sky, hours, palette, switch, state mappers, i18n.
- T2: The engine: geometry, shaders, renderer, particles, host, WorldWindow, lab.
- T3: The Yard and the landing (owner gate L).
- T4: The Office and the admin side (owner gate A).
- T5: The Cubby and the families' side (owner gate F).
- T6: Ro's presence (states, lamp, the approval note).
- T7: Gates: reduced motion, keyboard, screen reader, low power, ledger, per-side default flips.
- T8: Roxie's realistic face: spike, decision, build (separate approval).
- T9: Docs and handoff.

## 9. Decisions

Decided (Chris, 2026-11-21): the plan is written by Claude and built by Opus; mixing and matching Chris's own work is fine if documented; built on the side like Allen Code Co; small home-daycare scale, not a long road; Ro is included; the owner (not Chris) approves each side.

Open, for Chris (defaults are Claude's calls, recorded here):
- D1. Gift or priced add-on to the owner. Default: decide before the first preview. Affects only the email, not the build.
- D2. Who makes Roxie's final 3D face. Default: T8 spike uses a clearly labeled throwaway stand-in; the final asset is owned by Chris with a recorded source and license.
- D3. Hours of care for the glowing windows and the Open sign. Default: constants 08:00 to 17:30 (Chris's earlier numbers) in `src/world/hours.ts`, to be confirmed with the owner; Settings hours are still `TBD — add before launch` and are free text, so they cannot drive it yet.
- D4. Landing: variant A (window), variant B (full yard), or let the owner choose on her phone. Default: build both mounts, owner chooses.
- D5. Whether Ro's persona prompt answers to "Roxie". Not checked yet; read `api/_lib/ai/prompt.ts` before T6. A prompt change is a Ro change and needs Chris's yes.
- D6. The owner's "anything new gets a notification" rule: default is a one-time "New" pill on the Plain view toggle and a dashboard note, stored per account in `section_views` (check whether `SectionName` is constrained in migration 0008; if it needs a migration it takes the next free number, not 0027, which the Documents-by-family work expects).
- D8. Only if the Roxie spike (T8) shows that timing the mouth from the text is not good enough: one additive, read-only export from `src/lib/roPlayback.ts` exposing the shared audio element's current time. Default: not requested; the locked voice file stays untouched unless Chris says yes after seeing the exact diff.
- D7. `CLAUDE.md` lists the brand as primary `#4F77D9`, Sage `#5DC4A6`, Canvas `#FBFAF7`, but `src/lib/tokens.ts` (the file that says it is the single source of truth) has brand teal `#3F8570`, rose `#D98B9B` and canvas `#D6EFFC`. Default: tokens.ts wins for the world; Chris to confirm and to decide whether to correct `CLAUDE.md` in T9.

## 10. Non-goals and anti-goals

Non-goals: a second assistant, walking around the house, audio or music, new data or tables, changes to Ro's tools or voice, anything on pricing or enrollment flow, the Documents-by-family feature (separate work).

Anti-goals: a world that is slower to do a daily chore than the menu; anything that makes the owner's phone hot or the app jump on load; a scene that reads as a generic template or as the dark Allen Code Co look; showing one family's data to another; any holiday or religious cue; an asset whose source or license cannot be shown.
