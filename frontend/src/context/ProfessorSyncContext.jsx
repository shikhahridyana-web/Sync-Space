import { createContext, useCallback, useContext, useState } from 'react'
import { AddWalkInModal } from '../components/professor/AddWalkInModal.jsx'
import { ManualOverrideModal } from '../components/professor/ManualOverrideModal.jsx'
import { useLivePolling } from '../hooks/useLivePolling.js'
import { getProfessorQueue, getProfessorSchedule, getServerNowMs } from '../services/api.js'
import { findImminentClassWarning } from '../utils/professorFormatters.js'
import { useAuth } from './AuthContext.jsx'

const ProfessorSyncContext = createContext(null)

const EMPTY_QUEUE_SNAPSHOT = {
  professor: null,
  active_meeting: null,
  called_or_on_the_way: null,
  waiting_entries: [],
  paused_entries: [],
  zombie_nudge_active: false,
  class_collision_warning: null,
  server_time_utc: null,
}

function useProfessorSnapshot(profId, enabled) {
  const [queueData, setQueueData] = useState(EMPTY_QUEUE_SNAPSHOT)
  const [scheduleBlocks, setScheduleBlocks] = useState([])
  const [todayDayOfWeek, setTodayDayOfWeek] = useState(() => (new Date().getUTCDay() + 6) % 7)
  const [isInitialLoaded, setIsInitialLoaded] = useState(false)

  const fetchSnapshot = useCallback(async () => {
    if (!profId) return
    const [queueRes, scheduleRes] = await Promise.all([
      getProfessorQueue({ suppressToast: true }),
      getProfessorSchedule(profId, { suppressToast: true }),
    ])
    setQueueData(queueRes)
    setScheduleBlocks(Array.isArray(scheduleRes.blocks) ? scheduleRes.blocks : [])
    if (Number.isInteger(scheduleRes.today_day_of_week)) {
      setTodayDayOfWeek(scheduleRes.today_day_of_week)
    }
    setIsInitialLoaded(true)
  }, [profId])

  const polling = useLivePolling(fetchSnapshot, {
    enabled: Boolean(enabled && profId),
    intervalMs: 5000,
    sendPings: false,
  })

  return { queueData, scheduleBlocks, todayDayOfWeek, isInitialLoaded, polling }
}

/**
 * Single 5s polling owner and modal host across all /professor/* routes.
 * Keeps live queue state, corridor reconnect re-sync, zombie nudges, and pre-class warnings synced.
 */
export function ProfessorSyncProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const isApprovedProf =
    isAuthenticated && user?.role === 'PROFESSOR' && user?.approval_status === 'APPROVED'

  const [overrideModalOpen, setOverrideModalOpen] = useState(false)
  const [walkInModalOpen, setWalkInModalOpen] = useState(false)
  const [dismissedZombieMeetingId, setDismissedZombieMeetingId] = useState(null)
  const [dismissedCollisionKey, setDismissedCollisionKey] = useState(null)

  const { queueData, scheduleBlocks, todayDayOfWeek, isInitialLoaded, polling } =
    useProfessorSnapshot(user?.id, isApprovedProf)

  const activeMeetingId = queueData.active_meeting?.id || null
  const zombieNudgeActive = Boolean(
    queueData.zombie_nudge_active && activeMeetingId && dismissedZombieMeetingId !== activeMeetingId,
  )

  const rawCollision = findImminentClassWarning(
    scheduleBlocks,
    todayDayOfWeek,
    getServerNowMs(),
    queueData.class_collision_warning,
  )
  const collisionKey = rawCollision ? `${rawCollision.title}-${rawCollision.start_time || rawCollision.starts_at_utc}` : null
  const classCollisionWarning =
    rawCollision && dismissedCollisionKey !== collisionKey ? rawCollision : null

  const value = {
    ...queueData,
    scheduleBlocks,
    todayDayOfWeek,
    isInitialLoaded,
    zombieNudgeActive,
    classCollisionWarning,
    dismissZombieNudge: () => setDismissedZombieMeetingId(activeMeetingId),
    dismissCollisionWarning: () => setDismissedCollisionKey(collisionKey),
    isOnline: polling.isOnline,
    isSyncing: polling.isSyncing,
    justReconnected: polling.justReconnected,
    lastSyncedAt: polling.lastSyncedAt,
    refreshAll: polling.refreshNow,
    openOverrideModal: () => setOverrideModalOpen(true),
    closeOverrideModal: () => setOverrideModalOpen(false),
    openWalkInModal: () => setWalkInModalOpen(true),
    closeWalkInModal: () => setWalkInModalOpen(false),
  }

  return (
    <ProfessorSyncContext.Provider value={value}>
      {children}
      <ManualOverrideModal isOpen={overrideModalOpen} onClose={() => setOverrideModalOpen(false)} />
      <AddWalkInModal isOpen={walkInModalOpen} onClose={() => setWalkInModalOpen(false)} />
    </ProfessorSyncContext.Provider>
  )
}

export function useProfessorSync() {
  const context = useContext(ProfessorSyncContext)
  if (!context) {
    throw new Error('useProfessorSync must be used within a ProfessorSyncProvider')
  }
  return context
}
