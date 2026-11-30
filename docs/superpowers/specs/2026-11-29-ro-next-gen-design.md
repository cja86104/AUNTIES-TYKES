# Ro Next Gen — Design and Build Order

**Date:** 2026-11-29 · **Status:** plan only, nothing built · **Commits:** Chris only, no branches

Five additions to Ro, built one at a time in the order below. Each phase gets its own
step-by-step implementation plan in `docs/superpowers/plans/` before any code is written.

## The one rule

Everything here is **new**. Nothing Ro does today changes: her 41 tools, the tap-to-confirm
cards, the 5-minute undo, the hourly send limits (20 sends and 120 recipients,
`api/_lib/ai/approval.ts`), standing rules, the watchers in `api/_lib/ai/triggers.ts`, the Ro
Guide, and the voice. A text or voice turn that uses none of the new pieces must behave
exactly as it does today.

## Locked — do not touch

- **Voice:** `google/gemini-3.8-flash-lite-tts`, voice `Erinome`, speaks on arrival, split
  playback (`src/lib/speechParts.ts`, `src/lib/roPlayback.ts`). No phase edits the speech path.
- **Who Ro serves:** the owner only. No texting parents.
- **Browser:** Safari on the owner's iPhone is the reference.
- **Model:** Claude Haiku 5.5 via OpenRouter on all tiers. It already reads images and PDFs, so
  no model change is needed anywhere in this plan.

## Build order

| # | Addition | What the owner sees | Size |
| --- | --- | --- | --- |
| 1 | Cost tracking | Nothing. Chris sees cost per call, per feature, per month | Small |
| 2 | Ro reads photos and PDFs | A camera/paperclip button in Ro's panel | Medium |
| 3 | Weekly family update | "Draft this week's updates" → one card per family | Medium |
| 4 | Ro remembers how she likes things | "Remember I sign off as Auntie" → a saved note she can see | Small |
| 5 | Shoulder-tap (paid add-on) | Ro pings her iPhone when something needs her | Large |

Cost tracking goes first because it changes nothing she sees and gives real numbers for
pricing phases 2–5 and her monthly bill.

---

## 1. Cost tracking

**Why:** Ro keeps no record of what each AI call costs. That's needed to price the add-on and
her monthly running costs honestly, and a buyer will ask for it.

**How it stays additive:**
- After each OpenRouter call in `api/_lib/ai/openrouter.ts` returns, send one trace to the
  self-hosted Langfuse: tool or feature name, model, tokens in and out, cost, latency.
  Speech-to-text (`api/ai/transcribe.ts`) and speech (`api/ai/speak.ts`) are traced the same way.
- Plain `fetch` to Langfuse's ingestion API. No SDK, no new dependency.
- **Fail-open:** a Langfuse error or timeout is logged and swallowed. Ro never fails because
  of it. The implementation plan picks between a short awaited timeout and `waitUntil`
  (which would add `@vercel/functions`).
- **Metadata only.** Traces never carry message text, children's names or family details,
  just names of tools, counts and costs.
- Server-only keys (never `VITE_`-prefixed), plus a switch `LANGFUSE_ENABLED`, default `false`.

**Done when:** a week of her real use shows cost per feature in Langfuse, and turning
`LANGFUSE_ENABLED` off changes nothing about Ro.

**Notification rule:** nothing new is put in front of the owner, so no marker is needed.

---

## 2. Ro reads photos and PDFs

**What she does:** taps a new button in `src/components/RoPanel.tsx`, takes a photo or picks a
PDF, and says or types what it is ("new family's enrollment form"). Ro reads it and proposes
cards using the tools she already has, for example:
- a paper enrollment form → `family_add`
- a paper sign-in sheet → `attendance_correct`
- a closure notice → `calendar_mutate`
- a parent's handwritten note → a `message_send` draft

Nothing is saved without her tap, same as today.

**How it stays additive:**
- `api/ai/chat.ts` accepts one new optional field, `attachment`
  (`{ kind: 'image' | 'pdf', dataUrl: string, name: string }`). No field means the current
  code path, untouched.
- Photos are shrunk in the browser first with the existing `shrinkImage`
  (`src/lib/imageShrink.ts`). PDFs get a size cap that keeps the request under Vercel's body
  limit (confirm the limit at plan time).
- The file goes to the model for that one turn and is **not stored**. If she wants to keep it,
  Ro proposes the existing `document_manage` to file it.
- History stays text only. Ro's reply says what she read, so follow-up questions work.
- No new endpoint.

**Guardrails (childcare):** Ro uses only what is on the page. Anything she can't read she says
plainly and asks about. She never guesses a name, birth date, allergy, medication or phone
number. Every field she read shows on the card for the owner to check before it's saved.

**Safari:** `<input type="file" accept="image/*,application/pdf">`; test on the owner's
iPhone, camera and photo library both.

**Notification rule:** Ro Guide entry plus `RO_GUIDE_UPDATED_AT` moved, which lights the
"New" pill.

**Done when:** on her iPhone in Safari, a photo of a filled-in enrollment form becomes a
`family_add` card with the fields right, an unreadable photo gets a plain "I can't read this"
instead of a guess, and a turn with no attachment is unchanged.

---

## 3. Weekly family update

**What she does:** says "draft this week's updates". Ro reads each enrolled child's daily
reports for the week (only the sections that were filled in, per the report rule) and drafts
one short, warm note per family. One card per family: she edits or approves.

**How it stays additive:**
- One new **draft-tier** tool, `weekly_update_draft`. It reads and returns drafts; it has no
  write path.
- Approving a card sends through the existing `message_send` path, so cards, undo, hourly
  limits and standing rules all apply as they do today.
- A family with no reports that week gets no draft.
- About ten families fits under the 20-sends-an-hour limit. If there are ever more, Ro says so
  instead of raising the limit.

**Parents** see it in Messages with the badge that's already there. No new parent screens.
The text stays untranslated, like all freeform text today.

**Notification rule:** Ro Guide entry plus `RO_GUIDE_UPDATED_AT`.

**Done when:** for a real week, every family with reports gets one accurate draft, families
without reports get none, and approving one sends with the same card and undo as
`message_send` today.

---

## 4. Ro remembers how she likes things

**Today:** standing rules hold who to contact and when. **New:** a separate list of the
owner's own preferences: how she signs off, her tone, things she always wants mentioned.

**How it stays additive:**
- New table `ai_owner_notes` (admin-only RLS), new tools `note_save` (low tier, proposes a
  card), `note_list` and `note_retire`. Rules and their tools are untouched.
- Approved notes go into the cached, stable part of Ro's prompt, so they cost almost nothing
  per turn. Cap: 30 notes, 200 characters each.
- She sees and deletes them in a new section of the Ro Guide page. Never hidden.
- Ro will not save a note about a child (health, behavior, anything). That belongs in the
  child's record, and Ro offers that instead.

**Notification rule:** "New" pill on the notes section, plus `RO_GUIDE_UPDATED_AT`.

**Done when:** "remember I sign off as Auntie" becomes a card, then a note that shows in the
list, and the next message draft signs off that way.

---

## 5. Shoulder-tap — paid add-on, the owner's yes first

**Priced separately:** at least $100 to build, plus her monthly running costs (Vercel Pro for
scheduled checks), as already scoped.

**What she gets:** during business hours (8:00 AM–5:30 PM Eastern), Ro runs her existing
watchers on a schedule. When something new needs her (a child checked out with no daily report,
a parent message waiting), she gets a push on her iPhone. Tapping it opens Ro on that item.

**How it stays additive:**
- iPhone push works for Home Screen web apps on iOS 16.4+, after a tap on a subscribe button.
  The app already has `public/manifest.webmanifest`. It needs a service worker, which doesn't
  exist today. The new one handles **push only**: no page caching, so how the app loads does
  not change.
- New: the service worker, a `push_subscriptions` table, VAPID keys, and one scheduled server
  function (the first new function since Ro shipped; check the Vercel plan's limit).
- It applies the cooldowns and quiet hours `triggers.ts` already works out (`isQuietHours`).
- Push only tells her. Any action still goes through Ro's cards.
- **No child names on the lock screen:** "A daily report is missing", not a name.

**Done when:** on her phone with the app on the Home Screen, a missing report pings once,
respects the cooldown and quiet hours, and the tap opens Ro on it.

---

## Left out on purpose

- **Hands-free conversation.** It changes how listening and playback start, and the voice
  path is locked.
- **Rewriting Ro's input checks with Zod.** Those checks work, and swapping them is a change,
  not an addition. New tools in this plan validate with Zod, which is already in the project.
- **Parents talking to Ro, or translating messages.** That changes who Ro talks to. Only if
  the owner asks, in its own plan.
- **A 3D face for Roxie.** Its own plan, in separate files, like the 3D world.
- **More than one admin.** She is the only one.

## Rules for every phase

- **Migrations are applied in Supabase before the code is pushed.** On 2026-11-21, code for
  0027/0028 went live before the migrations were applied and broke the app for about an
  hour. Each migration header says so; Chris applies it, runs a read-only check, then pushes.
- `npm run lint`, `npm run typecheck` and `npm test` exit 0. `npm run build` prints only the
  two known zod Rollup warnings.
- No `any`, `@ts-ignore` or `eslint-disable`.
- Every new or changed Ro tool goes into `src/data/roGuide.ts`, with `RO_GUIDE_UPDATED_AT`
  moved to the time of the change.
- Anything new in front of the owner gets a "New" marker.
- Eastern time only.
- Regression check every phase: the existing tests pass unchanged, and a plain text turn and a
  plain voice turn behave as before.
- Each task ends with report-and-stop. Chris commits and pushes. `CLAUDE.md` and
  `.claude/ARCHITECTURE.md` are updated in the phase that adds something they should describe.

## Open questions for Chris

1. Cost tracking: is the Langfuse VPS up yet, and at what address?
2. Photos and PDFs: keep nothing by default (recommended), or keep every file she sends?
3. Weekly update: Fridays only, or any day covering the last seven days? Include daily-report
   photos?
4. Shoulder-tap: has she said yes, and agreed the price?
