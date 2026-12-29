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

/**
 * Persistent top bar across all /professor/* routes whenever a meeting is IN_MEETING.
 * Uses server-UTC offset for elapsed time so device clock drift never skews duration.
 */
export function ActiveMeetingBar({ stickyTopClass = 'top-[84px]' }) {
  const { active_meeting: meeting, zombieNudgeActive, classCollisionWarning, refreshAll } =
    useProfessorSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const navigate = useNavigate()
  const { formatted } = useServerElapsed(meeting?.meeting_started_at)

  if (!meeting) return null
  const ending = isActionPending(`end-bar-${meeting.id}`)

  const handleQuickEnd = async (event) => {
    event.stopPropagation()
    await runWithLock(`end-bar-${meeting.id}`, async () => {
      try {
        await endMeeting(meeting.id, false)
        showToast(`Ended meeting with ${meeting.student_name}.`, 'success')
        await refreshAll()
      } catch { /* Error toast handled centrally in api.js */ }
    })
  }

  return (
    <div
      role="region"
      aria-label="Active meeting timer"
      onClick={() => navigate('/professor/meeting')}
      className={`sticky ${stickyTopClass} z-30 flex min-h-[50px] cursor-pointer items-center justify-between gap-2 border-b border-white/15 px-3 py-2 text-white`}
      style={{ background: 'linear-gradient(135deg, #082428 0%, #0D3237 100%)' }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Clock className="h-4 w-4 shrink-0 text-[#2FD0C2]" strokeWidth={1.8} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-mono-code shrink-0 tabular-nums text-[#2FD0C2]">
              {formatted}
            </span>
            <MeetingBarAlertIcons
              zombieActive={zombieNudgeActive}
              collisionActive={Boolean(classCollisionWarning)}
            />
          </div>
          <p className="font-label text-label-sm truncate text-white/95">{meeting.student_name}</p>
        </div>
      </div>
      <button
        type="button"
        disabled={ending}
        onClick={handleQuickEnd}
        className="inline-flex min-h-[36px] shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-[#F27B57]/70 bg-[#F27B57]/20 px-3 font-label text-label-sm font-semibold text-[#FFCCBD] transition-colors hover:bg-[#F27B57]/30 disabled:opacity-60"
      >
        {ending ? 'Ending...' : 'End Meeting'}
      </button>
    </div>
  )
}
