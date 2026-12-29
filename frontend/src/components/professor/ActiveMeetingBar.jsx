import { AlertTriangle, Clock } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useServerElapsed } from '../../hooks/useServerCountdown.js'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { endMeeting } from '../../services/api.js'

function MeetingBarAlertIcons({ zombieActive, collisionActive }) {
  if (!zombieActive && !collisionActive) return null
  return (
    <span className="flex shrink-0 items-center gap-1" aria-label="Session alert active">
      {zombieActive && (
        <span
          className="h-2.5 w-2.5 rounded-full bg-[#FCD34D]"
          title="Meeting over 25 mins — check in"
          style={{ animation: 'urgentPulse 1.5s ease-in-out infinite' }}
        />
      )}
      {collisionActive && (
        <AlertTriangle className="h-3.5 w-3.5 text-[#FCD34D]" strokeWidth={2} aria-hidden="true" />
      )}
    </span>
  )
}

function useQuickEndMeeting(meeting, refreshAll) {
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const ending = meeting ? isActionPending(`end-bar-${meeting.id}`) : false

  const handleQuickEnd = async () => {
    if (!meeting) return
    // Why: Double-tap lock prevents duplicate end-meeting calls and always re-syncs context in finally.
    await runWithLock(`end-bar-${meeting.id}`, async () => {
      try {
        await endMeeting(meeting.id, false)
        showToast(`Ended meeting with ${meeting.student_name}.`, 'success')
      } catch { /* Error toast handled centrally in api.js */ } finally {
        await refreshAll()
      }
    })
  }

  return { ending, handleQuickEnd }
}

function MeetingBarTimerButton({ formatted, studentName, zombieActive, collisionActive, onClick }) {
  return (
    /* Why: Dedicated left button avoids clickable divs or nested interactive controls beside End Meeting. */
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left transition-colors hover:bg-white/10"
    >
      <Clock className="h-4 w-4 shrink-0 text-[#2FD0C2]" strokeWidth={1.8} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-mono-code shrink-0 tabular-nums text-[#2FD0C2]">{formatted}</span>
          <MeetingBarAlertIcons zombieActive={zombieActive} collisionActive={collisionActive} />
        </div>
        <p className="font-label text-label-sm truncate text-white/95">{studentName}</p>
      </div>
    </button>
  )
}

function getBarPositionClass({ tuckUnderHeader, wakingServer, stickyTopClass }) {
  // Why: Drop sticky -mt-5 canopy tuck while ColdStartBanner is visible so the two z-30 bars never overlap.
  if (tuckUnderHeader && wakingServer) return 'py-1.5'
  if (tuckUnderHeader) return 'sticky top-[64px] -mt-5 pt-[22px] pb-1.5'
  return `sticky ${stickyTopClass} py-1.5`
}

/**
 * Persistent top bar across all /professor/* routes whenever a meeting is IN_MEETING.
 */
export function ActiveMeetingBar({ stickyTopClass = 'top-[84px]', tuckUnderHeader = false }) {
  const { active_meeting: meeting, zombieNudgeActive, classCollisionWarning, refreshAll } =
    useProfessorSync()
  const { wakingServer } = useToast()
  const navigate = useNavigate()
  // Why: Drive elapsed duration from server-UTC offset so lagging phone clocks never skew active timers.
  const { formatted } = useServerElapsed(meeting?.meeting_started_at)
  const { ending, handleQuickEnd } = useQuickEndMeeting(meeting, refreshAll)

  if (!meeting) return null
  const positionClass = getBarPositionClass({ tuckUnderHeader, wakingServer, stickyTopClass })

  return (
    <div
      role="region"
      aria-label="Active meeting timer"
      className={`${positionClass} z-30 flex min-h-[52px] items-center justify-between gap-2 border-b border-white/15 px-3 text-white`}
      style={{ background: 'linear-gradient(135deg, #082428 0%, #0D3237 100%)' }}
    >
      <MeetingBarTimerButton
        formatted={formatted}
        studentName={meeting.student_name}
        zombieActive={zombieNudgeActive}
        collisionActive={Boolean(classCollisionWarning)}
        onClick={() => navigate('/professor/meeting')}
      />
      <button
        type="button"
        disabled={ending}
        onClick={handleQuickEnd}
        className="inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-[#F27B57]/70 bg-[#F27B57]/20 px-3 font-label text-label-sm font-semibold text-[#FFCCBD] transition-colors hover:bg-[#F27B57]/30 disabled:opacity-60"
      >
        {ending ? 'Ending...' : 'End Meeting'}
      </button>
    </div>
  )
}
