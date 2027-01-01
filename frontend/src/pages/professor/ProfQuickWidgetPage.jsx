import { ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { StatusPill } from '../../components/common/StatusPill.jsx'
import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { ActiveMeetingBar } from '../../components/professor/ActiveMeetingBar.jsx'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { applyOverride, clearOverride, updateQueueMode } from '../../services/api.js'
import { formatTime12h } from '../../utils/studentFormatters.js'

function BroadcastModeButtons({ busy, onQuickControl }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => onQuickControl('w-free', () => clearOverride(), 'Restored Free / Auto timetable.')}
        className="min-h-[44px] rounded-md bg-light-status-free-bg px-2 font-label text-label-sm font-semibold text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg"
      >
        Free
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onQuickControl('w-busy', () => applyOverride({ status: 'BUSY', expiry_rule: '30_MINS', reason: 'Quick busy pause' }), 'Set Busy for 30 mins.')}
        className="min-h-[44px] rounded-md bg-light-status-busy-bg px-2 font-label text-label-sm font-semibold text-light-status-busy-fg dark:bg-dark-status-busy-bg dark:text-dark-status-busy-fg"
      >
        Busy 30m
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onQuickControl('w-close', () => updateQueueMode('CLOSING_SOON'), 'Queue set to Closing Soon.')}
        className="min-h-[44px] rounded-md bg-light-status-closing-soon-bg px-2 font-label text-label-sm font-semibold text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg"
      >
        Closing
      </button>
    </div>
  )
}

function QuickBroadcastCard({ professor, waitingCount, busy, onQuickControl }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-center justify-between gap-2">
        <span className="font-title text-title-sm">Broadcast Mode</span>
        <StatusPill status={professor?.live_status || 'OFFLINE'} />
      </div>
      <BroadcastModeButtons busy={busy} onQuickControl={onQuickControl} />
      <div className="flex items-center justify-between border-t border-light-border-subtle pt-3 text-body-sm dark:border-dark-border-subtle">
        <span className="text-light-text-secondary dark:text-dark-text-secondary">
          {professor?.next_class?.start_time ? `Next: ${formatTime12h(professor.next_class.start_time)}` : 'No upcoming class'}
        </span>
        <span className="font-mono text-mono-code">{waitingCount} waiting</span>
      </div>
    </section>
  )
}

function useQuickWidgetAction(refreshAll) {
  const { showToast } = useToast()
  const { isSubmitting, runWithLock } = useSubmitLock()

  // Why: Double-tap lock prevents rapid Free/Busy/Closing toggles from racing; finally always re-syncs state.
  const runQuickControl = (key, task, message) =>
    void runWithLock(key, async () => {
      try {
        await task()
        showToast(message, 'success')
      } catch { /* Error toast handled centrally in api.js */ } finally {
        await refreshAll()
      }
    })

  return { busy: isSubmitting, runQuickControl }
}

/**
 * Screen P8 — Compact Quick-Control Widget view (/professor/widget).
 */
export function ProfQuickWidgetPage() {
  const navigate = useNavigate()
  const { professor, waiting_entries: waiting = [], refreshAll } = useProfessorSync()
  const { busy, runQuickControl } = useQuickWidgetAction(refreshAll)

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <SubPageHeader title="Quick Controls" fallbackPath="/professor" />
      <ActiveMeetingBar stickyTopClass="top-[52px]" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4">
        <QuickBroadcastCard
          professor={professor}
          waitingCount={waiting.length}
          busy={busy}
          onQuickControl={runQuickControl}
        />
        <button
          type="button"
          onClick={() => navigate('/professor/queue')}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
        >
          Open Full Queue Monitor
          <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        </button>
      </main>
      <ToastViewport />
    </div>
  )
}
