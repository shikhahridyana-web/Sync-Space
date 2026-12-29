import { MapPin } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { ColdStartBanner } from '../../components/common/ColdStartBanner.jsx'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { PurposeGroupTag } from '../../components/common/PurposeGroupTag.jsx'
import { ServerCountdown } from '../../components/common/ServerCountdown.jsx'
import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useStudentSync } from '../../context/StudentSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useServerElapsed } from '../../hooks/useServerCountdown.js'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { leaveQueue } from '../../services/api.js'

function ProgressStepper({ isInMeeting }) {
  return (
    <nav
      aria-label="Session progress"
      className="flex items-center gap-2 rounded-lg border border-light-border-subtle bg-light-surface px-4 py-3 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="inline-flex shrink-0 items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-light-primary font-mono text-label-sm font-semibold text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary">
          1
        </span>
        <span className="font-label text-label-sm whitespace-nowrap text-light-primary dark:text-dark-primary">
          On the Way
        </span>
      </div>
      <div className={`h-0.5 flex-1 rounded-full ${isInMeeting ? 'bg-light-primary dark:bg-dark-primary' : 'bg-light-border-subtle dark:bg-dark-border-subtle'}`} />
      <div className="inline-flex shrink-0 items-center gap-2">
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-label-sm font-semibold ${
            isInMeeting
              ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
              : 'border border-light-border-strong bg-light-surface-subtle text-light-text-secondary dark:border-dark-border-strong dark:bg-dark-surface-subtle dark:text-dark-text-secondary'
          }`}
        >
          2
        </span>
        <span className={`font-label text-label-sm whitespace-nowrap ${isInMeeting ? 'text-light-primary dark:text-dark-primary' : 'text-light-text-secondary dark:text-dark-text-secondary'}`}>
          In Meeting
        </span>
      </div>
    </nav>
  )
}

function SessionHeroCard({ entry, isSubmitting, onCancel }) {
  const isInMeeting = entry.status === 'IN_MEETING'
  const { formatted: elapsed } = useServerElapsed(isInMeeting ? entry.meeting_started_at : null)

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-l-4 border-light-border-subtle border-l-light-primary bg-light-surface p-4 dark:border-dark-border-subtle dark:border-l-dark-primary dark:bg-dark-surface">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-mono-code font-semibold tracking-wider text-light-primary uppercase dark:text-dark-primary">
          {isInMeeting ? 'SESSION IN PROGRESS' : 'ARRIVAL GRACE WINDOW'}
        </span>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-light-primary-subtle px-2.5 py-1 font-label text-label-sm text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
          Active
        </span>
      </div>

      {isInMeeting ? (
        <div className="flex flex-col items-center gap-1 rounded-md border border-light-border-subtle bg-light-surface-subtle px-3 py-3 text-center dark:border-dark-border-subtle dark:bg-dark-surface-subtle">
          <p className="font-mono text-mono-timer tabular-nums text-light-primary dark:text-dark-primary">{elapsed}</p>
          <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">Elapsed meeting duration</p>
        </div>
      ) : (
        <ServerCountdown
          targetIso={entry.arrival_expires_at}
          totalDurationSec={240}
          label="Reach the cabin before the professor can mark No-Show"
          tone="primary"
        />
      )}

      <div className="flex items-start gap-2.5 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={2} />
        <div className="min-w-0">
          <p className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            Cabin {entry.professor_cabin || 'TBD'}
          </p>
          <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
            {entry.professor_name}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
      </div>

      {!isInMeeting && (
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onCancel}
          className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-4 font-label text-label-sm font-semibold text-light-accent-warm-fg disabled:opacity-70 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          Cannot Make It / Cancel Turn
        </button>
      )}
    </section>
  )
}

/**
 * Screen S7 — Live Session Status (Step 1 On the Way 4m countdown -> Step 2 In Meeting timer).
 */
export function LiveSessionPage() {
  const { entryId } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { myQueues, isOnline, justReconnected, refreshAll } = useStudentSync()
  const { isSubmitting, runWithLock } = useSubmitLock()

  const entry =
    myQueues.active_entries.find((row) => String(row.id) === String(entryId)) ||
    myQueues.active_session ||
    null

  const handleCancel = () => {
    if (!entry) return
    runWithLock(`cancel-session-${entry.id}`, async () => {
      try {
        await leaveQueue(entry.id)
        showToast('Turn cancelled.', 'info')
        await refreshAll()
        navigate('/student/queues', { replace: true })
      } catch { /* ToastContext handles API error. */ }
    })
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <SubPageHeader title="Live Session Status" fallbackPath="/student/queues" />
      <ColdStartBanner stickyTopClass="top-[52px]" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-10">
        <ConnectionSyncBanner
          isOnline={isOnline}
          justReconnected={justReconnected}
          alwaysShowOnline
          trailingLabel={entry?.professor_cabin || null}
        />
        {!entry ? (
          <EmptyStateCard
            title="No active cabin session"
            message="Accept an incoming call-in turn to start your walk-over countdown."
            actionLabel="Go to My Queues"
            onAction={() => navigate('/student/queues')}
          />
        ) : (
          <>
            <ProgressStepper isInMeeting={entry.status === 'IN_MEETING'} />
            <SessionHeroCard entry={entry} isSubmitting={isSubmitting} onCancel={handleCancel} />
          </>
        )}
      </main>
      <ToastViewport />
    </div>
  )
}
