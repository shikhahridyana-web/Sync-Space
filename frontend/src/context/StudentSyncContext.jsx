import { createContext, useCallback, useContext, useState } from 'react'
import { JoinQueueModal } from '../components/modals/JoinQueueModal.jsx'
import { UrgentCallInModal } from '../components/modals/UrgentCallInModal.jsx'
import { useLivePolling } from '../hooks/useLivePolling.js'
import { getFacultyList, getMyQueues } from '../services/api.js'
import { useAuth } from './AuthContext.jsx'
import { useToast } from './ToastContext.jsx'

const StudentSyncContext = createContext(null)

const EMPTY_QUEUES = {
  active_entries: [],
  paused_entries: [],
  active_count: 0,
  max_active_queues: 2,
  urgent_call: null,
  active_session: null,
  cooldown_until: null,
  server_time_utc: null,
}

function useStudentSnapshot(isStudent) {
  const [myQueues, setMyQueues] = useState(EMPTY_QUEUES)
  const [facultyList, setFacultyList] = useState([])
  const [isInitialLoaded, setIsInitialLoaded] = useState(false)

  const fetchStudentSnapshot = useCallback(async () => {
    const [queuesRes, facultyRes] = await Promise.all([
      getMyQueues({ suppressToast: true }),
      getFacultyList({}, { suppressToast: true }),
    ])
    setMyQueues(queuesRes)
    setFacultyList(Array.isArray(facultyRes.faculty) ? facultyRes.faculty : [])
    setIsInitialLoaded(true)
  }, [])

  const polling = useLivePolling(fetchStudentSnapshot, {
    enabled: isStudent,
    intervalMs: 5000,
    sendPings: isStudent,
  })

  return { myQueues, facultyList, isInitialLoaded, polling }
}

function useJoinModalState(refreshNow, showToast) {
  const [joinModalProf, setJoinModalProf] = useState(null)
  const openJoinModal = useCallback((prof) => setJoinModalProf(prof), [])
  const closeJoinModal = useCallback(() => setJoinModalProf(null), [])

  const handleJoined = useCallback(
    (response) => {
      setJoinModalProf(null)
      if (response?.was_duplicate_ignored) {
        showToast('You already have an active ticket in this queue.', 'info')
      } else {
        showToast(`Joined ${response?.entry?.professor_name || 'faculty'} queue.`, 'success')
      }
      void refreshNow()
    },
    [showToast, refreshNow],
  )

  return { joinModalProf, openJoinModal, closeJoinModal, handleJoined }
}

/**
 * Single 5s polling owner and global modal host across all /student/* routes.
 * Ensures corridor Wi-Fi reconnect re-sync and Urgent Call-In pop-ups work on every student screen.
 */
export function StudentSyncProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const { showToast } = useToast()
  const isStudent = isAuthenticated && user?.role === 'STUDENT'
  const [stepTwoState, setStepTwoState] = useState(null)

  const { myQueues, facultyList, isInitialLoaded, polling } = useStudentSnapshot(isStudent)
  const { joinModalProf, openJoinModal, closeJoinModal, handleJoined } = useJoinModalState(
    polling.refreshNow,
    showToast,
  )

  const otherWaitingCount = myQueues.active_entries.filter(
    (entry) => entry.status === 'WAITING' && entry.id !== myQueues.urgent_call?.id,
  ).length

  const value = {
    myQueues, facultyList, isInitialLoaded,
    isOnline: polling.isOnline, isSyncing: polling.isSyncing,
    justReconnected: polling.justReconnected, lastSyncedAt: polling.lastSyncedAt,
    refreshAll: polling.refreshNow, openJoinModal, closeJoinModal,
  }

  return (
    <StudentSyncContext.Provider value={value}>
      {children}
      <JoinQueueModal professor={joinModalProf} onClose={closeJoinModal} onJoined={handleJoined} />
      <UrgentCallInModal
        urgentCall={myQueues.urgent_call}
        stepTwoState={stepTwoState}
        otherWaitingCount={otherWaitingCount}
        onAccepted={(entry, autoPausedCount) => setStepTwoState({ entry, autoPausedCount })}
        onCleared={() => setStepTwoState(null)}
        onRefresh={polling.refreshNow}
      />
    </StudentSyncContext.Provider>
  )
}

export function useStudentSync() {
  const context = useContext(StudentSyncContext)
  if (!context) {
    throw new Error('useStudentSync must be used within a StudentSyncProvider')
  }
  return context
}
