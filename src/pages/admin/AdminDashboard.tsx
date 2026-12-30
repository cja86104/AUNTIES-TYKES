import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import {
  UserRound,
  Users,
  Wallet,
  ClipboardCheck,
  ArrowRight,
  LogIn,
  LogOut,
  UserX,
  Megaphone,
  MessageSquare,
  CalendarDays,
  CalendarClock,
  Heart,
} from 'lucide-react'
import { addDays, format } from 'date-fns'
import PageTransition from '../../components/PageTransition'
import {
  Card,
  Button,
  Badge,
  StatCard,
  PageHeader,
  Avatar,
  EmptyState,
  SkeletonCard,
} from '../../components/ui'
import { useStore } from '../../store/useStore'
import { buildCalendar } from '../../lib/calendar'
import { buildDayRoster } from '../../lib/schedule'
import GuestAlerts from '../../components/GuestAlerts'
import { ConsoleDayText, ConsoleRosterBadge } from '../../components/ScheduleSummary'
import type { CalendarEntryKind } from '../../lib/calendar'
import { money, todayISO, fmtTime, fmtDate, invoiceBalance, invoiceStatus, sum } from '../../lib/helpers'
import type { Child } from '../../types'

/** Short labels for the dashboard's calendar strip. */
const CALENDAR_KIND_LABEL: Record<CalendarEntryKind, string> = {
  closure: 'Closed',
  early_close: 'Closing early',
  activity: 'Activity',
  reminder: 'Reminder',
  schedule_exception: 'Schedule change',
  schedule_change: 'Special schedule',
  schedule_plan: 'New weekly schedule',
  birthday: 'Birthday',
  payment_due: 'Payment due',
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  // Real readiness, not a timer: the store flips `ready` once bootstrap has
  // restored the session and hydrated the cache from Supabase.
  const isLoading = !useStore((s) => s.ready)

  const user = useStore((s) => s.user)
  const children = useStore((s) => s.children)
  const families = useStore((s) => s.families)
  const attendance = useStore((s) => s.attendance)
  const invoices = useStore((s) => s.invoices)
  const announcements = useStore((s) => s.announcements)
  const threads = useStore((s) => s.threads)
  const leads = useStore((s) => s.leads)
  const inquiriesSeen = useStore((s) => s.sectionViews.inquiries)
  const calendarEvents = useStore((s) => s.calendarEvents)
  const scheduleChanges = useStore((s) => s.scheduleChanges)
  const schedulePlans = useStore((s) => s.schedulePlans)
  const checkIn = useStore((s) => s.checkIn)
  const checkOut = useStore((s) => s.checkOut)
  const markAbsent = useStore((s) => s.markAbsent)
  const pushToast = useStore((s) => s.pushToast)

  const today = todayISO()

  // Who is expected comes from the real schedules, the same grouping the
  // attendance page and Ro use (src/lib/schedule.ts).
  const roster = useMemo(
    () => buildDayRoster(children, attendance, scheduleChanges, calendarEvents, today, schedulePlans),
    [children, attendance, scheduleChanges, calendarEvents, today, schedulePlans],
  )
  const rows = roster.main
  const offList = roster.unscheduled.length + roster.notToday.length

  const outstanding = useMemo(() => sum(invoices, (i) => invoiceBalance(i)), [invoices])
  const overdue = useMemo(() => invoices.filter((i) => invoiceStatus(i) === 'overdue'), [invoices])

  /** Next two months of the Family Calendar, trimmed to what fits a card. */
  const upcoming = useMemo(
    () =>
      buildCalendar({
        events: calendarEvents,
        children,
        invoices,
        from: todayISO(),
        to: format(addDays(new Date(), 60), 'yyyy-MM-dd'),
      }).slice(0, 5),
    [calendarEvents, children, invoices],
  )

  const doCheckIn = (child: Child) => {
    checkIn(child.id)
    pushToast({ title: `${child.name.split(' ')[0]} checked in`, description: 'Time stamped just now.' })
  }
  const doCheckOut = (child: Child) => {
    checkOut(child.id)
    pushToast({ title: `${child.name.split(' ')[0]} checked out`, description: 'Have a good evening!' })
  }
  const doAbsent = (child: Child) => {
    if (markAbsent(child.id)) pushToast({ tone: 'info', title: `${child.name.split(' ')[0]} marked absent` })
  }

  const recentThreads = useMemo(
    () => [...threads].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 3),
    [threads],
  )

  if (isLoading) {
    return (
      <PageTransition>
        <PageHeader title="Dashboard" description="Loading today's numbers…" />
        <div className="mt-6 flex flex-col gap-6">
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </PageTransition>
    )
  }

  return (
    <PageTransition>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2.5">
            <Heart size={22} strokeWidth={1.75} className="fill-[#D98B9B] text-[#D98B9B]" />
            Good day, {user?.name.split(' ')[0] ?? 'there'}
          </span>
        }
        description={
          roster.closure
            ? `${fmtDate(today, 'EEEE, MMMM d')} · Closed today (${roster.closure.title}).`
            : `${fmtDate(today, 'EEEE, MMMM d')} · ${roster.counts.here} here now, ${roster.counts.absent} out, ${roster.counts.due} still expected.`
        }
        actions={
          <>
            <Button as={Link} to="/admin/attendance" variant="outline">
              <ClipboardCheck size={16} /> Attendance
            </Button>
            <Button as={Link} to="/admin/daily-logs">
              Write daily logs <ArrowRight size={16} />
            </Button>
          </>
        }
      />

      {/*
        Top-to-bottom order (same on every screen size): Recent conversations,
        Today's roster, Family calendar, Families, Latest announcement,
        Outstanding balance, New inquiries.
      */}
      <div className="mt-6 flex flex-col gap-6">
        {/* Recent conversations */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">Recent conversations</h2>
            <MessageSquare size={17} className="text-[#3F8570]" />
          </div>
          <ul className="mt-4 space-y-3">
            {recentThreads.map((t) => {
              const last = t.messages[t.messages.length - 1]
              const fam = families.find((f) => f.id === t.familyId)
              return (
                <li key={t.id}>
                  <Link
                    to="/admin/messages"
                    className="block rounded-xl border border-slate-200 p-3.5 transition hover:border-[#3F8570] hover:bg-[#3F8570]/5"
                  >
                    <p className="truncate text-sm font-bold text-slate-900">{t.subject}</p>
                    <p className="truncate text-xs text-slate-500">
                      {fam?.name} · {fmtDate(t.updatedAt)}
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">{last?.body}</p>
                  </Link>
                </li>
              )
            })}
            {recentThreads.length === 0 && <p className="text-sm text-slate-500">No messages yet.</p>}
          </ul>
        </Card>

        {/* Today's roster */}
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Today's roster</h2>
              <p className="text-xs text-slate-500">Tap to check children in and out in real time.</p>
            </div>
            <Badge tone="blue">
              <CalendarClock size={12} /> {fmtDate(today, 'MMM d')}
            </Badge>
          </div>

          {rows.length === 0 ? (
            <div className="p-5">
              {offList > 0 ? (
                <EmptyState
                  icon={UserRound}
                  title={roster.closure ? `Closed today — ${roster.closure.title}` : 'Nobody is scheduled today'}
                  description="Anyone who comes in anyway can be checked in from Attendance."
                />
              ) : (
                <EmptyState icon={UserRound} title="No active children" description="Enroll a child to start tracking attendance." />
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {rows.map((row) => {
                const { child, record } = row
                const status = record?.status || 'expected'
                return (
                  <li key={child.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <div className="flex min-w-[10rem] flex-1 items-center gap-3 sm:min-w-0">
                      <Avatar name={child.name} hue={child.hue} size="md" />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/admin/children/${child.id}`}
                          className="block truncate font-display text-sm font-bold text-slate-900 transition hover:text-[#3F8570]"
                        >
                          {child.name}
                        </Link>
                        <p className="text-xs text-slate-500 sm:truncate">
                          {child.ageGroup} · <ConsoleDayText row={row} /> ·{' '}
                          {record?.checkIn ? <span className="whitespace-nowrap">in {fmtTime(record.checkIn)}</span> : 'not in yet'}
                          {record?.checkOut && <> · <span className="whitespace-nowrap">out {fmtTime(record.checkOut)}</span></>}
                        </p>
                      </div>
                      <ConsoleRosterBadge row={row} group="main" />
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => doCheckIn(child)} disabled={status === 'present'}>
                        <LogIn size={14} /> In
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => doCheckOut(child)}
                        disabled={status !== 'present'}
                      >
                        <LogOut size={14} /> Out
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Mark ${child.name.split(' ')[0]} absent`}
                        onClick={() => doAbsent(child)}
                        disabled={status === 'absent' || Boolean(record?.checkIn)}
                      >
                        <UserX size={14} />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {offList > 0 && (
            <Link
              to="/admin/attendance"
              className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-brand"
            >
              <span>
                {[
                  roster.unscheduled.length > 0 ? `${roster.unscheduled.length} with no schedule set` : '',
                  roster.notToday.length > 0 ? `${roster.notToday.length} not scheduled today` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <ArrowRight size={14} />
            </Link>
          )}
        </Card>

        {/* Guests: only when someone is here or something is left to do */}
        <GuestAlerts />

        {/* Family Calendar */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Family Calendar</h2>
              <p className="text-xs text-slate-500">Closures, activities and reminders coming up.</p>
            </div>
            {upcoming.length > 0 && <Badge tone="blue">{upcoming.length} ahead</Badge>}
          </div>

          {upcoming.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={CalendarDays}
                title="Nothing coming up"
                description="Add a closure, an early pickup day, or a reminder for families."
              />
            </div>
          ) : (
            <ul className="mt-5 space-y-2.5">
              {upcoming.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3"
                >
                  <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-[#3F8570]/10">
                    <span className="font-display text-sm font-extrabold leading-none text-[#1F4A3D]">
                      {fmtDate(entry.date, 'd')}
                    </span>
                    <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-[#1F4A3D]/70">
                      {fmtDate(entry.date, 'MMM')}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{entry.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {CALENDAR_KIND_LABEL[entry.kind]}
                      {entry.closesAt ? ` · ends ${fmtTime(entry.closesAt)}` : ''}
                      {entry.endsOn ? ` · through ${fmtDate(entry.endsOn, 'MMM d')}` : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <Button as={Link} to="/admin/calendar" variant="ghost" className="mt-4 w-full">
            Open the calendar <ArrowRight size={15} />
          </Button>
        </Card>

        {/* Families */}
        <StatCard
          icon={Users}
          label="Families"
          value={families.length}
          sub={`${leads.length} open inquir${leads.length === 1 ? 'y' : 'ies'}`}
          tone="violet"
          onClick={() => navigate('/admin/families')}
        />

        {/* Latest announcement */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">Latest announcement</h2>
            <Megaphone size={17} className="text-[#F5B942]" />
          </div>
          {announcements[0] ? (
            <div className="mt-4">
              <p className="font-display text-base font-bold text-slate-900">{announcements[0].title}</p>
              <p className="text-xs text-slate-500">{fmtDate(announcements[0].date)}</p>
              {announcements[0].body.trim() && (
                <div className="md mt-3 max-h-40 overflow-hidden text-sm">
                  <ReactMarkdown>{announcements[0].body}</ReactMarkdown>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">Nothing posted yet.</p>
          )}
          <Button as={Link} to="/admin/messages" variant="ghost" className="mt-4 w-full">
            Post an update <ArrowRight size={15} />
          </Button>
        </Card>

        {/* Outstanding balance */}
        <StatCard
          icon={Wallet}
          label="Outstanding balance"
          value={money(outstanding)}
          sub={`${overdue.length} invoice${overdue.length === 1 ? '' : 's'} overdue`}
          tone={overdue.length ? 'rose' : 'amber'}
          onClick={() => navigate('/admin/billing')}
        />

        {/* New inquiries */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">New inquiries</h2>
            <Users size={17} className="text-[#D98B9B]" />
          </div>
          <ul className="mt-4 space-y-3">
            {leads.slice(0, 3).map((l) => (
              <li key={l.id} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900">
                    <span className="truncate">{l.parentName}</span>
                    {(inquiriesSeen === undefined || l.createdAt > inquiriesSeen) && <Badge tone="violet">New</Badge>}
                  </p>
                  <Badge tone={l.status === 'Tour scheduled' ? 'green' : 'amber'}>{l.status}</Badge>
                </div>
                <p className="truncate text-xs text-slate-500">
                  {l.childAges} · {fmtDate(l.createdAt)}
                </p>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">{l.message}</p>
              </li>
            ))}
            {leads.length === 0 && <p className="text-sm text-slate-500">No open inquiries.</p>}
          </ul>
          <Button as={Link} to="/admin/families" variant="ghost" className="mt-4 w-full">
            Open inquiry inbox <ArrowRight size={15} />
          </Button>
        </Card>
      </div>
    </PageTransition>
  )
}
