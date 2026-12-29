import { useState } from 'react'
import { AdminAuditLogCard } from '../../components/admin/AdminAuditLogCard.jsx'
import { AdminMockScenarioPanel } from '../../components/admin/AdminMockScenarioPanel.jsx'
import { EmergencyOverridesSection } from '../../components/admin/EmergencyOverridesSection.jsx'
import { OverrideConfirmModal } from '../../components/admin/OverrideConfirmModal.jsx'
import { PendingApprovalsSection } from '../../components/admin/PendingApprovalsSection.jsx'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { useAdminSync } from '../../context/AdminSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import {
  adminMarkLeave,
  adminResetQueue,
  approveFaculty,
  rejectFaculty,
} from '../../services/api.js'

function buildConfirmConfig(pendingOverride) {
  if (!pendingOverride) return null
  const { type, prof } = pendingOverride
  if (type === 'leave') {
    return {
      title: 'Mark Professor On Leave',
      targetLabel: `${prof.full_name} (${prof.cabin_number || 'TBD'})`,
      impactNotice:
        "Sets status to ON_LEAVE for the rest of the day, cancels today's booked slots, drains the active queue, and notifies affected students.",
      confirmLabel: 'Confirm Leave',
      defaultReason: 'Sudden sick leave reported to department',
    }
  }
  return {
    title: 'Force Clear Stuck Queue',
    targetLabel: `${prof.full_name} (${prof.cabin_number || 'TBD'})`,
    impactNotice:
      'Closes any stuck or zombie session, clears active queue entries, restores status to Free, and alerts waiting students.',
    confirmLabel: 'Confirm Reset',
    defaultReason: 'Force-cleared frozen session / lost device',
  }
}

function useApprovalHandlers(runWithLock, refreshAll, showToast) {
  const handleApprove = async (prof) => {
    // Why: Double-tap submit lock avoids duplicate approval audit logs on slow connections.
    await runWithLock(`approve-${prof.id}`, async () => {
      try {
        await approveFaculty(prof.id)
        showToast(`${prof.full_name} approved for live office hours.`, 'success')
        await refreshAll()
      } catch { /* Central toast handled by ToastContext. */ }
    })
  }

  const handleReject = async (prof) => {
    await runWithLock(`reject-${prof.id}`, async () => {
      try {
        await rejectFaculty(prof.id)
        showToast(`${prof.full_name} rejected.`, 'info')
        await refreshAll()
      } catch { /* Central toast handled by ToastContext. */ }
    })
  }

  return { handleApprove, handleReject }
}

/**
 * Screen AD1 — Department Admin Faculty Approvals, Emergency Overrides & Audit Log.
 */
export function AdminOverridesPage() {
  const {
    pendingFaculty,
    professors,
    adminLogs,
    isOnline,
    justReconnected,
    refreshAll,
  } = useAdminSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const [pendingOverride, setPendingOverride] = useState(null)
  const { handleApprove, handleReject } = useApprovalHandlers(runWithLock, refreshAll, showToast)

  const confirmConfig = buildConfirmConfig(pendingOverride)
  const modalLockKey = pendingOverride ? `${pendingOverride.type}-${pendingOverride.prof.id}` : 'override'

  const handleConfirmOverride = async (reason) => {
    if (!pendingOverride) return
    const { type, prof } = pendingOverride
    await runWithLock(modalLockKey, async () => {
      try {
        if (type === 'leave') {
          await adminMarkLeave(prof.id, { reason, duration: 'END_OF_DAY' })
          showToast(`${prof.full_name} marked On Leave. Students notified.`, 'warning')
        } else {
          await adminResetQueue(prof.id, { reason })
          showToast(`Queue and session reset for ${prof.full_name}.`, 'success')
        }
        setPendingOverride(null)
        await refreshAll()
      } catch { /* Central toast handled by ToastContext. */ }
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} trailingLabel="Admin" />
      <section className="flex items-center justify-between gap-2">
        <h1 className="font-title truncate text-base font-semibold text-light-text-primary dark:text-dark-text-primary">
          CSE Department Admin
        </h1>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-light-accent-warm-subtle px-2.5 py-1 font-label text-label-sm text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
          {pendingFaculty.length} Pending Approvals
        </span>
      </section>
      <PendingApprovalsSection
        pendingFaculty={pendingFaculty}
        isActionPending={isActionPending}
        onApprove={(prof) => void handleApprove(prof)}
        onReject={(prof) => void handleReject(prof)}
      />
      <EmergencyOverridesSection
        professors={professors}
        onMarkLeave={(prof) => setPendingOverride({ type: 'leave', prof })}
        onResetQueue={(prof) => setPendingOverride({ type: 'reset', prof })}
      />
      <AdminAuditLogCard adminLogs={adminLogs} />
      <AdminMockScenarioPanel onRefresh={refreshAll} />
      <OverrideConfirmModal
        isOpen={Boolean(confirmConfig)}
        title={confirmConfig?.title || ''}
        targetLabel={confirmConfig?.targetLabel || ''}
        impactNotice={confirmConfig?.impactNotice || ''}
        confirmLabel={confirmConfig?.confirmLabel || 'Confirm'}
        defaultReason={confirmConfig?.defaultReason || ''}
        isSubmitting={isActionPending(modalLockKey)}
        onCancel={() => setPendingOverride(null)}
        onConfirm={(reason) => void handleConfirmOverride(reason)}
      />
    </div>
  )
}
