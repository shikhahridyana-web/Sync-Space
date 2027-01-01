import { createContext, useCallback, useContext, useState } from 'react'
import { useLivePolling } from '../hooks/useLivePolling.js'
import {
  getAdminOverview,
  getAdminSettings,
  getFlaggedStudents,
} from '../services/api.js'

const AdminSyncContext = createContext(null)

/**
 * Shared live state provider for Department Admin routes (/admin, /admin/moderation, /admin/settings).
 * Polls overview, flagged students, and guardrails every 5s with Wi-Fi reconnect recovery.
 */
export function AdminSyncProvider({ children }) {
  const [overview, setOverview] = useState({
    pending_faculty: [],
    faculty: [],
    recent_logs: [],
  })
  const [flaggedStudents, setFlaggedStudents] = useState([])
  const [settings, setSettings] = useState(null)
  const [isLoaded, setIsLoaded] = useState(false)

  const fetchAll = useCallback(async () => {
    const [overviewRes, flaggedRes, settingsRes] = await Promise.all([
      getAdminOverview({ suppressToast: true }),
      getFlaggedStudents({ suppressToast: true }),
      getAdminSettings({ suppressToast: true }),
    ])
    // Why: Read backend snake_case response keys verbatim (faculty, recent_logs, students,
    // and top-level DepartmentSettingsResponse with no .settings wrapper).
    setOverview({
      pending_faculty: overviewRes.pending_faculty || [],
      faculty: overviewRes.faculty || [],
      recent_logs: overviewRes.recent_logs || [],
    })
    setFlaggedStudents(flaggedRes.students || [])
    setSettings(settingsRes || null)
    setIsLoaded(true)
  }, [])

  // Why: Reuse useLivePolling so 5s polling cleans up on unmount and re-syncs immediately on 'online' reconnect.
  const sync = useLivePolling(fetchAll, { enabled: true, intervalMs: 5000, sendPings: true })

  const value = {
    pendingFaculty: overview.pending_faculty,
    professors: overview.faculty,
    adminLogs: overview.recent_logs,
    flaggedStudents,
    settings,
    setSettingsLocal: setSettings,
    isLoaded,
    ...sync,
    refreshAll: sync.refreshNow,
  }

  return <AdminSyncContext.Provider value={value}>{children}</AdminSyncContext.Provider>
}

export function useAdminSync() {
  const context = useContext(AdminSyncContext)
  if (!context) {
    throw new Error('useAdminSync must be used within an AdminSyncProvider')
  }
  return context
}
