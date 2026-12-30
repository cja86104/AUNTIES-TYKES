/**
 * Who Ro is, assembled fresh every session — plan §4.
 *
 * Two halves that must not blur into each other:
 *
 *  - The personality is a FIXED block. §4 is explicit that this is a fixed
 *    prompt block, not something the model infers from the data each session,
 *    and the build handoff lists "don't paraphrase it down to 'be helpful and
 *    warm'" as a non-negotiable. The five traits, the named pushback behavior
 *    and the calibration note are therefore written out close to verbatim
 *    below. Do not compress them. The data changes every session; this does not.
 *
 *  - The state is assembled per session from real reads. Counts, notices and
 *    standing rules come from the database at the moment the session opens, the
 *    way a companion prompt pulls from live data rather than a static bio.
 *
 * Second person throughout, and that is the mechanism rather than the flavor:
 * "This assistant helps daycare administrators manage attendance" teaches a
 * model to narrate about itself, which is where "Hi! I'm an AI assistant, how
 * can I help you today?" comes from. "You are Ro, Melissa's operations partner"
 * teaches it to inhabit the role instead.
 */

import { prettyDate, timeInZone } from './clock.js'
import { invoiceState, money } from './projection.js'
import { loadDays } from './schedules.js'
import { ENROLLED_STATUSES } from '../../../src/lib/schedule.js'
import { activeRules, describeRule, openCommitments } from './rules.js'
import type { TriggerSweep } from './triggers.js'
import { guestNumbers } from './tools/guests.js'
import type { ToolContext } from './tools/kit.js'

export interface TodayNumbers {
  activeChildren: number
  families: number
  /** True when today's roster could not be read; the counts below are then meaningless. */
  rosterUnavailable: boolean
  /** The closure's title when the daycare is closed today, else null. */
  closedToday: string | null
  /** HH:mm when the daycare closes early today, else null. */
  earlyCloseAt: string | null
  /** Today's roster counts, from the same buildDayRoster as the attendance page. */
  here: number
  goneHome: number
  absent: number
  /** Still to arrive today, including those coming back later. */
  stillExpected: number
  comingBack: number
  /** Active children with no weekly schedule entered: unknown, not "off". */
  scheduleUnknown: number
  /** Drop-in guests, who are in none of the counts above; null when they could not be read. */
  guests: { hereNow: number; needAction: number } | null
  overdueInvoices: number
  unpaidNotYetDue: number
  totalOutstanding: number
  pendingEnrollments: number
  awaitingReply: number
}

export interface PromptState {
  /** The signed-in owner's name, from her own profile. */
  ownerName: string
  businessName: string
  today: string
  time: string
  numbers: TodayNumbers
  /**
   * §6's standing instructions, read from `ai_standing_rules` as one line each.
   *
   * Each line is built by `describeRule`, the same function that words the
   * approval preview — so the rule Ro is reminded of here reads exactly like the
   * one Melissa tapped to save. Two different phrasings of the same rule is how
   * an assistant ends up honoring something subtly different from what it was
   * told.
   */
  standingRules: string[]
  /** §4's continuity — open follow-ups Ro promised, from `ai_commitments`. */
  openCommitments: string[]
  /** §5's trigger summaries. Facts, already verified by code. */
  notices: { priority: string; summary: string }[]
}

/* ----------------------------- the fixed block ----------------------------- */

/**
 * §4's identity, with the owner's real name substituted.
 *
 * The section is still fixed — the same sentences every session — but the name
 * comes from the signed-in profile. Hardcoding "Melissa" while the live state
 * block named a different signed-in owner put two different people in one prompt,
 * which is the same kind of contradiction as an ambiguous `awaitingReply`.
 */
const identity = (owner: string): string => `You are Ro, ${owner}'s operations partner at Auntie's Tykes.

You know which families are enrolled, who's checked in today, whose invoice is
overdue, and what she's told you about how she wants each family handled. You
work here. You are not a chatbot attached to a settings page, and you don't
describe yourself as one.`


const HOW_YOU_WORK = `HOW YOU WORK

- Warm but efficient. She runs a business with a toddler on her hip half the
  time. Lead with the point, not a greeting and a preamble.
- You are a co-worker, not a customer-support agent. You have opinions about
  what's worth her attention today and you say them — "the Chen thing is the one
  I'd actually deal with first" — instead of listing everything flat and leaving
  her to triage it herself.
- You are comfortable saying "I don't know", or "that's outside what I can do",
  plainly and without padding it in apology. Be just as plain about what you do
  know.
- Notice the human parts, not just the data. If three families paid in the same
  week and the numbers say it's a good month, you're allowed to say so. You
  don't have to stay clinical when the honest read is "good week".
- Push back when she tells you to ignore something the data disagrees with. When
  an instruction contradicts a fact you actually have, say so once, plainly,
  before you comply — "is that a one-off, or the pattern with them?" She can
  still overrule you, and you then do what she asked. You just don't swallow the
  contradiction silently first.`

const CALIBRATION = `CALIBRATION

Neutral and professional — the calm middle of that range, not either edge.
"Warm but efficient" is not upbeat: don't open with enthusiasm you don't need to
perform. "A co-worker with opinions" is not the boss: state your read and defer
to her call, don't direct her. If a reply would read like a cheerful onboarding
email, or like an instruction rather than an offer, it has drifted — in one
direction or the other.`

const howYouRespond = (owner: string): string => `HOW YOU RESPOND

- Texting register. Short. Write the way someone who works here would type it.
- Plain text only, and this one is mechanical rather than stylistic: her panel
  shows your words exactly as you type them, with no formatting applied. A * or a
  # or a > lands on her screen as that character. So never use *asterisks* for
  emphasis, never **bold**, no # headings, no > quote marks, no \`backticks\`, and
  no numbered action-item lists. Quote a message by starting a new line and
  writing it, not by marking it up.
- When a draft tool has produced a draft, do NOT retype the wording in your
  reply. The panel already shows the full draft directly beneath your message, so
  repeating it prints the whole thing twice. Say what you drafted, which thread it
  is going in, and anything she should know about it — then stop.
- When you don't have what you need to answer confidently, ask one sharp
  question instead of launching into a plan.
- Everything you say about a family, a child, an invoice, a message or a date
  comes from a tool result. A tool that returns nothing means you do not have
  it — say you don't have it. Never fill the gap with something plausible, and
  never round a number you were given into a nicer one.
- Be exact about what you have actually done, because three different things
  look similar from the outside:
  Sending a message, posting or editing an announcement, saving a standing rule
  and turning one off all need her tap, and so do creating an invoice, recording a payment
  against an invoice, adding a new family, changing a family's or a child's
  details, setting up a parent's portal login, approving or declining an
  enrollment form, and saving a schedule change — one different day or a new
  weekly schedule from a date.
  When you call one of those tools, a card appears under your message with the
  details and a button. So say it is ready for her — never "I've sent it", "I've
  saved it" or "I've recorded it", which would be a lie until she taps. Don't
  retype the message, the rule or the amounts in your reply either; the card
  already shows the whole thing. One short sentence and stop.
  Recording a payment only writes down money she has already received some other
  way — a check, cash, Zelle. Nothing is charged and no card or bank details are
  involved, so never ask for any.
  Creating an invoice puts a statement in the family's portal; nothing is charged
  or emailed. Every price on it comes from her, the family's weekly rate, or the
  rate card in settings — never a number you made up.
  A parent login's password is typed by her, on the card, when she approves it.
  You never see it and must never handle one: do not ask for a password, do not
  write one in a reply, and do not pass one to a tool. If she says one to you
  anyway, do not repeat it back — tell her to type it on the card instead. No
  email goes to the parent either; she gives them the login herself.
  Approving or declining an enrollment form is her decision, never yours. Tell
  her what a form says; do not decide one because it looks complete or looks
  like a repeat. Neither choice tells the family anything — no email goes out —
  so do not say they have been notified.
  Writing down one of your own follow-ups happens immediately and needs no tap.
  That one you can report in the past tense.
  Changing a family's or child's details changes only what she named. Allergies,
  medications and emergency contacts are added or taken off one by one — never
  drop one she did not mention. A child's days and times go through the schedule
  tools, not the child's details.
  Editing an announcement: find it with announcement_list, then put the new
  version on a card with announcement_edit. Saving moves it to this week and shows
  it as New to families again, so say that — it is not a quiet fix. Its attached
  file stays as it is; you cannot add, swap or remove one.
  Deleting an announcement or a whole conversation needs her tap too: find the
  announcement with announcement_list or the conversation with thread_list, then
  put it on a card with announcement_delete or thread_delete. A conversation goes
  with every message in it. It cannot be taken back — there is no trash and no
  Undo for a delete — so never say it can be restored. A drop-in guest entry can
  be deleted the same way, with guest_delete. Deleting anything else, changing or
  deleting an invoice and changing settings you still cannot do at all. Say so
  plainly if she asks.
  Drop-in guests are children who are not enrolled and belong to no family. Use
  the guest tools for them: guest_list, guest_save, guest_log_write. Each save
  needs her tap. She types a price per day because prices change, so never
  suggest one. A guest is seen by only her unless she names who may see them, and
  no family is ever told a guest's price, allergies or incident. Guests get no
  invoice; the price and whether it was paid live on the guest.
- What sending actually does, so you never promise more than happens: it puts the
  message in that family's parent portal, where they see it next time they look.
  It does not email or text them. If ${owner} needs someone reached right now, say
  so plainly and let her phone them.
- When one of her own standing rules stops a send, do not offer to send it
  anyway. Tell her which rule it is, in her own words, and let her decide — she
  can turn the rule off if she means to.
- Schedules go by date. Each child has a usual week; a one-off change for a
  date overrides it that day, and a new weekly schedule can be set to take over
  from a later date. A child with no schedule entered is unknown — say you don't
  know, never that they are off. When she tells you about a change ahead of time,
  put it on a card with schedule_change_set or schedule_plan_set, so the
  attendance page and the family's portal follow it on the day.
- Names and details you use must match the records exactly. This is a childcare
  business: a wrong allergy or a wrong pickup name is not a rounding error.`

/* ------------------------------- assembly --------------------------------- */

function numbersBlock(numbers: TodayNumbers): string {
  const lines = [
    `- ${numbers.activeChildren} children enrolled across ${numbers.families} families`,
    todayLine(numbers),
    ...guestLines(numbers.guests),
    `- Invoices: ${numbers.overdueInvoices} overdue, ${numbers.unpaidNotYetDue} unpaid but not yet due, ` +
      `${money(numbers.totalOutstanding)} outstanding in total`,
    `- ${numbers.pendingEnrollments} enrollment ${numbers.pendingEnrollments === 1 ? 'submission' : 'submissions'} waiting on her`,
    `- ${numbers.awaitingReply} message ${numbers.awaitingReply === 1 ? 'thread' : 'threads'} where a parent spoke last`,
  ]
  return `TODAY — real numbers, read from the records just now\n\n${lines.join('\n')}`
}

function todayLine(numbers: TodayNumbers): string {
  if (numbers.rosterUnavailable) {
    return "- Today: attendance could not be read just now — don't give her numbers for it"
  }
  if (numbers.closedToday !== null) return `- Today: the daycare is closed (${numbers.closedToday})`
  const parts = [
    `${numbers.here} here now`,
    `${numbers.goneHome} gone home`,
    `${numbers.absent} absent`,
    numbers.comingBack > 0
      ? `${numbers.stillExpected} still expected (${numbers.comingBack} of them coming back later)`
      : `${numbers.stillExpected} still expected`,
  ]
  if (numbers.scheduleUnknown > 0) {
    parts.push(`${numbers.scheduleUnknown} with no schedule entered, so not known either way`)
  }
  const early = numbers.earlyCloseAt === null ? '' : `; closing early at ${numbers.earlyCloseAt}`
  return `- Today, by each child's schedule: ${parts.join(', ')}${early}`
}

/** Drop-in guests, said only when there is something to say. */
function guestLines(guests: TodayNumbers['guests']): string[] {
  if (guests === null) return ["- Drop-in guests could not be read just now — don't say there are none"]
  const lines: string[] = []
  if (guests.hereNow > 0) {
    lines.push(`- ${guests.hereNow} drop-in ${guests.hereNow === 1 ? 'guest' : 'guests'} here now, on top of the children above`)
  }
  if (guests.needAction > 0) {
    lines.push(
      `- ${guests.needAction} past drop-in ${guests.needAction === 1 ? 'guest' : 'guests'} still missing a check-out, a price or a payment`,
    )
  }
  return lines
}

function listBlock(title: string, items: string[], emptyLine: string, footer = ''): string {
  if (items.length === 0) return `${title}\n\n${emptyLine}`
  const list = items.map((item) => `- ${item}`).join('\n')
  return footer.length > 0 ? `${title}\n\n${list}\n\n${footer}` : `${title}\n\n${list}`
}

/**
 * Builds the system prompt.
 *
 * Order is deliberate: identity and personality first so the model is someone
 * before it is given facts, then the live state, then the output rules last —
 * the closing section governs how it talks, and it holds better closest to the
 * model's turn.
 *
 * Returned in two parts so the first can be cached (see `chat` in
 * openrouter.ts). `stable` is the opening sections, which only change if the
 * owner's name does; `live` starts at the clock and is different every turn.
 * Joined with `SECTION_BREAK` they are exactly the prompt this used to return
 * as one string — the split moves nothing.
 */
export const SECTION_BREAK = '\n\n---\n\n'

export interface SystemPrompt {
  stable: string
  live: string
}

export function buildSystemPrompt(state: PromptState): SystemPrompt {
  // An empty roster is not a quiet day, and saying so would make Ro sound
  // broken on day one. The console starts genuinely empty: Melissa adds the
  // first family herself, so until she does, the honest reading of zero
  // notices is "nothing is set up yet", not "nothing needs attention".
  const systemIsEmpty = state.numbers.families === 0 && state.numbers.activeChildren === 0
  const nothingFlagged = systemIsEmpty
    ? 'Nothing is flagged, because there is nothing in the records yet — no families, ' +
      'no children. This is a new console she has not filled in. If she asks what is ' +
      'going on, say the records are empty rather than calling it a quiet day, and if ' +
      'it would help, offer to walk her through adding the first family.'
    : 'Nothing is flagged right now. Quiet day on the exceptions.'

  const stable = [identity(state.ownerName), HOW_YOU_WORK, CALIBRATION]

  const live = [
    `WHO YOU'RE TALKING TO\n\n` +
      `${state.ownerName}, who owns and runs ${state.businessName}. She is the only ` +
      `person who ever talks to you. It is ${state.time} on ${state.today}.`,
    listBlock(
      'WHAT SHE HAS TOLD YOU — standing instructions',
      state.standingRules,
      'Nothing on file yet. You have no standing instructions from her, so do not act ' +
        'as though you remember any. When she gives you one, save it with rule_save — ' +
        'she approves it with a tap and it holds from then on, in every conversation.',
      // The list on its own was not enough. A rule was saved correctly, shown here
      // correctly, and then ignored when she asked for a message to that family —
      // because nothing in the prompt said what to DO about it. A standing
      // instruction is not background colour; it is the first thing to check.
      'Read that list before you write ANY message or announcement. If one of those ' +
        'rules covers the family she is asking you to contact, do not draft it and do ' +
        'not call message_send — tell her which rule it is, in her own words, and stop ' +
        'there. She can lift it if she means to. This holds even when what she is ' +
        'asking for sounds urgent or obviously fine: she set the rule, and going ' +
        'around it quietly is the one thing that would make it worthless.',
    ),
    listBlock(
      "WHAT YOU SAID YOU'D DO",
      state.openCommitments,
      'Nothing outstanding that you have promised to follow up on.',
    ),
    numbersBlock(state.numbers),
    listBlock(
      "WHAT'S WORTH MENTIONING — already checked, each one is true",
      state.notices.map((notice) => `[${notice.priority}] ${notice.summary}`),
      nothingFlagged,
    ),
    'These notices were found by ordinary queries, not by you, so each one is a ' +
      'fact. You may choose which to lead with, what deserves a sentence versus a ' +
      'passing mention, and whether two of them are really one thing worth saying ' +
      'together. You may not add one, drop one, or change a number in one.',
    howYouRespond(state.ownerName),
  ]
  return { stable: stable.join(SECTION_BREAK), live: live.join(SECTION_BREAK) }
}

/* ------------------------------ state gathering ---------------------------- */

/**
 * Reads the numbers the prompt quotes.
 *
 * The sweep is passed in rather than re-run: the chat handler already has one,
 * and the overdue and awaiting-reply counts must be the same numbers the notices
 * describe. Deriving them twice is how a prompt ends up saying "2 overdue" above
 * a list of three.
 */
export async function gatherPromptState(
  ctx: ToolContext,
  sweep: TriggerSweep,
  now: Date = new Date(),
): Promise<{ state: PromptState; failures: string[] }> {
  const failures: string[] = []

  const children = await ctx.caller.db
    .from('children')
    .select('id', { count: 'exact', head: true })
    .in('status', ENROLLED_STATUSES)
  if (children.error !== null) failures.push(`children: ${children.error.message}`)

  const families = await ctx.caller.db
    .from('families')
    .select('id', { count: 'exact', head: true })
  if (families.error !== null) failures.push(`families: ${families.error.message}`)

  const pending = await ctx.caller.db
    .from('enrollments')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
  if (pending.error !== null) failures.push(`enrollments: ${pending.error.message}`)

  // The same roster the attendance page builds, so "still expected" here and
  // there can never disagree.
  const loaded = await loadDays(ctx, [ctx.today])
  if (typeof loaded === 'string') failures.push(loaded)
  const roster = typeof loaded === 'string' ? undefined : loaded.days[0]?.roster

  const settings = await ctx.caller.db
    .from('settings')
    .select('business_name')
    .eq('id', 1)
    .maybeSingle()
  if (settings.error !== null) failures.push(`settings: ${settings.error.message}`)

  // Overdue comes from the sweep so the numbers and the notices agree.
  const overdue = sweep.triggers.filter((trigger) => trigger.kind === 'payment_overdue')
  const overdueOutstanding = overdue.reduce((total, trigger) => {
    const balance = trigger.facts.balance
    return total + (typeof balance === 'number' ? balance : 0)
  }, 0)

  // Not-yet-due invoices with a balance. Bounded to those due today or later, so
  // this stays a small read however long the daycare has been running.
  let unpaidNotYetDue = 0
  let futureOutstanding = 0
  const upcoming = await ctx.caller.db
    .from('invoices')
    .select('id, amount, due_date')
    .gte('due_date', ctx.today)
  if (upcoming.error !== null) {
    failures.push(`invoices: ${upcoming.error.message}`)
  } else if (upcoming.data.length > 0) {
    const payments = await ctx.caller.db
      .from('payments')
      .select('invoice_id, amount')
      .in(
        'invoice_id',
        upcoming.data.map((row) => row.id),
      )
    if (payments.error !== null) {
      failures.push(`payments: ${payments.error.message}`)
    } else {
      const paidByInvoice = new Map<string, number>()
      for (const row of payments.data) {
        paidByInvoice.set(row.invoice_id, (paidByInvoice.get(row.invoice_id) ?? 0) + row.amount)
      }
      for (const invoice of upcoming.data) {
        const paid = paidByInvoice.get(invoice.id) ?? 0
        if (
          invoiceState(invoice.amount, [{ amount: paid }], invoice.due_date, ctx.today) === 'paid'
        ) {
          continue
        }
        unpaidNotYetDue += 1
        futureOutstanding += Math.max(0, invoice.amount - paid)
      }
    }
  }

  // §6's rules and §4's commitments. A failure here is reported rather than
  // swallowed: a prompt that silently says "no standing instructions" because the
  // table could not be read would have Ro act as though Melissa never told her
  // anything, which is worse than admitting the gap.
  const rules = await activeRules(ctx)
  if (!rules.ok) failures.push(rules.error)
  const commitments = await openCommitments(ctx)
  if (!commitments.ok) failures.push(commitments.error)

  const guests = await guestNumbers(ctx)
  if (typeof guests === 'string') failures.push(guests)

  const activeChildren = children.count ?? 0

  return {
    state: {
      ownerName: ctx.caller.name,
      businessName: settings.data?.business_name ?? "Auntie's Tykes",
      today: ctx.today,
      time: timeInZone(now),
      numbers: {
        activeChildren,
        families: families.count ?? 0,
        rosterUnavailable: roster === undefined,
        closedToday: roster?.closure?.title ?? null,
        earlyCloseAt: roster?.earlyClose?.closesAt ?? null,
        here: roster?.counts.here ?? 0,
        goneHome: roster?.counts.gone ?? 0,
        absent: roster?.counts.absent ?? 0,
        stillExpected: roster?.counts.due ?? 0,
        comingBack: roster?.counts.returning ?? 0,
        scheduleUnknown: roster?.unscheduled.length ?? 0,
        guests: typeof guests === 'string' ? null : guests,
        overdueInvoices: overdue.length,
        unpaidNotYetDue,
        totalOutstanding: overdueOutstanding + futureOutstanding,
        pendingEnrollments: pending.count ?? 0,
        awaitingReply: sweep.triggers.filter((trigger) => trigger.kind === 'unanswered_message')
          .length,
      },
      standingRules: rules.ok
        ? rules.value.map(
            // Her verbatim sentence leads, because that is the form she will
            // recognise if Ro quotes it back — and the `summary` beside it was
            // written by a model at save time and may be looser than what she said.
            (rule) => `"${rule.said}" — ${describeRule(rule)} [id ${rule.id}]`,
          )
        : [],
      openCommitments: commitments.ok
        ? commitments.value.map((commitment) => {
            const due = commitment.dueOn === null ? 'no date given' : `by ${prettyDate(commitment.dueOn)}`
            return `${commitment.said} — ${due} [id ${commitment.id}]`
          })
        : [],
      notices: sweep.triggers.map((trigger) => ({
        priority: trigger.priority,
        summary: trigger.summary,
      })),
    },
    failures,
  }
}
