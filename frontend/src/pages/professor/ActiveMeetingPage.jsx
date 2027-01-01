import { AlertTriangle, Clock } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { PurposeGroupTag } from '../../components/common/PurposeGroupTag.jsx'
import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useServerElapsed } from '../../hooks/useServerCountdown.js'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { endMeeting } from '../../services/api.js'

function MeetingStudentCard({ meeting }) {
  const teammates = Array.isArray(meeting.teammates) ? meeting.teammates : []
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-white/15 bg-white/10 p-4 text-white">
      <div className="min-w-0">
        <h2 className="font-headline text-headline-md truncate">{meeting.student_name}</h2>
        <p className="font-mono text-mono-code text-white/75">
          {meeting.student_roll || (meeting.is_walkin ? 'Walk-In Guest' : 'Campus Student')}
        </p>
      </div>
      <div className="self-start">
        <PurposeGroupTag purpose={meeting.purpose} groupSize={meeting.group_size} />
      </div>
      {teammates.length > 0 && (
        <p className="font-body text-body-sm text-white/80">Teammates: {teammates.join(', ')}</p>
      )}
    </section>
  )
}

// Why: Backend ClassCollisionWarning uses minutes_until_start; fall back to 5 only when null or
// undefined so a 0-minute warning still renders 0 accurately.
function getCollisionMinutes(collision) {
  if (collision.minutes_until_start !== null && collision.minutes_until_start !== undefined) {
    return collision.minutes_until_start
  }
  return 5
}

function ClassCollisionBanner({ collision, onDismiss }) {
  const { showToast } = useToast()
  if (!collision) return null
  const minutesUntilStart = getCollisionMinutes(collision)
  return (
    <section className="flex flex-col gap-2 rounded-md border border-l-4 border-[#F27B57]/40 border-l-[#F27B57] bg-[#331B15] p-3 text-[#FFCCBD]">
      <p className="font-body text-body-sm flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span>
          <strong>{collision.title}</strong> ({collision.room}) starts in {minutesUntilStart} min. New queue joins are paused.
        </span>
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            showToast('Queue notified of short class delay.', 'info')
            onDismiss()
          }}
          className="min-h-[44px] flex-1 rounded-md border border-[#F27B57] px-2.5 font-label text-label-sm font-semibold text-white"
        >
          Notify Delay
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[44px] rounded-md px-3 font-label text-label-sm text-white/75"
        >
          Dismiss
        </button>
      </div>
    </section>
  )
}

function ZombieNudgeBanner({ visible, onDismiss }) {
  if (!visible) return null
  return (
    <section className="flex flex-col gap-2 rounded-md border border-l-4 border-[#FBBF24]/40 border-l-[#FBBF24] bg-[#36260C] p-3 text-[#FDE68A]">
      <p className="font-body text-body-sm flex items-start gap-2">
        <Clock className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span>Still in meeting? Elapsed time crossed your 25-minute check-in threshold.</span>
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="min-h-[44px] w-full rounded-md border border-[#FBBF24] px-3 font-label text-label-sm font-semibold text-[#FDE68A]"
      >
        Still Active — Dismiss Nudge
      </button>
    </section>
  )
}

function MeetingNudgeBanners({ collision, zombieActive, onDismissZombie, onDismissCollision }) {
  // Why: Dismissal callbacks store meeting/class keys in context so nudges stay hidden only for the current session.
  return (
    <div className="flex flex-col gap-2.5">
      <ClassCollisionBanner collision={collision} onDismiss={onDismissCollision} />
      <ZombieNudgeBanner visible={zombieActive} onDismiss={onDismissZombie} />
    </div>
  )
}

function MeetingFooterActions({ waiting, ending, onEnd }) {
  return (
    <div className="mt-auto flex flex-col gap-2.5 pt-2">
      {waiting.length > 0 && (
        <button
          type="button"
          disabled={ending}
          onClick={() => onEnd(true)}
          className="flex min-h-[46px] w-full min-w-0 items-center justify-center rounded-md bg-[#2FD0C2] px-4 font-label text-label-lg font-semibold text-[#072225] disabled:opacity-60"
        >
          <span className="min-w-0 truncate">
            {ending ? 'Updating...' : `End & Call Next (${waiting[0].student_name})`}
          </span>
        </button>
      )}
      <button
        type="button"
        disabled={ending}
        onClick={() => onEnd(false)}
        className="min-h-[46px] w-full rounded-md border-[1.5px] border-[#F27B57] bg-[#331B15] px-4 font-label text-label-lg font-semibold text-[#FF9F82] disabled:opacity-60"
      >
        End Meeting
      </button>
    </div>
  )
}

function EmptyMeetingView({ onOpenQueue }) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-light-canvas dark:bg-dark-canvas">
      <SubPageHeader title="Active Meeting" fallbackPath="/professor/queue" />
      <main className="p-4">
        <EmptyStateCard
          title="No active meeting"
          message="Start a meeting from the Queue Monitor to track elapsed time here."
          actionLabel="Open Queue Monitor"
          onAction={onOpenQueue}
        />
      </main>
      <ToastViewport />
    </div>
  )
}

function useEndMeetingAction(meeting, refreshAll) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()

  const handleEnd = async (callNext) => {
    if (!meeting) return
    await runWithLock('end-meeting-p5', async () => {
      let ended = false
      try {
        const res = await endMeeting(meeting.id, callNext)
        ended = true
        const msg = callNext && res.next_called_entry
          ? `Ended meeting and called ${res.next_called_entry.student_name}.`
          : `Ended meeting with ${meeting.student_name}.`
        showToast(msg, 'success')
      } catch { /* Error toast handled centrally in api.js */ } finally {
        await refreshAll()
      }
      if (ended) navigate('/professor/queue')
    })
  }

  return { ending: isActionPending('end-meeting-p5'), handleEnd }
}

/**
 * Screen P5 — Full-height Active Meeting Control Panel (/professor/meeting).
 */
export function ActiveMeetingPage() {
  const navigate = useNavigate()
  const {
    active_meeting: meeting, waiting_entries: waiting = [],
    zombieNudgeActive, classCollisionWarning, dismissZombieNudge, dismissCollisionWarning, refreshAll,
  } = useProfessorSync()
  // Why: Elapsed duration tracks server UTC offset so device clock drift never alters meeting time.
  const { formatted } = useServerElapsed(meeting?.meeting_started_at)
  const { ending, handleEnd } = useEndMeetingAction(meeting, refreshAll)

  if (!meeting) return <EmptyMeetingView onOpenQueue={() => navigate('/professor/queue')} />

  return (
    <div
      className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip text-white"
      style={{ background: 'linear-gradient(180deg, #082428 0%, #0D3237 100%)' }}
    >
      <SubPageHeader title="Active Meeting" fallbackPath="/professor/queue" />
      <main className="flex flex-1 flex-col gap-4 px-4 py-6">
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="font-label text-label-sm tracking-wide text-[#2FD0C2]">IN MEETING · LIVE SYNC</span>
          <p className="font-mono text-[44px] font-semibold leading-none tabular-nums text-white">{formatted}</p>
        </div>
        <MeetingStudentCard meeting={meeting} />
        <MeetingNudgeBanners
          collision={classCollisionWarning}
          zombieActive={zombieNudgeActive}
          onDismissZombie={dismissZombieNudge}
          onDismissCollision={dismissCollisionWarning}
        />
        <MeetingFooterActions waiting={waiting} ending={ending} onEnd={handleEnd} />
      </main>
      <ToastViewport />
    </div>
  )
}
