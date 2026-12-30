import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import {
  UserRound,
  Wallet,
  CalendarClock,
  Megaphone,
  NotebookPen,
  ArrowRight,
  CreditCard,
  LogIn,
  LogOut,
  Clock,
  AlertTriangle,
  UserPlus,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import PageTransition from '../../components/PageTransition'
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  SkeletonCard,
  StatCard,
  statusTone,
} from '../../components/ui'
import DailyLogCard from '../../components/DailyLogCard'
import IncidentAckStrip from '../../components/IncidentAckStrip'
import { useNewGuests } from '../../components/ParentGuests'
import { incidentsAwaitingAck, newScheduleChanges, newSchedulePlans } from '../../lib/unread'
import { buildDayRoster, formatClock, formatDayBlocks, formatWeeklySchedule } from '../../lib/schedule'
import { useStore } from '../../store/useStore'
import { useFamilyScope } from '../../lib/useFamilyScope'
import { ageLabel, fmtDate, fmtTime, money, todayISO } from '../../lib/helpers'

export default function ParentDashboard() {
  const { t, i18n } = useTranslation()
  const { user, activeKids, kids, outstanding, nextInvoice, announcements, guests } = useFamilyScope()
  const freshGuests = useNewGuests(guests)
  const attendance = useStore((s) => s.attendance)
  const dailyLogs = useStore((s) => s.dailyLogs)
  const incidentAcks = useStore((s) => s.incidentAcks)
  const scheduleChanges = useStore((s) => s.scheduleChanges)
  const calendarEvents = useStore((s) => s.calendarEvents)
  const schedulePlans = useStore((s) => s.schedulePlans)
  const sectionViews = useStore((s) => s.sectionViews)
  // Real readiness, not a timer: the store flips `ready` once bootstrap has
  // restored the session and hydrated the cache from Supabase.
  const isLoading = !useStore((s) => s.ready)

  const firstName = user?.name.split(' ')[0] ?? 'there'
  const today = todayISO()
  const kidIds = kids.map((k) => k.id)

  // Today from each child's real schedule, the same grouping the owner's
  // console and Ro use (src/lib/schedule.ts), so "expected" means expected.
  const roster = buildDayRoster(activeKids, attendance, scheduleChanges, calendarEvents, today, schedulePlans)
  const todayRows = [...roster.main, ...roster.unscheduled, ...roster.notToday].sort(
    (a, b) => activeKids.indexOf(a.child) - activeKids.indexOf(b.child),
  )

  const latestLog = dailyLogs
    .filter((l) => kidIds.includes(l.childId))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0]

  const latestAnnouncement = announcements[0]

  /** Incident reports this parent still has to confirm they read, newest first. */
  const awaitingAck = incidentsAwaitingAck(
    dailyLogs.filter((l) => kidIds.includes(l.childId)),
    incidentAcks,
    user?.id,
  ).sort((a, b) => (a.date < b.date ? 1 : -1))

  /**
   * Upcoming one-off schedule changes this family has not seen yet, soonest
   * first. Opening the calendar or the child's page clears them.
   */
  const changedDays = newScheduleChanges(
    scheduleChanges.filter((c) => kidIds.includes(c.childId)),
    sectionViews.schedule_changes,
    today,
  ).sort((a, b) => (a.date < b.date ? -1 : 1))
  /** New weekly schedules starting later that this family has not seen yet. */
  const changedWeeks = newSchedulePlans(
    schedulePlans.filter((p) => kidIds.includes(p.childId)),
    sectionViews.schedule_changes,
    today,
  ).sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1))
  const scheduleNews = changedDays.length + changedWeeks.length

  return (
    <PageTransition>
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3F8570]">
          {fmtDate(today, 'EEEE, MMMM d')}
        </p>
        <h1 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          {t('dashboard.greeting', { name: firstName })}
        </h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          {activeKids.length > 0
            ? activeKids.length === 1
              ? t('dashboard.subtitleOne', { name: activeKids[0]?.name.split(' ')[0] })
              : t('dashboard.subtitleMany')
            : t('dashboard.subtitleNone')}
        </p>
      </div>

      {awaitingAck.length > 0 && (
        <Card className="mb-6 border-rose-200 bg-rose-50/70 p-5" role="alert">
          <p className="flex items-center gap-2 font-display text-base font-bold text-rose-800">
            <AlertTriangle size={18} /> {t('dashboard.incidentAlertTitle', { count: awaitingAck.length })}
          </p>
          <p className="mt-1 text-sm text-rose-900/80">{t('dashboard.incidentAlertBody')}</p>
          <ul className="mt-3 space-y-2">
            {awaitingAck.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2">
                <span className="text-sm font-semibold text-slate-800">
                  {kids.find((k) => k.id === log.childId)?.name ?? ''} · {fmtDate(log.date, 'EEE, MMM d')}
                </span>
                <Button as={Link} to={`/parent/daily-reports/${log.childId}`} size="sm" variant="accent">
                  {t('dashboard.incidentAlertCta')} <ArrowRight size={14} />
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {scheduleNews > 0 && (
        <Card className="mb-6 border-violet-200 bg-violet-50/70 p-5" role="status">
          <p className="flex items-center gap-2 font-display text-base font-bold text-violet-900">
            <CalendarClock size={18} /> {t('dashboard.scheduleAlertTitle', { count: scheduleNews })}
          </p>
          <p className="mt-1 text-sm text-violet-900/80">{t('dashboard.scheduleAlertBody')}</p>
          <ul className="mt-3 space-y-2">
            {changedWeeks.map((plan) => (
              <li key={plan.id} className="rounded-xl bg-white/80 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-800">
                  {kids.find((k) => k.id === plan.childId)?.name ?? ''} ·{' '}
                  {t('schedule.newWeeklyFrom', { date: fmtDate(plan.startsOn, 'EEE, MMM d') })}
                </span>
                <span className="text-slate-600"> · {formatWeeklySchedule(plan.schedule, i18n.language)}</span>
              </li>
            ))}
            {changedDays.map((change) => (
              <li key={change.id} className="rounded-xl bg-white/80 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-800">
                  {kids.find((k) => k.id === change.childId)?.name ?? ''} · {fmtDate(change.date, 'EEE, MMM d')}
                </span>
                <span className="text-slate-600">
                  {' '}
                  · {change.blocks.length > 0 ? formatDayBlocks(change.blocks, i18n.language) : t('schedule.notComing')}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <Button as={Link} to="/parent/calendar" size="sm" variant="outline">
              {t('dashboard.scheduleAlertCta')} <ArrowRight size={14} />
            </Button>
          </div>
        </Card>
      )}

      {freshGuests.length > 0 && (
        <Card className="mb-6 border-violet-200 bg-violet-50/70 p-5" role="status">
          <p className="flex items-center gap-2 font-display text-base font-bold text-violet-900">
            <UserPlus size={18} /> {t('dashboard.guestAlertTitle', { count: freshGuests.length })}
          </p>
          <p className="mt-1 text-sm text-violet-900/80">
            {freshGuests.slice(0, 3).map((g) => g.name).join(', ')}
            {freshGuests.length > 3 && '…'}
          </p>
          <div className="mt-3">
            <Button as={Link} to="/parent/attendance" size="sm" variant="outline">
              {t('dashboard.guestAlertCta')} <ArrowRight size={14} />
            </Button>
          </div>
        </Card>
      )}

      {/*
        Mobile shows these top to bottom in source order: Quick actions,
        Latest announcement, Today's glance, Latest daily report, Billing
        info. Desktop (xl+) keeps the original two-column arrangement via
        explicit grid placement, unaffected by the mobile source order.
      */}
      <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[1.4fr_1fr]">
        {/* Quick actions — mobile #1, desktop right column / row 2 */}
        <Card className="p-5 xl:col-start-2 xl:row-start-2">
          <h2 className="font-display text-lg font-bold text-slate-900">{t('dashboard.quickActions')}</h2>
          <div className="mt-4 space-y-2.5">
            <Button as={Link} to="/parent/daily-reports" variant="outline" className="w-full justify-start">
              <NotebookPen size={16} /> {t('dashboard.viewDailyReports')}
            </Button>
            <Button
              as={Link}
              to={nextInvoice ? `/parent/invoices/${nextInvoice.id}` : '/parent/billing'}
              variant="outline"
              className="w-full justify-start"
            >
              <CreditCard size={16} /> {outstanding > 0 ? t('dashboard.balanceAmount', { amount: money(outstanding) }) : t('dashboard.viewBilling')}
            </Button>
            <Button as={Link} to="/parent/messages" variant="outline" className="w-full justify-start">
              <Megaphone size={16} /> {t('dashboard.readAnnouncements')}
            </Button>
            <Button as={Link} to="/parent/documents" variant="outline" className="w-full justify-start">
              <Clock size={16} /> {t('dashboard.formsDocuments')}
            </Button>
          </div>
        </Card>

        {/* Latest announcement — mobile #2, desktop right column / row 3 */}
        {latestAnnouncement && (
          <Card className="overflow-hidden xl:col-start-2 xl:row-start-3">
            <div className="border-b border-slate-100 bg-[#FDF1DC] px-5 py-4">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#8a6112]">{t('dashboard.latestAnnouncement')}</p>
              <h3 className="mt-1 font-display text-base font-bold text-slate-900">{latestAnnouncement.title}</h3>
              <p className="text-xs text-slate-500">{fmtDate(latestAnnouncement.date, 'EEEE, MMMM d')}</p>
            </div>
            {latestAnnouncement.body.trim() && (
              <div className="md px-5 py-4 text-sm">
                <ReactMarkdown>{latestAnnouncement.body}</ReactMarkdown>
              </div>
            )}
            <div className="border-t border-slate-100 px-5 py-3">
              <Link
                to="/parent/messages"
                className="inline-flex items-center gap-1 text-sm font-semibold text-[#3F8570] hover:underline"
              >
                {t('dashboard.allAnnouncements')} <ArrowRight size={14} />
              </Link>
            </div>
          </Card>
        )}

        {/* Today's glance (attendance) — mobile #3, desktop left column / row 2 */}
        <Card className="overflow-hidden xl:col-start-1 xl:row-start-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-lg font-bold text-slate-900">{t('dashboard.todayGlance')}</h2>
            <Button as={Link} to="/parent/attendance" size="sm" variant="ghost">
              {t('dashboard.attendanceHistory')} <ArrowRight size={14} />
            </Button>
          </div>

          {todayRows.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={UserRound}
                title={t('dashboard.noChildrenTitle')}
                description={t('dashboard.noChildrenDesc')}
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {todayRows.map((row, i) => {
                const { child, record, day } = row
                const status = record?.status ?? 'expected'
                return (
                  <motion.li
                    key={child.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.06, 0.3) }}
                    className="flex flex-wrap items-center gap-3 px-5 py-4"
                  >
                    <Avatar name={child.name} hue={child.hue} size="md" />
                    {/* A minimum width rather than min-w-0: this row already wraps, so the
                        times and status move to a second line instead of starving the child's
                        name down to a few characters at phone width. */}
                    <div className="min-w-[10rem] flex-1">
                      <Link
                        to={`/parent/children/${child.id}`}
                        className="font-display text-sm font-bold text-slate-900 transition hover:text-[#3F8570]"
                      >
                        {child.name}
                      </Link>
                      <p className="truncate text-xs text-slate-500">
                        {t('dashboard.childMeta', { ageGroup: t(`ageGroup.${child.ageGroup}`), age: ageLabel(child.dob), teacher: child.teacher })}
                      </p>
                      {day.state === 'expected' && (
                        <p className="text-xs font-medium text-[#1F4A3D]">
                          {t('dashboard.todayTimes', { times: formatDayBlocks(day.blocks, i18n.language) })}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-600">
                      <span className="flex items-center gap-1.5">
                        <LogIn size={13} className="text-slate-400" />
                        {record?.checkIn ? fmtTime(record.checkIn) : '—'}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <LogOut size={13} className="text-slate-400" />
                        {record?.checkOut ? fmtTime(record.checkOut) : '—'}
                      </span>
                    </div>
                    {record === null && day.state === 'closed' ? (
                      <Badge tone="neutral">{t('status.closedToday')}</Badge>
                    ) : record === null && day.state === 'unscheduled' ? (
                      <Badge tone="amber">{t('schedule.notSet')}</Badge>
                    ) : record === null && day.state === 'not_expected' ? (
                      <Badge tone="neutral">{t('status.notScheduled')}</Badge>
                    ) : row.phase === 'returning' && row.returnsAt ? (
                      <Badge tone="amber">{t('status.backAt', { time: formatClock(row.returnsAt, i18n.language) })}</Badge>
                    ) : (
                      <Badge tone={statusTone(status)}>{t(`status.${status}`)}</Badge>
                    )}
                  </motion.li>
                )
              })}
            </ul>
          )}
        </Card>

        {/* Latest daily report — mobile #4, desktop left column / row 3 */}
        <div className="xl:col-start-1 xl:row-start-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">{t('dashboard.latestReport')}</h2>
            <Button as={Link} to="/parent/daily-reports" size="sm" variant="ghost">
              {t('dashboard.seeAll')} <ArrowRight size={14} />
            </Button>
          </div>
          {latestLog ? (
            <DailyLogCard
              log={latestLog}
              child={kids.find((k) => k.id === latestLog.childId)}
              incidentFooter={<IncidentAckStrip log={latestLog} />}
            />
          ) : (
            <EmptyState
              icon={NotebookPen}
              title={t('dashboard.noReportsTitle')}
              description={t('dashboard.noReportsDesc')}
            />
          )}
        </div>

        {/* Billing info — mobile #5, desktop full-width row 1 */}
        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:col-start-1 xl:col-span-2 xl:row-start-1">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:col-start-1 xl:col-span-2 xl:row-start-1">
            <StatCard
              icon={Wallet}
              label={t('dashboard.statBalance')}
              value={money(outstanding)}
              sub={outstanding > 0 ? t('dashboard.statBalanceSubOwed') : t('dashboard.statBalanceSubClear')}
              tone={outstanding > 0 ? 'amber' : 'green'}
              to="/parent/billing"
            />
            <StatCard
              icon={CalendarClock}
              label={t('dashboard.statNextInvoice')}
              value={nextInvoice ? fmtDate(nextInvoice.dueDate, 'MMM d') : '—'}
              sub={nextInvoice ? t('dashboard.statNextInvoiceSub', { id: nextInvoice.id, amount: money(nextInvoice.amount) }) : t('dashboard.statNextInvoiceSubNone')}
              tone="violet"
              to={nextInvoice ? `/parent/invoices/${nextInvoice.id}` : '/parent/billing'}
            />
          </div>
        )}

      </div>
    </PageTransition>
  )
}
