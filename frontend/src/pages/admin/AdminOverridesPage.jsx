import { useState } from 'react'
import { AdminAuditLogCard } from '../../components/admin/AdminAuditLogCard.jsx'
import { AdminMockScenarioPanel } from '../../components/admin/AdminMockScenarioPanel.jsx'
import { EmergencyOverridesSection } from '../../components/admin/EmergencyOverridesSection.jsx'
import { OverrideConfirmModal } from '../../components/admin/OverrideConfirmModal.jsx'
import { PendingApprovalsSection } from '../../components/admin/PendingApprovalsSection.jsx'
import { ResetDemoCard } from '../../components/admin/ResetDemoCard.jsx'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { useAdminSync } from '../../context/AdminSyncContext.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import {
  adminMarkLeave,
  adminResetQueue,
  approveFaculty,
  rejectFaculty,
} from '../../services/api.js'
import { getDepartmentShortCode } from '../../utils/studentFormatters.js'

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
  const [activeApproval, setActiveApproval] = useState(null)

  const submitDecision = async (prof, action, requestFn, message, variant) => {
    // Why: Use one shared lock per professor so rapid Approve + Reject taps never race in the same frame.
    await runWithLock(`faculty-approval-${prof.id}`, async () => {
      setActiveApproval({ profId: prof.id, action })
      try {
        await requestFn(prof.id)
        showToast(message, variant)
        await refreshAll()
      } catch {
        // Central toast handled by ToastContext.
      } finally {
        setActiveApproval(null)
      }
    })
  }

  return {
    activeApproval,
    handleApprove: (prof) =>
      submitDecision(prof, 'approve', approveFaculty, `${prof.full_name} approved for live office hours.`, 'success'),
    handleReject: (prof) => submitDecision(prof, 'reject', rejectFaculty, `${prof.full_name} rejected.`, 'info'),
  }
}

function useOverrideModalState(runWithLock, refreshAll, showToast) {
  const [pendingOverride, setPendingOverride] = useState(null)
  const confirmConfig = buildConfirmConfig(pendingOverride)
  const modalLockKey = pendingOverride ? `${pendingOverride.type}-${pendingOverride.prof.id}` : 'override'

  const handleConfirmOverride = async (reason) => {
    if (!pendingOverride) return
    const { type, prof } = pendingOverride
    // Why: Require confirmation modal + lock so destructive leave/reset overrides never execute twice.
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

  return { pendingOverride, setPendingOverride, confirmConfig, modalLockKey, handleConfirmOverride }
}

function OverridesPageHeader({ department, pendingCount }) {
  const dept = getDepartmentShortCode(department || 'CSE')
  return (
    <section className="flex items-center justify-between gap-2">
      <h1 className="font-headline text-headline-md truncate text-light-text-primary dark:text-dark-text-primary">
        {dept} Department Admin
      </h1>
      {/* Why: Keep badge label concise so 'CSE Department Admin' never truncates beside it at 375px. */}
      <span className="shrink-0 whitespace-nowrap rounded-full bg-light-accent-warm-subtle px-2.5 py-1 font-label text-label-sm text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
        {pendingCount} Pending
      </span>
    </section>
  )
}

function OverridesContent({ isLoaded, pendingFaculty, professors, adminLogs, isActionPending, activeApproval, onApprove, onReject, onMarkLeave, onResetQueue }) {
  if (!isLoaded) {
    return (
      <section className="rounded-lg border border-light-border-subtle bg-light-surface p-5 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Loading department overview...
        </p>
      </section>
    )
  }
  return (
    <>
      <PendingApprovalsSection
        pendingFaculty={pendingFaculty}
        isActionPending={isActionPending}
        activeApproval={activeApproval}
        onApprove={onApprove}
        onReject={onReject}
      />
      <EmergencyOverridesSection professors={professors} onMarkLeave={onMarkLeave} onResetQueue={onResetQueue} />
      <AdminAuditLogCard adminLogs={adminLogs} />
    </>
  )
}

function AdminConfirmModalHost({ confirmConfig, isSubmitting, onCancel, onConfirm }) {
  // Why: Isolates modal fallback props so AdminOverridesPage stays focused and under 40 lines.
  return (
    <OverrideConfirmModal
      isOpen={Boolean(confirmConfig)}
      title={confirmConfig?.title || ''}
      targetLabel={confirmConfig?.targetLabel || ''}
      impactNotice={confirmConfig?.impactNotice || ''}
      confirmLabel={confirmConfig?.confirmLabel || 'Confirm'}
      defaultReason={confirmConfig?.defaultReason || ''}
      isSubmitting={isSubmitting}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

/**
 * Screen AD1 — Department Admin Faculty Approvals, Emergency Overrides & Audit Log.
 */
export function AdminOverridesPage() {
  const { user } = useAuth()
  const { pendingFaculty, professors, adminLogs, isLoaded, isOnline, justReconnected, refreshAll } = useAdminSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const { activeApproval, handleApprove, handleReject } = useApprovalHandlers(runWithLock, refreshAll, showToast)
  const { setPendingOverride, confirmConfig, modalLockKey, handleConfirmOverride } =
    useOverrideModalState(runWithLock, refreshAll, showToast)

  // Why: Keeps this page strictly as composition sharing one live AdminSync state and submit lock.
  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} trailingLabel="Admin" />
      <OverridesPageHeader department={user?.department} pendingCount={pendingFaculty.length} />
      <OverridesContent
        isLoaded={isLoaded}
        pendingFaculty={pendingFaculty}
        professors={professors}
        adminLogs={adminLogs}
        isActionPending={isActionPending}
        activeApproval={activeApproval}
        onApprove={(prof) => void handleApprove(prof)}
        onReject={(prof) => void handleReject(prof)}
        onMarkLeave={(prof) => setPendingOverride({ type: 'leave', prof })}
        onResetQueue={(prof) => setPendingOverride({ type: 'reset', prof })}
      />
      <AdminMockScenarioPanel onRefresh={refreshAll} />
      <ResetDemoCard />
      <AdminConfirmModalHost
        confirmConfig={confirmConfig}
        isSubmitting={isActionPending(modalLockKey)}
        onCancel={() => setPendingOverride(null)}
        onConfirm={(reason) => void handleConfirmOverride(reason)}
      />
    </div>
  )
}
