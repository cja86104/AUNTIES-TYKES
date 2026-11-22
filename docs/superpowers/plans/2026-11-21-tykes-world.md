# Tykes World Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Chris makes every commit: "Stop" steps replace commit steps, and you never create a branch.

**Goal:** Turn Aunties Tykes' three sides (landing, admin, about ten families) into one small living 3D place (house, yard, one big tree) that follows the real Eastern clock and season, with Ro living in it, built on the side, off until the owner approves each side, with the plain site always one switch away.

**Architecture:** Hand-written WebGL2 in strict TypeScript under `src/world/` (same engineering family as the Allen Code Co world, a different renderer: flat-shaded lit low-poly meshes plus a GPU particle pass). One WebGL context for the session lives in module scope and its canvas is adopted by whichever `<WorldWindow>` is mounted. Scenes are pure data; clock, season, unread flags and Ro's presence reach the GPU as uniforms; hotspots are real DOM links over projected anchors. No new runtime dependency.

**Tech Stack:** Vite 5, React 18, TypeScript strict, zustand (read-only), Tailwind 3.4, framer-motion (existing), Node's built-in test runner for pure modules, Playwright plus `@axe-core/playwright` (new dev dependencies) for browser tests.

**Spec:** `docs/superpowers/specs/2026-11-21-tykes-world-design.md` (read it first; decisions D1 to D8 live there).

## Skills and tools to use while building

- `superpowers:test-driven-development` for every pure module (tests first, watch them fail).
- `superpowers:systematic-debugging` for any failing test or GL error; `superpowers:verification-before-completion` before saying any task is done.
- `agent-protocols:performance-engineer` at the T2 and T7 stops (frame time, idle cost); `agent-protocols:accessibility-specialist` at T7; `agent-protocols:security-auditor` at T5 (family isolation); `agent-protocols:code-reviewer` at every stop.
- `agent-protocols:source-driven-development`: check WebGL2 and Intl behavior against MDN or the Khronos spec rather than memory.
- `anthropic-skills:frontend-design` and `design:design-critique` when reviewing screenshots against the warm, hand-made look.
- Reference code (read, do not edit): `C:\Users\cja86\Desktop\AllenCode\AllenCode` (mounted as `AllenCode/AllenCode`): `src/world/{matrix,camera,frameMeter,worldRenderer,worldShaders,worldSwitch}.js`, `src/field/{governor,capabilities,environment,contextRecovery}.js`, `tools/budget/check.mjs`, `e2e/{world,pixels,worldtoggle}.spec/js`, `tests/{worldCamera,frameMeter,governor,capabilities,contextRecovery}.test.js`, and `docs/superpowers/specs/2026-11-17-code-world-w6-default-design.md` (the switch and the CLS lesson).

## Global Constraints

Every task's requirements include this section.

- Colors only from `src/lib/tokens.ts`, mixes of them, and white; no hex literal in `src/world/**` outside `palette.ts`. DOM text in Nunito (display) and Inter (body) via the app's existing classes.
- The landing's approved content never changes: the rainbow headline "Welcome to your Auntie's Tykes portal.", its paragraph, the "Parent login" and "Get in touch" buttons, `/hero-rainbow-wall.jpg` and its alt text, the Caveat note signed "— AUNTIE". With the world off, the landing's `main` markup is byte-identical to row zero.
- Not a licensed facility; no prices; no holiday, religious or national imagery or words (a banned-word test enforces it).
- `npm run lint`, `npm run typecheck` and `npm test` exit 0 with zero warnings; `npm run build` shows no warning beyond the two known zod Rollup annotations. No `@ts-ignore`, `as any`, `eslint-disable`, `ignoreBuildErrors`; no mock or placeholder data in shipped code (lab fixtures live under `src/world/lab/` and `e2e/` and are absent from `dist`).
- Do not edit `src/lib/roPlayback.ts`, `src/lib/speechParts.ts`, anything under `api/`, the TTS model or voice. The world only reads `useRoPlayback` and `useRoSession`. (Exception requiring Chris's explicit yes: T4.3's one-field panel-open state, and decision D8 in T8.)
- Parent-side world code reads data only through `useFamilyScope`; no new tables, columns or RLS in the world.
- Pure world modules (everything not `.tsx`, not touching `window`, `document` or GL) import only other pure modules and use the same import-specifier style as `src/lib/schedule.ts` and `tests/schedule.test.ts`, so `node --test` can load them.
- Every new visible string exists in en, es and vi at exact key parity, under the `world` key.
- Times are Eastern (`DAYCARE_TIME_ZONE` in `src/lib/helpers.ts`), never the device clock.
- Budgets (set and recorded in T0 and T2): entry script growth at most 1.5 kB gzip over row zero; world chunk limit = T2 measurement plus 5 percent (provisional 30 kB); CLS under 0.1 world on or off; iPhone median 16.7 ms, p95 at most 25 ms; desktop median at most 8 ms.
- Chris runs `npm install` himself. Edit files with the Edit tool; give complete files when asked for a file; read every changed file back; run the validation commands before claiming a task done.

## Review Focus

Failure modes the spec implies that no feature task exercises on its own; each is pinned by a named test in the owning task.

1. WebGL2 missing, reduced motion, or a lost context that will not restore: the plain site shows, exactly as today, with no empty box and no console error (T2.4, T3.4, T7.1).
2. A navigation inside admin or parent remounts the layout subtree: the one GL context survives, the canvas is re-adopted without a flash, and nothing leaks after leaving (T2.4).
3. A parent seeing another family's data, or a stale family after sign-out: the parent world reads only `useFamilyScope`, and sign-out clears the scene state (T5.2).
4. A visitor, parent or owner whose device clock or time zone is not Eastern (families live in many countries; DST changes in March and November): the sky, windows and Open sign follow Eastern (T1.1, T1.3).
5. All-day admin use on a laptop and a hot iPhone: the world pauses when offscreen or hidden, caps at 30 fps in window and strip layouts, and caps device pixel ratio (T2.4, T7.2).

## File Structure

Create (all under `src/world/` unless noted): `PROVENANCE.md`; pure core `types.ts`, `clock.ts`, `season.ts`, `sky.ts`, `hours.ts`, `palette.ts`, `config.ts`, `worldMode.ts`, `worldState.ts`, `hotspots.ts`, `matrix.ts`, `geometry.ts`, `camera.ts`, `particles.ts`, `governor.ts`, `frameMeter.ts`, `capabilities.ts`, `hostLifecycle.ts`, `scenes/{yard,office,cubby}.ts`; browser-only `shaders.ts`, `renderer.ts`, `contextRecovery.ts`, `worldHost.ts`, `texture.ts`, `WorldWindow.tsx`, `Hotspots.tsx`, `PlainViewToggle.tsx`, `useWorldState.ts`, `lab/WorldLab.tsx`. Elsewhere: `scripts/budget.ts`, `scripts/budgetCheck.ts`, `playwright.config.ts`, `tsconfig.e2e.json`, `e2e/*.spec.ts`, `docs/WORLD-NUMBERS.md`, `docs/WORLD-ASSETS.md`, tests `tests/world*.test.ts` and `tests/budget.test.ts`.
Modify (minimal, listed per task): `package.json`, `eslint.config.js`, `src/App.tsx` (lab route), `src/pages/public/Home.tsx`, `src/components/PublicFooter.tsx`, `src/layouts/{Public,Admin,Parent}Layout.tsx`, the two dashboards, `src/i18n/locales/*`, `.claude/ARCHITECTURE.md`, `.claude/LAUNCH-CHECKLIST.md`, `CLAUDE.md`.

---

## Phase T0: Provenance, numbers and tooling

### Task T0.1: Budget checker

**Files:**
- Create: `scripts/budgetCheck.ts`, `scripts/budget.ts`, `tests/budget.test.ts`
- Modify: `package.json` (script `"budget": "node --experimental-strip-types scripts/budget.ts"`), `tsconfig.scripts.json` only if it does not already include `scripts`

**Interfaces:**
- Produces `interface EntryFiles { script: string; style: string }`, `interface Budget { name: string; limitKb: number; match: (file: string, entry: EntryFiles) => boolean }`, `interface SizeRow { name: string; file: string; kb: number; limitKb: number; ok: boolean }`, `evaluateBudgets(budgets: readonly Budget[], sizes: ReadonlyMap<string, number>, entry: EntryFiles): SizeRow[]` (pure), `FORBIDDEN_IN_DIST: readonly string[]` (`'__world-lab'`, `'WORLD_LAB_HOOK'`), `findForbidden(files: ReadonlyMap<string, string>, needles: readonly string[]): string[]` (pure).
- `budget.ts` reads `dist/index.html` for the entry script and style, gzips each `dist/assets/*.{js,css}` (kilobytes of 1000 bytes, as Vite reports), prints one `ok` or `OVER` line per row, exits 1 on any OVER or forbidden string.

- [ ] **Step 1: Write the failing tests** in `tests/budget.test.ts`: `evaluateBudgets` marks a 9.9 kB file ok and a 10.1 kB file not ok against a 10 kB limit; a file matched by no budget produces no row; the first matching budget wins; `findForbidden` returns the file names whose text contains `__world-lab`, and `[]` for clean text.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/budget.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** both modules as specified. The initial `Budget` list (in `budget.ts`): entry script, entry CSS, and one catch-all "any other script chunk" with limits left at `Infinity` until Step 5.
- [ ] **Step 4: Run** the test again. Expected: PASS. Then `npm run lint && npm run typecheck`.
- [ ] **Step 5: Measure row zero** with `npm run build && npm run budget`; record the entry script, entry CSS and every chunk in `docs/WORLD-NUMBERS.md` (T0.3), then set the limits to measured plus 5 percent rounded up to 0.1 kB, and the entry script limit to measured plus 1.5 kB.

### Task T0.2: Playwright and a11y tooling

**Files:**
- Create: `playwright.config.ts`, `tsconfig.e2e.json`, `e2e/plain.spec.ts`
- Modify: `package.json` (devDependencies `@playwright/test`, `@axe-core/playwright`; scripts `"test:e2e": "playwright test"`; extend `typecheck` with `&& tsc --noEmit -p tsconfig.e2e.json`), `eslint.config.js` (an `e2e/**/*.ts` block like the `tests/**` one, pointing at `tsconfig.e2e.json`)

**Interfaces:**
- `playwright.config.ts`: `webServer` runs `npm run dev -- --port 5199 --strictPort`, `baseURL` `http://localhost:5199`, one project per viewport: `desktop` 1440x900 and `phone` 390x844 with a touch user agent.
- Produces `e2e/plain.spec.ts` (test names): `landing, world off: headline, paragraph, buttons and note are present`; `landing, world off: no canvas and no WorldHost chunk requested`.

- [ ] **Step 1: Write `e2e/plain.spec.ts`** asserting on `/` with no flag: the h1 text is "Welcome to your Auntie's Tykes portal." (as rendered with its spans), the link "Parent login" goes to `/login`, "Get in touch" to `/contact`, the quote text and "— AUNTIE" are visible, `document.querySelectorAll('canvas').length === 0`, and no request URL matches `/WorldHost/`.
- [ ] **Step 2: Capture the row-zero snapshot:** save `await page.locator('main').innerHTML()` of `/` to `e2e/snapshots/home-plain.html` (created by the first run with an `UPDATE_SNAPSHOTS=1` environment variable, never silently); later tasks assert byte equality.
- [ ] **Step 3: Stop.** Chris runs `npm install` and `npx playwright install chromium`. Then run `npm run test:e2e -- e2e/plain.spec.ts`. Expected: PASS on both projects. `npm run lint && npm run typecheck && npm test` exit 0.

### Task T0.3: Provenance, ledger and row zero

**Files:**
- Create: `src/world/PROVENANCE.md`, `docs/WORLD-NUMBERS.md`, `docs/WORLD-ASSETS.md`

- [ ] **Step 1: `PROVENANCE.md`:** a table with columns file here, source (absolute path in the AllenCode repo or "new"), ownership (Chris's own work, or an external source with its license), what changed. Pre-fill the planned ports: `matrix.ts`, `frameMeter.ts`, `governor.ts`, `capabilities.ts`, `contextRecovery.ts`, `worldMode.ts`, `scripts/budgetCheck.ts`, and the e2e helpers, each marked "ported from Allen Code Co (Chris's own work), JS to strict TS". Every later task appends rows as it creates files.
- [ ] **Step 2: `WORLD-NUMBERS.md`:** header and a table per phase with the columns of the spec's section 7 (gzip sizes; iPhone and desktop median and p95; Lighthouse LCP, CLS, TBT for `/` mobile and desktop; admin idle cost). Fill row zero: the T0.1 sizes, and Chris's Lighthouse on `npm run preview` for `/`, mobile and desktop (Lighthouse's own caveat applies: it cannot judge phone GPU work).
- [ ] **Step 3: `WORLD-ASSETS.md`:** a table of every asset that is not code (the rainbow-wall photo as texture, later Ro's model), with source, license, date, whether any part is AI-generated, and the human contribution. Start with the photo (the owner's own).
- [ ] **Step 4: Stop.** Chris confirms row zero and the provenance table.

---

## Phase T1: The pure core (TDD)

### Task T1.1: Eastern clock

**Files:** Create `src/world/types.ts`, `src/world/clock.ts`, `tests/worldClock.test.ts`.

**Interfaces:**
- `types.ts` produces `Vec3`, `Rgb` (three numbers 0 to 1), `SceneId = 'yard' | 'office' | 'cubby'`, `Layout = 'full' | 'window' | 'strip'`, `Side = 'landing' | 'admin' | 'parent'`, `Tier = 'low' | 'mid' | 'high'`, `SeasonName`, `SeasonState { name; leaf; turn; snow; blossom }` (each 0 to 1), `OpenState = 'open' | 'closed' | 'early_close' | 'before_hours' | 'after_hours'`, `EasternNow { date: string; minutes: number; weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 }`, `SkyState` (see T1.4).
- `clock.ts` produces `easternNow(at: Date): EasternNow` (uses `Intl.DateTimeFormat` with `timeZone: DAYCARE_TIME_ZONE`; `date` is `yyyy-MM-dd`, `minutes` 0 to 1439) and `hhmmToMinutes(hhmm: string): number`.

- [ ] **Step 1: Tests** (names and values): `easternNow(new Date('2026-11-21T23:30:00Z'))` equals `{ date: '2026-11-21', minutes: 1110, weekday: 6 }`; `2026-03-08T06:59:00Z` gives minutes 119 and `2026-03-08T07:00:00Z` gives 180 (spring forward); `2026-11-01T05:59:00Z` gives 119 and `2026-11-01T06:00:00Z` gives 60 (fall back); `2026-12-31T23:59:00Z` rolls `date` to the right Eastern day; `hhmmToMinutes('17:30') === 1050` and throws `RangeError` on `'25:00'` and `'abc'`. Run: FAIL.
- [ ] **Step 2: Implement** both functions. Run: PASS. Also run the file under another zone to prove device independence (PowerShell: `$env:TZ='Asia/Tokyo'; node --experimental-strip-types --test tests/worldClock.test.ts`). Expected: PASS unchanged. `npm run lint && npm run typecheck`.

### Task T1.2: Season engine

**Files:** Create `src/world/season.ts`, `tests/worldSeason.test.ts`.

**Interfaces:** Consumes `SeasonState`, `SeasonName`. Produces `seasonOn(date: string): SeasonState` (`yyyy-MM-dd`, Northern hemisphere, throws `RangeError` on an invalid date).

Rules (days counted with UTC date arithmetic so leap years are right; ramps are linear; `name` by inclusive start dates: spring 03-20, summer 06-21, autumn 09-22, winter 12-21):
- `turn` (green to turned): 0 until 09-22, linear to 1 at 10-15, stays 1 through autumn and winter, back to 0 at 03-20.
- `leaf` (how much canopy remains): 1 through 10-25, linear to 0 at 12-01; 0 through winter and until 04-10; linear to 1 at 05-10; 1 through summer and early autumn.
- `snow`: 0 until 12-01, linear to 1 at 12-21, 1 through 02-15, linear to 0 at 03-15.
- `blossom`: triangle 0 at 04-10, 1 at 04-25, 0 at 05-10; else 0.

- [ ] **Step 1: Tests:** `2026-11-21` gives name `autumn`, turn 1, leaf 0.2703 (tolerance 0.001), snow 0, blossom 0; `2026-10-20` leaf 1 turn 1; `2026-09-22` turn 0; `2026-10-03` turn 0.478 (11 of 23 days, tolerance 0.001); `2026-12-11` snow 0.5; `2026-12-21` name `winter` snow 1; `2027-02-15` snow 1; `2027-03-01` snow 0.5; `2027-03-15` snow 0; `2027-04-25` leaf 0.5 and blossom 1; `2027-04-17` blossom 0.467; name boundaries: `03-19` winter, `03-20` spring, `06-21` summer, `09-22` autumn, `12-21` winter; `2028-02-29` does not throw; `'2026-13-40'` throws `RangeError`; for every day across 2026 to 2029 every parameter is within 0 to 1 and no parameter moves more than 0.1 from one day to the next. Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. `npm run lint && npm run typecheck`.

### Task T1.3: Hours and the open sign

**Files:** Create `src/world/hours.ts`, `tests/worldHours.test.ts`.

**Interfaces:** Consumes `EasternNow`, `OpenState`, and `CalendarEvent` from `src/types.ts` (read it: kinds include `closure` and `early_close`; `closesAt` is `HH:mm` on early close; `endsOn` optional). Produces `OPEN_FROM = '08:00'`, `OPEN_TO = '17:30'` (decision D3), `type HoursEvent = Pick<CalendarEvent, 'kind' | 'startsOn' | 'endsOn' | 'closesAt'>`, `openStateAt(now: EasternNow, events: readonly HoursEvent[]): OpenState`.

- [ ] **Step 1: Tests:** Tuesday 10:00 with no events is `open`; 07:59 is `before_hours`; 17:30 is `after_hours` and 17:29 is `open`; a `closure` event covering the date (single day and a multi-day range, inclusive of `endsOn`) gives `closed` at 10:00; an `early_close` with `closesAt: '12:00'` gives `open` at 11:59 and `early_close` at 12:00; a `closure` on another date has no effect; weekends are not special-cased (Saturday 10:00 is `open`, per the repo rule that weekends are ordinary days); an event of any other kind is ignored. Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. Verify the closure semantics against how `resolveChildDay` in `src/lib/schedule.ts` treats `closure` and `early_close` (same inclusive range rule) and note any difference in the task report. `npm run lint && npm run typecheck`.

### Task T1.4: Sky and light

**Files:** Create `src/world/sky.ts`, `tests/worldSky.test.ts`.

**Interfaces:** Consumes `EasternNow`, `SeasonState`, `OpenState`, `Rgb`, `Vec3`, and palette colors from `palette.ts` (Task T1.5: do T1.5 before this task). Produces `CAMP_HILL = { lat: number; lon: number }` (verify the coordinates against a map source), `solarTimes(date: string): { sunrise: number; solarNoon: number; sunset: number }` (Eastern minutes, NOAA algorithm), `interface SkyState { top: Rgb; horizon: Rgb; fog: Rgb; sunDir: Vec3; sunColor: Rgb; sunIntensity: number; ambient: Rgb; ambientIntensity: number; stars: number; windowGlow: number }`, `skyAt(now: EasternNow, season: SeasonState, open: OpenState): SkyState` (pure and continuous in `now.minutes`).

- [ ] **Step 1: Capture reference values** from the NOAA solar calculator (https://gml.noaa.gov/grad/solcalc/) for Camp Hill, PA for 2026-03-20, 2026-06-21 and 2026-12-21; paste sunrise, sunset and the capture date into the test file as comments. Do not use remembered values.
- [ ] **Step 2: Tests:** `solarTimes` matches the captured sunrise and sunset within 6 minutes on all three dates; `skyAt` at solar noon has `sunIntensity` at its day maximum and `sunDir[1]` above 0.3; at 03:00 `stars` is 1, `sunIntensity` is 0 and `ambientIntensity` is at least 0.2 (never black); `windowGlow` is at least 0.9 at 10:00 when `open`, at most 0.2 at 10:00 when `closed`, and ramps over 20 minutes around opening and closing; continuity: across every minute of 2026-06-21, 2026-11-21 and 2026-12-21 no numeric component of `SkyState` changes by more than 0.02 per minute; at 06:30 on a date whose sunrise is after 07:00 the horizon color is warmer (higher red than blue) than at noon (dawn glow); deterministic (same input, same output). Run: FAIL.
- [ ] **Step 3: Implement** with colors drawn from `palette.ts` (day sky from the canvas tokens, dusk mixing rose and sunny, night mixing console and ink). Run: PASS. `npm run lint && npm run typecheck`.

### Task T1.5: Palette

**Files:** Create `src/world/palette.ts`, `tests/worldPalette.test.ts`.

**Interfaces:** Consumes `colors` from `src/lib/tokens.ts`. Produces `hexToRgb(hex: string): Rgb`, `mix(a: Rgb, b: Rgb, t: number): Rgb`, `BASES` (a frozen record of the allowed base colors: the token hex values used, plus `white`), `PALETTE` (a frozen record of every named world color: `grass`, `path`, `wall`, `roof`, `trunk` (from `sunny.ink`), `canopyGreen`, `canopyGold`, `canopyOrange`, `canopyRose`, `snow`, `window`, `door`, `sign`, and so on, each a `mix` of bases), and `PALETTE_VALUES: readonly Rgb[]`.

- [ ] **Step 1: Tests:** every `BASES` value is a token hex from `tokens.ts` or white; `mix(a, b, 0)` equals `a` and `mix(a, b, 1)` equals `b`; `hexToRgb('#3F8570')` is `[63/255, 133/255, 112/255]`; no file under `src/world/` other than `palette.ts` contains a `#rrggbb` literal (read the files with `node:fs` and a regex), and none contains a banned word from the list `christmas, xmas, santa, thanksgiving, halloween, easter, hanukkah, diwali, pumpkin, turkey, ramadan, kwanzaa` (case-insensitive). Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. `npm run lint && npm run typecheck`.

### Task T1.6: The switch

**Files:** Create `src/world/config.ts`, `src/world/worldMode.ts`, `tests/worldMode.test.ts`.

**Interfaces:** Produces `WORLD_STORAGE_KEY = 'tykes:world'`, `WORLD_DEFAULTS: Readonly<Record<Side, boolean>>` (all `false`), `worldModeFrom(input: { hydrated: boolean; flag: string | null; stored: string | null; side: Side; canRun: boolean }): boolean` where `canRun` means WebGL2 present and reduced motion off (pure; the hooks compute it).

- [ ] **Step 1: Tests:** not hydrated is false; `canRun` false is false even with flag `'1'` or stored `'1'` (capability beats flag); flag `'0'` is false; flag `'1'` is true; no flag and stored `'0'` is false; stored `'1'` is true; no flag and no stored value gives `WORLD_DEFAULTS[side]`; `WORLD_DEFAULTS` has exactly the keys `landing`, `admin`, `parent`. Run: FAIL.
- [ ] **Step 2: Implement** (port the logic of `AllenCode/src/world/worldSwitch.js`, `worldModeFrom`). The React hooks come later in `PlainViewToggle.tsx` and `WorldWindow.tsx`. Run: PASS. Append PROVENANCE rows. `npm run lint && npm run typecheck`.

### Task T1.7: State mappers

**Files:** Create `src/world/worldState.ts`, `tests/worldState.test.ts`.

**Interfaces:** Consumes `UnreadCounts` from `src/lib/unread.ts`, the roster shape from `src/lib/schedule.ts` (`DayRoster`, `RosterPhase`), `FamilyScope` from `src/lib/useFamilyScope.ts`. Produces `type RoPresence = 'idle' | 'listening' | 'thinking' | 'speaking'`, `AdminWorldState { messages: number; documents: number; inquiries: number; enrollmentsWaiting: number; roGuideNew: boolean; hereNow: number; dueNow: number; proposalsPending: number; ro: RoPresence }`, `ParentWorldState { messages: number; documents: number; dailyReports: number; calendar: number; invoiceOpen: boolean; overdue: boolean; kids: ReadonlyArray<{ id: string; name: string; here: boolean }> }`, `adminWorldStateFrom(input: { unread: UnreadCounts; hereNow: number; dueNow: number; proposalsPending: number; ro: RoPresence }): AdminWorldState`, `parentWorldStateFrom(input: { unread: UnreadCounts; scope: Pick<FamilyScope, 'activeKids' | 'outstanding' | 'overdueCount'>; hereIds: ReadonlySet<string> }): ParentWorldState`.

- [ ] **Step 1: Tests (inline fixtures):** zero unread gives all flags false and counts 0; each unread count maps to its field; `roGuideNew` is `unread.roGuide > 0`; `parentWorldStateFrom` returns exactly the ids of `scope.activeKids` (never more), `here` true only for ids in `hereIds`, `invoiceOpen` is `outstanding > 0`, `overdue` is `overdueCount > 0`; a family with 0 kids and one with 7 kids both map without error. Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. `npm run lint && npm run typecheck`.

### Task T1.8: Strings

**Files:** Modify `src/i18n/locales/*` (read the structure first), create `tests/worldI18n.test.ts`.

- [ ] **Step 1: Test:** the set of key paths under `world` is identical in en, es and vi; no value is empty; no value contains a banned word (list in T1.5); the language files' own existing parity mechanism, if any, still passes.
- [ ] **Step 2: Add keys** (grouped; en text is the source, es and vi translated): `world.plainView`, `world.plainViewHint`, `world.sceneLabel.{yard,office,cubby}`, `world.sign.{open,closed,earlyClose}`, `world.summary.{yard,office,cubby}` (one visually-hidden sentence each, with interpolation for counts), `world.new`, and hotspot labels added by T4.1 and T5.1.
- [ ] **Step 3: Run** the tests, `npm run lint && npm run typecheck && npm test`. Expected: all exit 0.
- [ ] **Step 4: Stop.** Chris reads the es and vi strings.

---

## Phase T2: The engine

### Task T2.1: Matrices and geometry

**Files:** Create `src/world/matrix.ts`, `src/world/geometry.ts`, `src/world/camera.ts` (types and `withParallax` only here), `tests/worldMatrix.test.ts`, `tests/worldGeometry.test.ts`.

**Interfaces:**
- `matrix.ts` (port of `AllenCode/src/world/matrix.js`): `perspective(fovDeg: number, aspect: number, near: number, far: number): Float32Array`, `lookAt(eye: Vec3, target: Vec3): Float32Array`, `multiply(a, b)`, `transformPoint(m, p)`, `viewProjectionFor(camera: Camera, aspect: number): Float32Array`; `interface Camera { eye: Vec3; target: Vec3; fov: number }`.
- `geometry.ts`: `interface MeshPart { positions: Float32Array; normals: Float32Array; indices: Uint16Array }`; `box(size: Vec3, center: Vec3): MeshPart`; `gableRoof(width: number, depth: number, rise: number, overhang: number, center: Vec3): MeshPart`; `cylinder(radius: number, height: number, segments: number, center: Vec3): MeshPart`; `blob(radius: number, detail: number, seed: number, squash: number, center: Vec3): MeshPart` (a low-poly rounded lump, deterministic per seed); `ellipseShadow(rx: number, rz: number, y: number, center: Vec3): MeshPart`; `const TAG = { solid: 0, canopy: 1, snowCap: 2, window: 3, sign: 4, shadow: 5, backpack: 6, papers: 7, flag: 8, lamp: 9 } as const`; `interface SceneBuffer { vertices: Float32Array /* stride 11: position 3, normal 3, color 3, tag 1, variation 1 */; indices: Uint16Array; vertexCount: number }`; `merge(parts: ReadonlyArray<{ part: MeshPart; color: Rgb; tag: number; seed: number }>): SceneBuffer`; `STRIDE = 11`.

- [ ] **Step 1: Tests:** `perspective` maps a point on the near plane to clip z of -1 and a point on the far plane to +1; `lookAt(eye, target)` sends the eye to the origin; port the cases from `AllenCode/tests/worldCamera.test.js` that apply. `box` has 24 vertices and 36 indices and every normal points away from the center (dot of normal and vertex offset above 0); `gableRoof` apex is the highest vertex; `blob` with the same seed gives identical arrays and every vertex lies within `radius * 1.15` of the center; `merge` indices are all below `vertexCount`, the vertex array length is `vertexCount * STRIDE`, and the result is identical for identical input (deterministic); `variation` is in 0 to 1. Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. Append PROVENANCE. `npm run lint && npm run typecheck`.

### Task T2.2: Shaders and renderer

**Files:** Create `src/world/shaders.ts`, `src/world/renderer.ts`, `tests/worldRenderState.test.ts`.

**Interfaces:** Consumes `SceneBuffer`, `Camera`, `RenderState`. Produces (and adds to `types.ts`) `RenderState { sky: SkyState; season: SeasonState; open: OpenState; flags: Readonly<Record<string, number>> /* 0..1 per named object flag: mailboxFlag, papers, backpack0..5, lamp */ }`, `packRenderState(state: RenderState): Float32Array` (pure; fixed documented order; tested), `interface WorldRenderer { readonly canvas: HTMLCanvasElement; setScene(scene: SceneBuffer): void; setState(state: RenderState): void; render(camera: Camera, timeMs: number): void; resize(cssWidth: number, cssHeight: number, dpr: number): void; probe(nx: number, ny: number): readonly [number, number, number, number]; destroy(): void }`, `createWorldRenderer(canvas: HTMLCanvasElement, tier: Tier): WorldRenderer`.

Shader behavior (what the shaders must do; Opus writes GLSL ES 3.00): one instanced-free indexed draw of the merged buffer with flat normals; light = hemisphere ambient (`sky.ambient` by `ambientIntensity`) plus Lambert sun (`sunDir`, `sunColor`, `sunIntensity`); fog from `fog` color between near and far; per-tag behavior: `canopy` vertices mix canopy green to gold, orange and rose by `season.turn` and `variation`, are discarded when `variation > season.leaf` (the tree thins), and sway with a vertex-shader wind term; `snowCap` vertices are discarded when `variation > season.snow` and drawn near-white; `window` is emissive scaled by `sky.windowGlow`; `sign` swaps color by `open`; `shadow` is multiplied dark with alpha; `flag`, `papers`, `backpack`, `lamp` read their `flags`; a sky gradient quad (top to horizon) is drawn first. MSAA only on `mid` and `high`.

- [ ] **Step 1: Test** `packRenderState`: fixed length, deterministic, changing only `season.snow` changes only its slot, `flags` outside the known names are ignored. Run: FAIL.
- [ ] **Step 2: Implement** the pack function, the shaders and the renderer (port the structure of `AllenCode/src/world/worldRenderer.js`: compile with a readable error, one VAO, resize with dpr). Run the unit test: PASS. GL behavior is verified in T2.5's e2e.
- [ ] **Step 3:** `npm run lint && npm run typecheck`.

### Task T2.3: Particles, governor, frame meter, capabilities

**Files:** Create `src/world/particles.ts`, `src/world/governor.ts`, `src/world/frameMeter.ts`, `src/world/capabilities.ts`, `tests/worldParticles.test.ts`, `tests/worldGovernor.test.ts`, `tests/worldFrameMeter.test.ts`, `tests/worldCapabilities.test.ts`. Port `governor`, `frameMeter`, `capabilities` and their tests from AllenCode to strict TS, keeping the behavior; add rows to PROVENANCE.

**Interfaces:**
- `particles.ts`: `type ParticleKind = 'leaf' | 'petal' | 'snow' | 'mote' | 'firefly'`, `PARTICLE_BUDGET: Readonly<Record<Tier, number>>` (150, 300, 600 total, provisional), `particleCounts(season: SeasonState, sky: SkyState, tier: Tier): Readonly<Record<ParticleKind, number>>`, `particleLayout(kind: ParticleKind, count: number, seed: number, bounds: { min: Vec3; max: Vec3 }): Float32Array` (per particle: x, y, z, phase, speed, size, colorIndex; positions are advanced on the GPU from phase, speed and time, so no per-frame CPU work).
- `governor.ts`, `frameMeter.ts`, `capabilities.ts`: the interfaces of the AllenCode originals; the governor lowers particle counts, never the scene.

- [ ] **Step 1: Tests:** on 2026-11-21 `particleCounts` has leaves above 0 and petals, snow 0; on 2027-01-15 snow above 0 and leaves 0; on 2027-04-25 petals above 0; fireflies only in summer after sunset; total never exceeds `PARTICLE_BUDGET[tier]`; `particleLayout` is deterministic per seed and every particle is inside `bounds`; ported governor, frame meter and capability tests pass. Run: FAIL, then implement, then PASS.
- [ ] **Step 2:** `npm run lint && npm run typecheck`.

### Task T2.4: Host, WorldWindow and context lifecycle

**Files:** Create `src/world/hostLifecycle.ts`, `src/world/contextRecovery.ts`, `src/world/worldHost.ts`, `src/world/WorldWindow.tsx`, `tests/worldHostLifecycle.test.ts`. Port `contextRecovery` and its test.

**Interfaces:**
- `hostLifecycle.ts` (pure state machine): `type HostAction = 'create' | 'attach' | 'detach' | 'destroy' | 'none'`, `createLifecycle(graceMs: number): { acquire(now: number): HostAction; release(now: number): HostAction; tick(now: number): HostAction; readonly slots: number }`. The first `acquire` returns `create`; a later `acquire` while alive returns `attach`; the last `release` returns `detach` and starts the grace period; `tick` after `graceMs` with no slot returns `destroy`; an `acquire` inside the grace period returns `attach` (a navigation gap never recreates the context).
- `WorldWindow` props: `{ side: Side; scene: SceneId; layout: Layout; progress?: number; children?: ReactNode }`. When the world is off it renders only its `children` (or nothing when there are none: no wrapper, no reserved height). When on, it renders a sized placeholder `div` (the layout fixes the height: `full` fills its container, `window` 360 px on desktop and 260 px on phone, `strip` 96 px), the fallback children inside it (the existing UI, such as the hero photo), and, when `worldModeFrom` is true, lazily imports `worldHost` (chunk named `WorldHost`) and adopts the canvas. It fades the canvas in over the fallback once the first frame is drawn, so the box never changes size (no layout shift).
- `worldHost.ts`: module-scope singleton with `acquire(slot: HTMLElement, options: { side: Side; scene: SceneId; layout: Layout }): () => void`; pauses drawing when the slot is offscreen (`IntersectionObserver`) or the page is hidden; caps at 30 fps for `window` and `strip`; caps device pixel ratio at 2 (1.5 on `low`); on a lost context waits `RESTORE_WAIT_MS`, then restarts on a fresh canvas once, then marks itself failed so every `WorldWindow` shows its fallback.

- [ ] **Step 1: Tests (pure):** the lifecycle sequence above for navigation (release then acquire within the grace period gives `detach` then `attach`, never `destroy`), for leaving (release, then `tick` after the grace gives `destroy`), and for two slots at once. Run: FAIL, implement, PASS.
- [ ] **Step 2: Implement** `contextRecovery.ts`, `worldHost.ts` and `WorldWindow.tsx` as specified (browser-verified in T2.5). `npm run lint && npm run typecheck`.

### Task T2.5: The lab and the engine gate

**Files:** Create `src/world/lab/WorldLab.tsx`, `e2e/engine.spec.ts`. Modify `src/App.tsx` (one dev-only route: `import.meta.env.DEV` guards both the lazy import and the `<Route path="/__world-lab">`, so production tree-shakes it), `scripts/budget.ts` (budget lines for `WorldHost-*.js`; `FORBIDDEN_IN_DIST` check).

**Interfaces:** the lab reads query parameters `scene`, `layout`, `date` (`yyyy-MM-dd`), `minutes` (0 to 1439), `open` (`open|closed|early_close|before_hours|after_hours`), `tier`, `meter=1`, and renders a calibration scene built only from T2.1 primitives (a plain box house with a gable roof, a path, a blob tree, shadows); it exposes `window.__world` (named by the exported constant `WORLD_LAB_HOOK`): `{ ready: boolean; contexts: number; frames: number; probe(nx: number, ny: number): [number, number, number, number]; loseContext(): void; restoreContext(): void; meter(): { frames: number; medianMs: number; p95Ms: number } }`.

- [ ] **Step 1: e2e tests (names):** `engine: one canvas, ready, no console errors, no GL errors`; `engine: noon sky pixel is bright, 03:00 sky pixel is dark` (luma above 0.6 and below 0.2, tolerance for SwiftShader); `engine: canopy region differs between 2026-10-20 and 2026-12-15 (bare)`; `engine: roof near-white on 2027-01-15, not on 2026-10-20`; `engine: navigating between two lab pages keeps contexts at 1`; `engine: lose then restore context keeps drawing`; `engine: two failed restores show the fallback and no console error`; `engine: pausing offscreen stops frames`; `engine: reduced motion and missing WebGL2 show the fallback with no canvas`. Run: FAIL.
- [ ] **Step 2: Implement** the lab and the hook. Run: PASS on both viewport projects.
- [ ] **Step 3: Budget:** `npm run build && npm run budget`; `dist` must contain no forbidden strings; record the `WorldHost` chunk size and set its limit to measured plus 5 percent (provisional 30 kB; if it measures over 30, stop and report before raising it). `npm run lint && npm run typecheck && npm test`.
- [ ] **Step 4: Stop (the engine gate).** Chris runs `npm run dev -- --host` and opens `/__world-lab?scene=yard&layout=window&meter=1` on his iPhone (Safari) and on desktop; records two full interactions. Pass: iPhone median 16.7 ms and p95 at most 25 ms with 600 particles; desktop median at most 8 ms. Record in `docs/WORLD-NUMBERS.md`. If the iPhone fails: lower the `mid` tier first (MSAA off, dpr 1.5, particles halved) and re-measure; only if that fails, report so the three.js decision (spec section 5) is Chris's, not ours.

---

## Phase T3: The Yard and the landing (owner gate L)

### Task T3.1: The Yard scene and camera (pure)

**Files:** Create `src/world/scenes/yard.ts`; modify `src/world/types.ts` (add `SceneSpec`), `src/world/camera.ts`; create `tests/worldYard.test.ts`, `tests/worldCamera.test.ts`.

**Interfaces:**
- `SceneSpec { buffer: SceneBuffer; anchors: Readonly<Record<string, Vec3>>; rest: Camera; assistants: ReadonlyArray<{ id: string; room: string; anchor: string }>; particleBounds: { min: Vec3; max: Vec3 } }`.
- `buildYard(seed: number): SceneSpec` with anchors `door`, `mailbox`, `sign`, `tree`, `porchWall`, `windowLeft`, `windowRight`, `swing`; `assistants` is `[]` for the yard.
- `camera.ts`: `yardCamera(progress: number): Camera` (progress clamped to 0 to 1; keyframes: wide yard at 0, porch at 0.6, front door at 1; smooth through them), `restCamera(scene: SceneId, layout: Layout): Camera`, `withParallax(camera: Camera, px: number, py: number): Camera` (px and py in -1 to 1; moves the eye at most 0.4 units and never changes `target`).

Scene content: a small house with porch, a gable roof with a snow-cap layer, chimney, front door in rose, two windows (tag `window`), a path, a low picket fence, a mailbox (tag `flag` on its flag), a swing, flower beds, a sign plank (tag `sign`), soft clouds, blob shadows (tag `shadow`) under each object, and one big tree with a trunk, branches with snow caps (tag `snowCap`), and at least 12 canopy lumps (tag `canopy`) whose `variation` values are spread evenly so thinning is gradual. All colors come from `PALETTE`.

- [ ] **Step 1: Tests:** `buildYard(1)` has every anchor listed; vertex count at most 40000 (index range stays 16-bit); every vertex color equals a `PALETTE_VALUES` entry; tags `canopy`, `snowCap`, `window`, `sign`, `shadow`, `flag` all occur; the share of canopy vertices with `variation` below 0.5 is between 0.4 and 0.6; same seed gives identical buffers; `yardCamera` is continuous (no eye jump above 0.05 units between progress steps of 0.001), clamps outside 0 to 1, and passes through each keyframe at its stop; `withParallax(c, 1, 1)` moves the eye at most 0.4 and leaves `target` equal; every anchor projects inside the viewport from `restCamera('yard','window')`. Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. Append PROVENANCE rows. `npm run lint && npm run typecheck`.

### Task T3.2: The Yard renders (lab, pixel probes)

**Files:** Modify `src/world/lab/WorldLab.tsx` (use `buildYard` for `scene=yard`, keep the calibration scene for the engine tests); create `e2e/yard.spec.ts`.

- [ ] **Step 1: e2e (names):** `yard: autumn canopy is gold or orange at the tree anchor on 2026-10-20 at 12:00`; `yard: canopy coverage falls from 2026-10-20 to 2026-11-21 to 2026-12-15` (count canopy-hue pixels in a box around the `tree` anchor; strictly decreasing, and under 5 percent on 2026-12-15); `yard: roof pixel near-white on 2027-01-15, not on 2026-10-20`; `yard: window pixel warm at 10:00 open, dim at 21:00 closed`; `yard: sign pixel color differs between open and closed`; `yard: sky dark at 03:00, bright at 12:00, warm at the horizon at dawn`; `yard: mailbox flag pixel differs when the flag flag is 1 versus 0`; `yard: no console errors, no GL errors, ready within 3 s`. Probes use anchors projected with the same camera (expose `window.__world.anchorPixel(name)` in the lab hook); tolerate SwiftShader differences (plus or minus 12 per channel). Run: FAIL.
- [ ] **Step 2:** Implement what the tests need (tuning shaders and the scene). Run: PASS on desktop and phone viewports. Save screenshots at 8 states (autumn, late autumn, snow, spring; day and dusk; desktop and phone) to `e2e/screenshots/` for Chris's review (not asserted).
- [ ] **Step 3:** `npm run lint && npm run typecheck && npm test`.

### Task T3.3: Landing mounts, variants A and B

**Files:** Modify `src/pages/public/Home.tsx` (minimal), `src/world/config.ts` (add `LANDING_VARIANT: 'a' | 'b' = 'a'`), create `src/world/useStageProgress.ts` (a scroll listener returning 0 to 1 over 1.5 viewport heights for a sticky stage, no new dependency), `e2e/landing.spec.ts`.

Variant A: the hero's photo card becomes `<WorldWindow side="landing" scene="yard" layout="window">` with the existing `<img>` (same `src`, `alt`, classes) as its child, so the photo is the poster behind the canvas and the fallback; the card keeps its 420/520 px height. Variant B (`?variant=b` while previewing): `layout="full"` behind the hero with `progress` from `useStageProgress`; the hero text sits on a translucent canvas-token panel so contrast holds at night. The porch wall shows the photo as a texture (T3.5). The front door's hotspot is the Parent login link.

- [ ] **Step 1: e2e (names):** `landing, world off: main markup equals the row-zero snapshot` (byte-equal to `e2e/snapshots/home-plain.html`); `landing A: headline, paragraph, both buttons, photo alt and note are present with unchanged text`; `landing B: same content present and legible` (axe: no serious or critical violations at 03:00 and 12:00); `landing A and B: CLS below 0.1` (PerformanceObserver on `layout-shift`); `landing A: card height unchanged before and after the canvas appears`; `landing: the door hotspot links to /login and is keyboard reachable`. Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS. `npm run lint && npm run typecheck && npm test && npm run build && npm run budget`.

### Task T3.4: The switch and the Plain view toggle

**Files:** Create `src/world/PlainViewToggle.tsx`; modify `src/world/worldMode.ts` (add hooks `useWorldMode(side)` and `setPlainView(plain: boolean)`, and the pure `plainToggleVisible(input: { canRun: boolean; defaultOn: boolean; modeOn: boolean }): boolean`), `src/components/PublicFooter.tsx` (and the public mobile menu if `PublicNav.tsx` has one); extend `tests/worldMode.test.ts`; create `e2e/switch.spec.ts`.

The toggle shows only where the world can run and only when the side's default is on or the world is currently on for this visit, so an unapproved world is never advertised to visitors; `?world=1` reveals it for previewing.

- [ ] **Step 1: Tests:** `plainToggleVisible` is false when `canRun` is false, false when default is off and mode is off, true when mode is on, true when default is on. e2e: `/?world=1` shows a canvas and the toggle; clicking the toggle removes the canvas without a reload and sets `sessionStorage['tykes:world']` to `'0'`; `/?world=0` shows no canvas; `/` with the default off shows no canvas and no toggle; with reduced motion emulated, `?world=1` still shows no canvas; with `WebGL2RenderingContext` removed by an init script, `?world=1` shows no canvas and no console error; with the world off, no `WorldHost` request is made. Run: FAIL.
- [ ] **Step 2: Implement** (port the idea of `AllenCode/src/world/worldSwitch.js`; the hook reads `location.search`, `sessionStorage` with an in-memory fallback when storage is blocked, and `canRun`). If decision D6 is settled, add the one-time "New" pill here. Run: PASS. `npm run lint && npm run typecheck && npm test`.

### Task T3.5: The rainbow wall as a texture

**Files:** Create `src/world/texture.ts`; modify the renderer and the yard's `porchWall` part; extend `e2e/yard.spec.ts`.

**Interfaces:** `loadTexture(gl: WebGL2RenderingContext, url: string): Promise<WebGLTexture | null>` resolves `null` on any failure (never throws); the shader samples the texture on parts tagged for it and falls back to the palette wall color when the texture is null. Append the photo to `docs/WORLD-ASSETS.md` and PROVENANCE.

- [ ] **Step 1: e2e:** `yard: porch wall shows the photo` (pixel at `porchWall` differs from the palette wall color and is within the photo's color range); `yard: a missing texture leaves the palette wall color and no console error` (the lab accepts `texture=missing`). Run: FAIL, implement, PASS. `npm run lint && npm run typecheck && npm test && npm run build && npm run budget` (record the sizes).
- [ ] **Step 2: Stop (owner gate L).** Chris: record the iPhone `?meter=1` numbers on `/?world=1` for variant A and `/?world=1&variant=b` in the ledger; show the owner only on her own iPhone, the link as a private preview, both variants, at daytime and at dusk; record her answer (variant, changes). One round of tweaks is in the agreement. Only on her yes: set `WORLD_DEFAULTS.landing` to `true` and delete the unchosen variant's code (T7.3).

---

## Phase T4: The Office and the admin side (owner gate A)

### Task T4.1: The Office scene and hotspots (pure)

**Files:** Create `src/world/scenes/office.ts`, `src/world/hotspots.ts`, `tests/worldOffice.test.ts`, `tests/worldHotspots.test.ts`; add `world.hotspot.*` strings in en, es, vi.

**Interfaces:** `buildOffice(seed: number): SceneSpec` with anchors `desk`, `lamp`, `window`, `calendar`, `cabinet`, `inbox`, `clipboard`, `cubbies`, `rolodex`, `ledger`, `logbook`, `leads`, `guide`, `note`; `assistants` is `[{ id: 'ro', room: 'office', anchor: 'desk' }]`. Outside the window: a small tree (tags `canopy`, `snowCap`) and the sky, so the window shows the same season and hour. `interface Hotspot { id: string; anchor: string; route: string | null; action?: 'openRo'; labelKey: string; badge?: keyof UnreadCounts }`; `hotspotsFor(side: 'admin' | 'parent'): ReadonlyArray<Hotspot>`.

Admin hotspots: `calendar` to `/admin/calendar`; `cabinet` to `/admin/documents` (badge `documents`); `inbox` to `/admin/messages` (badge `messages`); `clipboard` to `/admin/attendance`; `cubbies` to `/admin/children`; `rolodex` to `/admin/families`; `ledger` to `/admin/billing`; `logbook` to `/admin/daily-logs` (badge `dailyReports`); `leads` to `/admin/enrollments` (badge `enrollments`); `guide` to `/admin/ro-guide` (badge `roGuide`); `desk` with `action: 'openRo'` and no route; `note` with `action: 'openRo'` (only shown while a proposal is pending).

- [ ] **Step 1: Tests:** every `buildOffice` anchor listed exists, vertex count at most 40000, colors all from `PALETTE_VALUES`, deterministic; every hotspot anchor exists in the scene; every non-null `route` appears as a `path="..."` in `src/App.tsx` (read the file in the test); every `labelKey` exists in the en `world.hotspot` strings; the window's outside tree uses the same tags as the yard's tree. Run: FAIL, implement, PASS.
- [ ] **Step 2:** `npm run lint && npm run typecheck && npm test`.

### Task T4.2: The admin state adapter

**Files:** Create `src/world/useWorldState.ts` (the admin hook now; the parent hook in T5.2).

**Interfaces:** `useAdminWorldState(): AdminWorldState` from `useUnreadCounts()`; `hereNow` and `dueNow` from `buildDayRoster` (copy the exact call `AdminDashboard.tsx` makes, never work out who is expected anywhere else); `proposalsPending` and Ro's presence inputs read-only from `useRoSession` and `useRoPlayback` (read `src/lib/roSession.ts` to find where pending action cards live); `openStateAt` from the store's calendar events; a 20-second interval re-reads the clock.

- [ ] **Step 1: Test (pure scan, `tests/worldRules.test.ts`):** no file under `src/world/` contains `resolveChildDay` or imports `src/lib/roPlayback` for writing (`primePlayback`, `playReply`, `stopPlayback`, `claimArrival`, `prefetchReply`); only `useRoPlayback` may be imported from it. Run: FAIL if violated, PASS otherwise.
- [ ] **Step 2: Implement.** `npm run lint && npm run typecheck && npm test`.

### Task T4.3: Hotspots, accessibility, opening Ro

**Files:** Create `src/world/Hotspots.tsx`; modify `src/lib/roSession.ts` only if the panel's open state is local to `RoPanel.tsx` (add `panelOpen: boolean` and `setPanelOpen(open: boolean): void` to the session store and make the header button use it: a UI-state change, not the voice path; show Chris the diff before moving on), `src/components/RoPanel.tsx` (the same minimal change); create `e2e/office.spec.ts`.

`Hotspots` renders one real `<Link>` (or `<button>` for `openRo`) per hotspot over its projected anchor: at least 44 px, a visible focus ring in the brand color, an `aria-label` from i18n, the unread count as a visible badge, positions updated by direct style mutation on resize and at the parallax rate (no React state per frame), tab order matching reading order. A visually-hidden one-sentence summary (`world.summary.office`) states the live counts.

- [ ] **Step 1: e2e (names):** `office: every hotspot is a link with the expected href and a translated aria-label in en, es and vi`; `office: tab order follows left to right, top to bottom`; `office: each hotspot is at least 44 px`; `office: the badge shows the unread count and the mailbox flag pixel changes with it`; `office: the note hotspot exists only while a proposal is pending`; `office: axe finds no serious or critical violations at 10:00 and 21:00`; `office: the plain sidebar navigation is unchanged and still reaches every page`. Run: FAIL, implement, PASS.
- [ ] **Step 2:** `npm run lint && npm run typecheck && npm test`.

### Task T4.4: Mount on the admin side

**Files:** Modify `src/pages/admin/AdminDashboard.tsx` (the window at the top), `src/layouts/AdminLayout.tsx` (a strip on every other admin page, hidden on dashboard routes; the Plain view toggle in the header or sidebar footer), `e2e/office.spec.ts`.

The window collapses to a strip with a small button; the choice is kept in `localStorage['tykes:world:collapsed']`. With the world off, nothing is rendered and nothing is reserved (the page is byte-identical to today).

- [ ] **Step 1: e2e:** `admin lab layout: CLS below 0.1 with the world on`; `admin world off: no extra DOM` (no placeholder element); `admin strip: frames per second at most 30 while visible, 0 while the tab is hidden`; `admin: navigating between pages keeps contexts at 1` (use the lab's routed stand-in layout, since real admin needs a login). Run: FAIL, implement, PASS.
- [ ] **Step 2:** `npm run lint && npm run typecheck && npm test && npm run build && npm run budget`. Record sizes.
- [ ] **Step 3: Stop (owner gate A).** Chris tests on his own iPhone through a real admin login; record numbers in the ledger. Do not show the owner this side before the T8 spike verdict, because Ro's face is the point of this side (until then Ro is a lamp). Only on her yes: set `WORLD_DEFAULTS.admin` to `true` (T7.3).

---

## Phase T5: The Cubby and the families' side (owner gate F)

### Task T5.1: The Cubby scene (pure)

**Files:** Create `src/world/scenes/cubby.ts`, `tests/worldCubby.test.ts`; add parent hotspots to `hotspots.ts` and their strings.

**Interfaces:** `cubbyLayout(count: number): ReadonlyArray<{ x: number; y: number }>` (one hook position per child up to 6; a count above 6 returns 6 positions); `buildCubby(hooks: number, seed: number): SceneSpec` with anchors `hook0` to `hook5`, `more`, `mailbox`, `shelf`, `tray`, `calendar`, `reports`, `window`; `assistants: []`. Parent hotspots: `hook<n>` to `/parent/children/<id>` (the route is built from the live child id), `mailbox` to `/parent/messages` (badge `messages`), `shelf` to `/parent/documents` (badge `documents`), `tray` to `/parent/billing`, `calendar` to `/parent/calendar` (badge `calendar`), `reports` to `/parent/daily-reports` (badge `dailyReports`); `/parent/attendance` is reached from the cubby's clipboard.

- [ ] **Step 1: Tests:** `cubbyLayout` for 0, 1, 3, 6 and 7 gives 0, 1, 3, 6 and 6 positions, none overlapping (minimum distance above 0.2), all inside the cubby's bounds; `buildCubby(n, seed)` has the anchors for `min(n, 6)` hooks, plus `more` only when `n > 6`; vertex count at most 40000; colors from `PALETTE_VALUES`; hotspot routes appear in `src/App.tsx`. Run: FAIL, implement, PASS.

### Task T5.2: The parent adapter and the isolation tests

**Files:** Modify `src/world/useWorldState.ts` (add the parent hook); create `tests/worldIsolation.test.ts`, extend `e2e/cubby.spec.ts`.

**Interfaces:** `useParentWorldState(): ParentWorldState` reads only `useUnreadCounts()` and `useFamilyScope()`. For "here today" (a backpack on the hook), reuse the helper the parent dashboard already uses (read `src/pages/parent/ParentDashboard.tsx` and `src/lib/childStatus.ts`); if no shared helper exists over already-scoped data, drop the backpack and record that cut in the ledger rather than touching `useFamilyScope.ts`.

- [ ] **Step 1: Tests:** every file under `src/world/` whose name contains `parent`, `Parent` or `cubby` does not import `store/useStore` directly; `parentWorldStateFrom` output ids are always a subset of its input kids (property over several inputs); with no user the mapper returns an empty state; e2e `cubby: state does not persist across unmount` (mount with kids A and B, unmount, wait the grace period with the lab's zero-grace switch, mount with no kids: no hooks, no backpacks, no names in the DOM); `cubby: names are the kids' first names only`. Run: FAIL, implement, PASS.
- [ ] **Step 2: Review:** run `agent-protocols:security-auditor` on the diff of this task; fix findings.

### Task T5.3: Mount on the families' side

**Files:** Modify `src/pages/parent/ParentDashboard.tsx` (the window at the top), `src/layouts/ParentLayout.tsx` (strip, toggle); create `e2e/cubby.spec.ts`.

- [ ] **Step 1: e2e:** the same set as T4.3 and T4.4 for the cubby (hotspots as links, 44 px targets, translations in es and vi with the longest string not overflowing its label, axe clean, CLS under 0.1, world off leaves the page byte-identical, a family with 7 children shows 6 hooks and the "more" indicator). Run: FAIL, implement, PASS.
- [ ] **Step 2:** `npm run lint && npm run typecheck && npm test && npm run build && npm run budget`; record sizes.
- [ ] **Step 3: Stop (owner gate F).** Chris tests with a real parent login on his iPhone; the owner decides when families see it, and may choose a quiet week. Only on her yes: `WORLD_DEFAULTS.parent` to `true` (T7.3).

---

## Phase T6: Ro's presence

### Task T6.1: Presence, lamp and light shafts (pure)

**Files:** Create `src/world/ro.ts`, `tests/worldRo.test.ts`.

**Interfaces:** `roPresenceFrom(input: { listening: boolean; replying: boolean; speakingId: string | null }): RoPresence` (priority: listening, then speaking, then thinking when `replying`, else idle); `lampLevel(presence: RoPresence, timeMs: number): number` (0 to 1: idle breathes slowly around 0.35, listening steady 0.7, thinking pulses up to 1 at about 1.2 Hz, speaking gently flickers around 0.9); `shaftIntensity(sky: SkyState): number` (0 to 1, from sun height and window glow, 0 at night).

- [ ] **Step 1: Tests:** the four presence mappings and their priority; `lampLevel` stays within 0 to 1 for every presence over 10 seconds and never moves more than 0.2 within 16 ms; `shaftIntensity` is 0 at 03:00, greater than 0.3 at noon on a sunny date, and continuous per minute. Run: FAIL, implement, PASS.
- [ ] **Step 2:** Wire the values into the render state flags (`lamp`) and the office light shafts. `npm run lint && npm run typecheck && npm test`.

### Task T6.2: Check the voice path and the name

- [ ] **Step 1:** Run `git diff --stat -- src/lib/roPlayback.ts src/lib/speechParts.ts api`. Expected: no output (the voice path is untouched).
- [ ] **Step 2 (decision D5):** read `api/_lib/ai/prompt.ts` and report, without changing anything, how Ro handles being called "Roxie". A prompt change is a Ro change: stop and ask Chris. If a Ro tool is ever added or changed in this work, `src/data/roGuide.ts` and `RO_GUIDE_UPDATED_AT` move forward per the repo rule (this plan adds no Ro tool).
- [ ] **Step 3: Stop.**

---

## Phase T7: Gates, numbers, switches on

### Task T7.1: Fallbacks and accessibility

**Files:** Modify `src/index.css` only if reduced motion needs a media rule; create `e2e/a11y.spec.ts`.

- [ ] **Step 1: e2e:** with reduced motion, no side renders a canvas even with `?world=1`; keyboard-only: every hotspot reachable and activatable, focus never trapped, focus visible against day and night sky; screen reader: the visually-hidden summary updates when counts change; es and vi labels fit at 320 px width; axe clean on all three scenes, both viewports, day and night. Run, fix, PASS. Run `agent-protocols:accessibility-specialist` on the diff.

### Task T7.2: Numbers

- [ ] **Step 1:** Chris, on his iPhone (Safari) and desktop with `?meter=1`: two full interactions per side's real page; admin dashboard left open for 5 minutes (watch device heat and the strip's frames per second); Lighthouse on `npm run preview` for `/`, mobile and desktop, world off and on. Fill the ledger. Pass: iPhone median 16.7 ms and p95 at most 25 ms; desktop median at most 8 ms; CLS under 0.1; entry script growth at most 1.5 kB gzip over row zero; Lighthouse accessibility and SEO not below row zero. Run `agent-protocols:performance-engineer` on any miss. Set the final budget limits.

### Task T7.3: Switching a side on

Per side, only after that side's gate recorded the owner's yes in the ledger:

- [ ] **Step 1:** Chris sets `WORLD_DEFAULTS.<side>` to `true` in `src/world/config.ts` and, for the landing, deletes the unchosen variant and `LANDING_VARIANT`.
- [ ] **Step 2:** `npm run lint && npm run typecheck && npm test && npm run build && npm run budget && npm run test:e2e`; confirm `?world=0` and the Plain view toggle still give today's page for that side. Stop. Rollback is flipping the flag back.

---

## Phase T8: Roxie's realistic face (separate approval; the spike may start any time after T2)

### Task T8.1: Decisions and the asset record

- [ ] **Step 1:** In `docs/WORLD-ASSETS.md` add a section for Ro's model: options (an in-browser 3D avatar from a GLB with morph targets, lip-synced from Ro's existing audio, versus a vendor-streamed avatar video; the streamed route is rejected because it adds a recurring per-minute cost, extra latency, and a second voice path against the locked voice); the required properties (rigged, with mouth shapes; owned outright; source and license recorded; no real person's likeness without a signed release; note AI-generated images alone are not a usable model and are not clearly copyrightable, with an IP attorney to be consulted before the template is sold, not legal advice). Decisions D2 (who makes the final model) and D8 (below) are recorded here.

### Task T8.2: Mouth timing (pure) and the spike

**Files:** Create `src/world/lab/RoFaceLab.tsx` (DEV only), `src/world/visemes.ts`, `tests/worldVisemes.test.ts`.

**Interfaces:** `type Viseme = 'rest' | 'aa' | 'ee' | 'ih' | 'oh' | 'ou' | 'mm' | 'ff' | 'ss'`; `estimateSpeechMs(text: string): number` (calibrated from the voice: capture at least 10 real reply clips through `speechFor` in the lab, record their durations and character counts in the ledger, fit characters to milliseconds, and hold out 3 clips to check); `visemeTimeline(text: string, durationMs: number): ReadonlyArray<{ tMs: number; viseme: Viseme }>`.

- [ ] **Step 1: Tests:** the timeline's `tMs` strictly increases and stays within 0 to `durationMs`; it ends on `rest`; the empty string gives a single `rest`; a 5000-character text does not throw or exceed a sane length; Spanish accents and Vietnamese diacritics do not throw and still produce mouth movement; deterministic; `estimateSpeechMs` is within 20 percent on the held-out clips. Run: FAIL, implement, PASS.
- [ ] **Step 2: Spike:** load a clearly labeled "THROWAWAY STAND-IN" GLB with morph targets in the lab behind a lazy chunk named `RoFace`; drive its mouth from `visemeTimeline` when `useRoPlayback.speakingId` changes (read-only). Never touch the audio path.

### Task T8.3: The iPhone proof and the verdict

- [ ] **Step 1:** Chris, on his iPhone in Safari: tap Send, Ro speaks on arrival with her locked voice while the lab face's mouth moves. Measure time-to-first-word with and without the lab face (difference at most 150 ms), the `RoFace` chunk size, frame time, and whether the sync reads as right.
- [ ] **Step 2:** If timing from the text is not good enough, ask Chris for decision D8: one additive read-only export from `roPlayback.ts` giving the shared audio element's current time, with the exact diff shown first. Never change playback behavior.
- [ ] **Step 3: Stop.** Record the verdict in the ledger. Building the real face (the model, the in-world placement at the desk, the eyes and blinks, the loading budget) needs its own plan addendum, `docs/superpowers/plans/<date>-tykes-world-roxie.md`, written from this verdict.

---

## Phase T9: Docs and handoff

### Task T9.1: Documentation and the provenance guard

**Files:** Create `tests/worldProvenance.test.ts`; modify `CLAUDE.md`, `.claude/ARCHITECTURE.md`, `.claude/LAUNCH-CHECKLIST.md`.

- [ ] **Step 1: Test:** every file under `src/world/` other than `PROVENANCE.md` appears by repo-relative path in `PROVENANCE.md`. Run: FAIL until every task has appended its rows, then PASS.
- [ ] **Step 2:** `CLAUDE.md`: a compact "World" section (the switch and the per-side defaults, the files, the rules: do not touch Ro's voice, parent world reads only `useFamilyScope`, palette only from tokens, world-off is byte-identical, the ledger and budget). `ARCHITECTURE.md`: a World section (host singleton, scenes as data, state adapters, lab). `LAUNCH-CHECKLIST.md`: confirm the hours of care (D3), the owner's per-side approvals, and the open decision about `CLAUDE.md`'s brand colors versus `tokens.ts` (D7).
- [ ] **Step 3:** `npm run lint && npm run typecheck && npm test && npm run build && npm run budget && npm run test:e2e`. Expected: all exit 0. Stop: Chris reviews and commits.
