# Aunties Tykes — Project Context

Marketing site + private portals for a small home daycare in Camp Hill, PA.
Built by Allen Code Co as a **build-to-sell** product.

**This app is live-wired.** It runs on Supabase — real Auth, real tables with
RLS, real file storage. The demo dataset, the `DEMO_MODE` flag and the
localStorage data layer have all been removed. There is no seeded data and no
demo login: every account is created by the owner in the admin console.

---

## Stack

- **Vite 5 + React 18 + TypeScript** (strict, zero suppressions)
- **Supabase** — Auth, Postgres + RLS, private Storage bucket for documents
- **Tailwind CSS 3.4** — v3 deliberately; the design was built against v3 defaults
- **zustand** — in-memory write-through cache over Supabase (no persistence)
- **react-router-dom 6** — `BrowserRouter` + `vercel.json` SPA rewrite
- framer-motion · lucide-react · recharts · react-hook-form + zod · date-fns
- **i18n** — en / es / vi, all three kept at exact key parity
- Deploys to **Vercel**; seven serverless functions in `api/` (parent logins, Ro, the yard's weather)

## Commands

```bash
npm run dev        # local dev server
npm run typecheck  # tsc --noEmit (strict), app + api
npm run lint       # eslint, type-aware rules + react-hooks
npm test           # Node's built-in test runner over tests/**/*.test.ts
npm run build      # typecheck THEN vite build — type errors block a deploy
npm run preview    # serve the production build
npm run yard:bake  # repack src/world/yard.bin after changing the yard or its art
npm run budget     # after a build: gzip size of every chunk (Tykes World budgets)
npm run test:e2e   # Playwright browser tests in e2e/ (needs `npx playwright install chromium` once)
```

Tykes World (the 3D yard / office / cubby) is being built on the side under
`src/world/`, off on every side until the owner approves it. Plan:
`docs/superpowers/plans/2026-11-21-tykes-world.md`; spec beside it under
`docs/superpowers/specs/`. Numbers live in `docs/WORLD-NUMBERS.md`.
The landing's Yard is on for visitors (`WORLD_DEFAULTS.landing`); admin and
parent stay off. Its visual upgrade (blueprint
`docs/TYKES-WORLD-BLENDER-BLUEPRINT.md`, newest notes first in §13) replaced the
first drawn yard on 2026-12-31.
**Visitors download the finished yard as one file, `src/world/yard.bin`**, read by
`yardFile.ts` and `loadYard.ts`. It is baked from the drawn yard
(`scenes/yard.ts`) and the Blender exports in `src/world/art/`. After changing
any of those run `npm run yard:bake` and commit the new `yard.bin`; a test fails
while it is out of date. Site code must never import `art/` or `scenes/yard.ts`
(also tested): that is what keeps the world chunk inside its 23.4 kB budget. The
Blender source files are private and never go in this repo. If `yard.bin` cannot
be loaded or unpacked (it needs `DecompressionStream`: Safari 16.4 and later),
the visitor gets the plain landing.
**Live weather** (blueprint §06A): the page asks `/api/weather` after the first
frame and every 10 minutes; the server asks the National Weather Service about
one fixed station and needs `WEATHER_CONTACT` (an email, server-only, set in
Vercel). With no contact, no answer or an old one, the yard follows its calendar
alone. Scenery only, never a safety message. Off switch: `LIVE_WEATHER` in
`src/world/config.ts`. Rules in `weather.ts`, looks in `weatherLook.ts`. In the
lab add `&weather=rain` (or clear, cloudy, overcast, drizzle, storm, snow, mixed,
fog, live); the lab shows none unless asked.
Preview on the landing with `/?world=1` (variant B, the walk-up, Chris's
pick) or `/?world=1&variant=a` (the hero card); `WORLD_DEFAULTS` in `src/world/config.ts`
keeps it off for everyone else. With the world off the landing's `main` must
stay byte-identical to `e2e/snapshots/home-plain.*.html`. The dev-only lab is
`/__world-lab` (never in a production build).
The Yard is the owner's own house (spec
`docs/superpowers/specs/2026-12-05-yard-her-house-design.md`): keep it hers, and
never add a house number or anything else that pins the address; the
reference photo stays out of the repo. `YARD_LAYOUT` in `src/world/scenes/yard.ts`
is where everything stands.
In the Yard the front door is the Parent login: an invisible, focusable link
over the door (no label pill — the owner's call); clicking swings the door open,
then goes to `/login`.
The Yard's open/closed sign is gone (2026-12-09). In its place: a small yard
sign on the lawn by the sidewalk saying "Auntie's Tykes" in the wordmark pink on
a charcoal board, turned to face the walk's first view, and a rounded sign
hanging on a ribbon on the front door carrying the welcome paragraph
(`YARD_LAYOUT.yardSign` / `doorSign`; words and colors in `src/world/lettering.ts`).
Both are in **Fraunces**, which the world loads on its own — nowhere else uses
it. The walk-up has no text panel and no hero buttons: headline and paragraph
stay in the page for screen readers only (`HeroText inScene`). With the world
on, the public nav adds "Get in touch" (to `/contact`, beside Contact — the
owner wants both) and the Parent Login button turns shutter navy (`navy` button
variant, color token `navy`); with it off the nav is unchanged. A "Walk up to
the door" pill fixed to the foot of the screen tells visitors the yard is a
walk (clicking it scrolls one screen) and fades as soon as the walk starts.
**Builder credit (Allen Code Co., with the client's permission, 2026-12-09),
world on only:** a small contractor-style lawn sign past the driveway
(`YARD_LAYOUT.builderSign`, near-black panel, Allen Code Co. orange
`rainbow.orange`, words in `lettering.ts` `BUILDER_CREDIT`) is a link over the
scene, and on wider screens (not phones) a "Designed & built by Allen Code Co."
pill sits in the corner while the yard fills the screen. Both open
`https://allencodeco.com/?utm_source=auntiestykes.com&utm_medium=referral&utm_campaign=tykes-world`
in a new tab (`BUILDER_URL` in `LandingWorld.tsx`). Nothing is credited with
the world off.
The walk camera sets `fitAspect`, so on a phone held upright the view widens
(up to 80°) to keep the sign and the house in frame.
String lights (owner's call, 2026-12-09) twinkle hanging along the front eave
(none up on the roof, none round the door or the windows), up the carport post, through the maple, over
the bushes and round the yard sign — **12-01 through 01-06 only**
(`season.lights`), brighter at dusk. They are points drawn by the particle
program (`src/world/stringLights.ts`, `spec.lights`), not scene geometry, so
they cost no vertices. The no-holiday-words rule (`tests/worldGuards.ts`) still
holds: call them string lights in code.
`docs/previews/yard-night.html` is a one-file snapshot of the Yard at a
December night (dusk/night buttons, the walk), built 2026-12-09 from the world
code outside this repo for showing the owner. It is not rebuilt by any script
here and goes stale as the world changes; it is not part of the app.
After changing `src/lib/tokens.ts`, restart `npm run dev`: Tailwind reads the
tokens through `tailwind.config`, which the running dev server does not reload. `PublicLayout` uses `overflow-x-clip`, never
`overflow-x-hidden` — "hidden" breaks the walk-up's sticky stage.

**Non-negotiable:** `npm run lint`, `npm run typecheck` and `npm test` must
all exit 0 before any change is called done. All three currently exit 0 with
zero warnings and zero errors — the last 3 `react-hooks/exhaustive-deps`
warnings were fixed 2026-09-26. Keep it at zero.

Known exception, left for now (2026-10-08): `npm run build` prints two Rollup
"annotation that Rollup cannot interpret" warnings from comments inside zod's
own files (`zod/v4/core/regexes.js`, `util.js`; present since zod 4.5.0). They
are not from app code. Any other build warning is new and must be fixed.

## Code standards (Allen Code Co)

1. No `@ts-ignore`, `as any`, `eslint-disable`, or `ignoreBuildErrors`. Fix root cause.
   The repo has **zero** of these — keep it that way.
2. No mock data, placeholders, or unfinished code in shipped work.
3. Complete files, not snippets, unless a diff is explicitly requested.
4. Work in named sections with a stop between each.
5. Smallest safe change. Do not refactor what you were not asked to touch.
6. Verify before claiming done — read the file back, run the commands.

## The data layer — how writes work

`src/store/useStore.ts` is a write-through cache. Every mutation goes through
`commit(updater, sync)`:

- `updater` changes the in-memory cache so the UI responds immediately
- `sync` receives the post-update state, picks out the row that changed, and
  pushes only that row via `src/lib/persist.ts`
- a failed write raises a toast; the local change stays applied

**`sync` is a required argument.** An action that updated the cache without
writing through would appear to work and then vanish on reload, so the type
signature refuses that shape — the compiler is the guarantee, not review.

**Daily reports and guests do not use `commit`.** They hold her longest typing
and her photos, so `saveDailyLog`, `saveGuest` and `saveGuestLog` wait for the
database, refuse when what is on file is not what the form opened with
(`src/lib/dailyLogSave.ts`, `src/lib/guestSave.ts`), and leave the form open on
a failure. A stored file is deleted only after the save or delete that drops it
is confirmed.

**Refreshes go through `src/lib/refresher.ts`.** An older read never replaces a
newer one, a read that overlapped a write is taken again, and nothing read
before a sign-out is applied after it. A write that refreshes from inside its
own `sync` must pass `evenIfWriting: true`, or it waits for itself forever.

**Pop-ups:** use `Modal`. It names itself and holds keyboard focus
(`src/lib/useDialogFocus.ts`); any other full-screen dialog must use that hook.

`src/lib/db.ts` holds the pure row↔domain mappers, so `tsc` catches a
schema/domain mismatch at build time rather than at runtime against live data.

## Security boundary

- `src/lib/useFamilyScope.ts` — family data isolation. Mirrored by RLS in
  `supabase/migrations/`. Changing one without the other opens a hole.
- `src/components/ProtectedRoute.tsx` — route guards; holds the route until
  `store.ready` so a hard refresh does not bounce a signed-in user to /login.
- Documents live in a **private** bucket; downloads use short-lived signed URLs.
- Server functions in `api/`: `create-parent-login.ts`, plus Ro's
  `ai/chat.ts`, `ai/confirm.ts`, `ai/status.ts`, `ai/transcribe.ts` and
  `ai/speak.ts`. Each verifies the caller's token and checks
  `role = 'admin'`. `weather.ts` is the one public function: it reads nothing from
  the request and returns only scenery values. Creating a parent login needs the service-role key
  (`api/_lib/parentLogin.ts`, shared by the console endpoint and Ro's
  `ai/confirm.ts`); Ro needs the OpenRouter key. Neither may be
  `VITE_`-prefixed, or Vite inlines it into the bundle.

## Product rules from the owner — apply to every feature

- **Anything new gets a notification.** If a feature puts something new in
  front of a parent or the owner, it ships with a way to notice it: a nav
  badge (`src/lib/unread.ts`), a "New" pill, and a dashboard alert when it
  needs action. Never ship a new thing that only appears silently.
- **Reports show only what was filled in.** No blank or "—" rows for
  sections that were left empty.
- **Ro keeps up.** Ro already writes daily reports; any new part of a
  feature Ro covers must be reachable through Ro's tools too
  (`api/_lib/ai/tools/`).
- **The Ro Guide keeps up too.** `/admin/ro-guide` tells the owner what Ro can
  do and what to say. When a Ro tool is added, changed or removed, update
  `src/data/roGuide.ts` and move `RO_GUIDE_UPDATED_AT` forward (to the time of
  the change, never a future time) — that relights the guide's "New" pill.

## Schedules & attendance — read before touching either

- A child's usual week is `children.schedule`: `mon`…`sun`, each up to 3
  `{start, end}` blocks in 24h `HH:mm`, sorted, non-overlapping, end after
  start. `NULL` means never entered — the child is "schedule not set"
  (unknown), never "off". Weekends are ordinary days (the owner also runs a
  camp); do not special-case them.
- `children.plan` is legacy free text ("Full-time" …). It is no longer edited
  or written, and is shown only as a hint where no schedule is set.
- One date that differs: `child_schedule_changes` (one per child per date;
  `blocks = []` = not coming). A new usual week from a later date:
  `child_schedule_plans` (one per child per start date).
  `promote_due_schedule_plans(today)` folds started plans into
  `children.schedule` when the console loads and when Ro starts. There is no
  scheduled job, and none is needed: the resolver reads plans by date.
- Who is expected on a date comes from ONE resolver, `src/lib/schedule.ts`
  (`resolveChildDay`, `buildDayRoster`), shared by the attendance page, both
  dashboards, the parent portal and Ro (`api/_lib/ai/schedules.ts`).
  Precedence: inactive → not started yet → closure → "not coming" calendar
  note → one-off change → no schedule (unknown) → weekly pattern; an early
  close trims the blocks. Never work out who is expected anywhere else. Its
  validation mirrors the check functions in migration 0020.
- `attendance_visits` holds every arrival and departure (split days);
  `attendance` stays the day summary. The quick **Absent** button and Ro's
  `attendance_set` still refuse once times are recorded.
- **Recorded times are never erased *silently*** (rule changed 2026-11-21 at
  Chris's approval, at the owner's request). The owner may correct any day up
  to today: edit either time, add or remove a visit, or clear a day to absent /
  no record. Every such change goes through ONE function,
  `correct_attendance_day` (migration 0028; atomic, with an expected-state
  guard), shared by the console editor (`AttendanceDayEditor`, the pure rules in
  `src/lib/attendanceEdit.ts`) and Ro's `attendance_correct`. It writes an
  `attendance_corrections` row per change (before and after, the owner's
  reason, who and when). **Corrections are the owner's private record**
  (owner request, 2026-12-17): families only ever see the corrected times, never
  that a time was changed — no pill, no badge, no sentence, no reason. Migration
  0031 drops the parent read policy, so the rows never reach a family's browser;
  only the day editor's history and Ro's confirm card show them
  (`src/lib/correctionNotices.ts`). `tests/privateCorrections.test.ts` guards
  this. Never change a recorded time any other way.
- Eastern time only: `DAYCARE_TIME_ZONE` in `src/lib/helpers.ts`, and
  `todayInZone()` on the server.
- Invoice prefill bills each enrolled child at the family's own weekly rate
  (`customWeeklyRate`) for 4 weeks; with no rate on file it asks for one. The
  Settings rate card is not a fallback — only its sibling discount is applied.
  (There is no public tuition estimator; nothing public reads the rate card.)

## Drop-in guests — read before touching

A guest is a child who is **not enrolled** (built 2026-12-29). Spec and plan:
`docs/superpowers/specs|plans/2026-12-29-guest-check-in*`. Rules shared by the
console and Ro live in `src/lib/guests.ts`.

- A guest is linked to no family, child, schedule or invoice, and is in none of
  the roster counts. One row in `guest_days` = one stay on one day; back later
  is a second row.
- **Never add a private field to `guest_days` or `guest_logs`.** A family the
  guest is shared with receives the whole row. Price, paid, allergies, emergency
  contact, private note and incident go in `guest_private`; changed times go in
  `guest_corrections`. Neither has a family policy. `guest_private` is in the
  realtime feed so an open console refreshes; row security keeps its events from
  families. `tests/guestsMigration.test.ts` and `tests/guestPrivacy.test.ts`
  guard this. A family's browser does receive the whole shared row, which
  includes `version` (how many times it was saved) and the random ids of the
  other families it is shared with: neither says anything private, and nothing
  that would may join them.
- Who sees a guest is one choice for the day and its log: only the owner (the
  default), chosen families, or every family. The rule is `family_can_see` in
  migration 0032 (both row policies and the photo policy) and `guestsForFamily`
  in `src/lib/guests.ts`; change them together.
- Every write goes through `save_guest` (refuses a stale `version`) or
  `save_guest_log` (refuses when the log, the incident or who can see the guest
  is not what the writer was looking at), from the console and from Ro alike.
  The store actions wait for the database before the screen changes, unlike
  `commit`, and go through `src/lib/guestSave.ts`, which works out whether a
  save whose answer was lost actually landed. A failure that is not `certain`
  may have landed: never delete a file it might list.
- A Ro card saves only what it showed. If what it would replace or delete, or who
  could read it, has changed by the time she taps, the executor refuses.
  `tests/roGuests.test.ts` runs the real tools and executors. Families are always
  named on a card (`guestViewers`), never counted.
- Deleting a guest also clears their details from `ai_audit_log` (a trigger in
  migration 0033); what Ro did and when stays.
- An incident on a guest is the owner's alone. An incident with no log leaves no
  `guest_logs` row, so a family cannot tell there was one.
- No price typed is "No price yet", never $0; a typed 0 is "No charge". Guest
  money has its own card on Billing and is never in the family invoice totals.
- `readGuests` in `persist.ts` fails softly: if guests cannot be read, the rest
  of the app still loads and the owner is told.

## Ro's voice — LOCKED, best speech speed (2026-10-14)

Tested on the owner's iPhone and confirmed by Chris as the best speech speed
for Aunties Tykes. Do not revisit, re-tune or "improve" this without being asked.

- **Voice:** `google/gemini-3.8-flash-lite-tts`, voice `Erinome`. The owner loves
  it. Never suggest swapping the TTS model or voice for speed — Kokoro was tried
  and rejected, and a faster model is a downgrade here, not a fix.
- **Speaks on arrival, no tap.** Mute stops that one reply only (not a setting);
  Listen replays. Built Safari-on-iPhone first: the Send tap unlocks one shared
  audio element (`src/lib/roPlayback.ts`).
- **Speed comes from the split, not the model.** Gemini sends nothing until a
  clip is finished (measured: ~2.6 s fixed + ~0.014 s/char; first byte ≈ whole
  clip, so streaming cannot help). Replies over 160 characters are spoken in up
  to three pieces requested in parallel — first sentence, then up to 5× that,
  then the rest, split only at sentence ends (`src/lib/speechParts.ts`, tested in
  `tests/speechParts.test.ts`). First word in ~3 s at any length. ~3 s is this
  voice's floor.

## Brand

- Primary `#4F77D9` · Sunny `#F5B942` · Sage `#5DC4A6` · Ink `#2b2f3a` · Canvas `#FBFAF7`
- Display font **Nunito**, body **Inter**
- Warm, calm, hand-crafted. Not a generic AI template.

## Payments — read before touching billing

**There is no payment processor.** Nothing in this app charges anyone.

Invoices are statements; payment is collected outside the app and recorded
against the invoice by the owner. `InvoiceView` only offers that in
`mode === 'admin'` — a parent sees their balance and nothing else, because a
parent-side button would write a payment row with no money behind it.

Payment method strings persist to `payments.method`, so they are deliberately
not run through i18n.

## Aunties Tykes is NOT a licensed facility

The `licenseNumber` field was removed from the app entirely (types, settings
table, admin UI). Do not reintroduce it, and do not describe the daycare as
licensed anywhere.

## Before the site goes into search

`src/lib/config.ts` exports **`SEARCH_INDEXABLE`** — currently `false`.
`public/robots.txt` is the hard gate and still says `Disallow: /`. Both must
agree. See `.claude/LAUNCH-CHECKLIST.md` — in particular, the business phone,
email and hours are still seeded as `TBD — add before launch` and render on
every public page.

## More context

- `.claude/ARCHITECTURE.md` — routes, data model, store, security boundary
- `.claude/LAUNCH-CHECKLIST.md` — what is still outstanding before launch
- `AI-ADMIN-ASSISTANT-PLAN.md` — the AI admin assistant ("Ro"): spec and
  living status. §2 is where it stands, §3 the tool-by-tool table, §15 what
  is next. `.claude/AI-ASSISTANT-BUILD-HANDOFF.md` is the original
  start-of-build briefing, kept for its non-negotiables.
