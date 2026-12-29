import { ArrowRight, CalendarClock, RotateCcw, SlidersHorizontal, Users } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { GuardrailNotice } from '../../components/common/GuardrailNotice.jsx'
import { ServerCountdown } from '../../components/common/ServerCountdown.jsx'
import { QueueModeBadge, StatusPill } from '../../components/common/StatusPill.jsx'
import { ProfMockScenarioPanel } from '../../components/professor/ProfMockScenarioPanel.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { clearOverride, getServerNowMs, presenceCheckIn } from '../../services/api.js'
import {
  formatTodayHeaderDate,
  getBlockTypeLabel,
  getNextScheduledTransition,
} from '../../utils/professorFormatters.js'
import { formatTime12h } from '../../utils/studentFormatters.js'

const BLOCK_BADGE_MAP = {
  DONE: 'bg-light-status-offline-bg text-light-status-offline-fg dark:bg-dark-status-offline-bg dark:text-dark-status-offline-fg',
  ACTIVE: 'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
  UPCOMING: 'bg-light-status-in-class-bg text-light-status-in-class-fg dark:bg-dark-status-in-class-bg dark:text-dark-status-in-class-fg',
}

function BroadcastStatusCard({ professor, user, transitionText, busy, onOpenOverride, onClearOverride }) {
  const isManual = professor?.status_source === 'MANUAL_OVERRIDE'
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-md truncate">{professor?.full_name || user?.full_name}</h1>
          <p className="font-mono text-mono-code truncate text-light-text-secondary dark:text-dark-text-secondary">
            {formatTodayHeaderDate(getServerNowMs())} · {professor?.cabin_number || user?.cabin_number}
          </p>
        </div>
        <StatusPill status={professor?.live_status || 'OFFLINE'} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-light-border-subtle pt-2.5 dark:border-dark-border-subtle">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Source: {isManual ? 'Manual Override' : 'Auto from Timetable'}
        </span>
        <QueueModeBadge mode={professor?.queue_mode || 'OPEN'} />
      </div>
      {isManual && professor?.override_expires_at && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-light-status-closing-soon-dot/30 bg-light-status-closing-soon-bg px-3 py-2 text-light-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/30 dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg">
          <div className="min-w-0">
            <p className="font-label text-label-sm truncate">{professor.override_reason || 'Override active'}</p>
            <p className="font-body text-body-sm">
              Resets in <ServerCountdown targetIso={professor.override_expires_at} compact tone="warm" />
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClearOverride}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-current px-2.5 font-label text-label-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Clear
          </button>
        </div>
      )}
      <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
        <strong className="text-light-text-primary dark:text-dark-text-primary">{transitionText}</strong>
      </p>
      <button
        type="button"
        onClick={onOpenOverride}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary hover:bg-light-primary-hover dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        Override Status
      </button>
    </section>
  )
}

function PresenceFlagBanner({ flagCount, cabin, busy, onAction }) {
  if (!flagCount) return null
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-l-4 border-light-status-closing-soon-dot/40 border-l-light-status-closing-soon-dot bg-light-status-closing-soon-bg p-3.5 text-light-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/40 dark:border-l-dark-status-closing-soon-dot dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg">
      <p className="font-body text-body-sm">
        {flagCount} student flag{flagCount > 1 ? 's' : ''}: <strong>Cabin {cabin}</strong> may be empty.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onAction('CONFIRMED_HERE')}
          className="min-h-[40px] rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
        >
          I&apos;m Here
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onAction('SET_AWAY')}
          className="min-h-[40px] rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          Set Away
        </button>
      </div>
    </section>
  )
}

function DashboardKpiStrip({ professor, waitingCount, walkinCount, onOpenQueue }) {
  return (
    <section className="grid grid-cols-2 gap-2.5">
      <div className="flex flex-col gap-1 rounded-lg border border-light-border-subtle bg-light-surface p-3.5 dark:border-dark-border-subtle dark:bg-dark-surface">
        <span className="flex items-center gap-1.5 font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          <CalendarClock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          Next Class
        </span>
        <p className="font-mono text-title-sm tabular-nums">
          {professor?.next_class?.start_time ? formatTime12h(professor.next_class.start_time) : 'None'}
        </p>
        <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
          {professor?.next_class?.room || 'Clear today'}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenQueue}
        className="flex flex-col items-start gap-1 rounded-lg border border-light-border-subtle bg-light-surface p-3.5 text-left transition-colors hover:bg-light-surface-subtle dark:border-dark-border-subtle dark:bg-dark-surface dark:hover:bg-dark-surface-subtle"
      >
        <span className="flex items-center gap-1.5 font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          Live Queue
        </span>
        <p className="font-mono text-title-sm tabular-nums">{waitingCount} waiting</p>
        <p className="font-body text-body-sm inline-flex items-center gap-1 text-light-primary dark:text-dark-primary">
          {walkinCount} walk-in <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </p>
      </button>
    </section>
  )
}

function TodayScheduleList({ blocks, todayDow, onOpenTimetable }) {
  const todayBlocks = blocks
    .filter((block) => block.day_of_week === todayDow)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-headline text-headline-md">Today&apos;s Schedule</h2>
        <button
          type="button"
          onClick={onOpenTimetable}
          className="font-label text-label-sm whitespace-nowrap text-light-primary hover:underline dark:text-dark-primary"
        >
          Manage ({todayBlocks.length})
        </button>
      </div>
      {todayBlocks.length === 0 ? (
        <EmptyStateCard title="No blocks today" message="Add office hours or lecture blocks in Timetable." />
      ) : (
        <div className="flex flex-col gap-2">
          {todayBlocks.map((block) => (
            <div
              key={block.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-light-border-subtle bg-light-surface p-3 dark:border-dark-border-subtle dark:bg-dark-surface"
            >
              <div className="min-w-0">
                <p className="font-mono text-mono-code text-light-text-secondary dark:text-dark-text-secondary">
                  {formatTime12h(block.start_time)} – {formatTime12h(block.end_time)}
                </p>
                <p className={`font-title text-title-sm truncate ${block.is_cancelled ? 'line-through opacity-60' : ''}`}>
                  {block.title}
                </p>
                <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
                  {getBlockTypeLabel(block.block_type)} · {block.room}
                </p>
              </div>
              <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${BLOCK_BADGE_MAP[block.live_state] || BLOCK_BADGE_MAP.UPCOMING}`}>
                {block.is_cancelled ? 'Cancelled' : block.live_state === 'ACTIVE' ? 'Active' : block.live_state === 'DONE' ? 'Done' : 'Upcoming'}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/**
 * Screen P1 — Professor Dashboard: auto-timetable status, override trigger, check-in, KPIs, today's schedule.
 */
export function ProfDashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const {
    professor, waiting_entries: waiting = [], scheduleBlocks, todayDayOfWeek,
    classCollisionWarning, isOnline, justReconnected, refreshAll, openOverrideModal,
  } = useProfessorSync()

  const walkinCount = waiting.filter((entry) => entry.is_walkin).length
  const transitionText = getNextScheduledTransition(scheduleBlocks, todayDayOfWeek, professor, getServerNowMs())
  const busy = isActionPending('prof-clear-override') || isActionPending('prof-checkin')

  const handleClearOverride = async () => {
    await runWithLock('prof-clear-override', async () => {
      try {
        await clearOverride()
        showToast('Restored automatic timetable status.', 'info')
        await refreshAll()
      } catch { /* Handled centrally in api.js */ }
    })
  }

  const handleCheckIn = async (action) => {
    await runWithLock('prof-checkin', async () => {
      try {
        await presenceCheckIn(action)
        showToast(action === 'CONFIRMED_HERE' ? 'Presence confirmed in cabin.' : 'Set Away for 30 mins.', 'success')
        await refreshAll()
      } catch { /* Handled centrally in api.js */ }
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} alwaysShowOnline />
      {classCollisionWarning && (
        <GuardrailNotice tone="warning" title="Class starting within 5 mins">
          {classCollisionWarning.title} ({classCollisionWarning.room}) starts soon. New joins are paused.
        </GuardrailNotice>
      )}
      <PresenceFlagBanner
        flagCount={professor?.unresolved_empty_flags || 0}
        cabin={professor?.cabin_number || user?.cabin_number}
        busy={busy}
        onAction={handleCheckIn}
      />
      <BroadcastStatusCard
        professor={professor}
        user={user}
        transitionText={transitionText}
        busy={busy}
        onOpenOverride={openOverrideModal}
        onClearOverride={handleClearOverride}
      />
      <DashboardKpiStrip
        professor={professor}
        waitingCount={waiting.length}
        walkinCount={walkinCount}
        onOpenQueue={() => navigate('/professor/queue')}
      />
      <button
        type="button"
        onClick={() => navigate('/professor/queue')}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-lg text-light-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-surface-subtle"
      >
        Open Queue Monitor &amp; Call Next
        <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      </button>
      <TodayScheduleList
        blocks={scheduleBlocks}
        todayDow={todayDayOfWeek}
        onOpenTimetable={() => navigate('/professor/timetable')}
      />
      <ProfMockScenarioPanel onRefresh={refreshAll} />
    </div>
  )
}
