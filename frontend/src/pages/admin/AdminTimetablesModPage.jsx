import { useState } from 'react'
import { AdminMockScenarioPanel } from '../../components/admin/AdminMockScenarioPanel.jsx'
import { BulkTimetableCard } from '../../components/admin/BulkTimetableCard.jsx'
import { FlaggedStudentsSection } from '../../components/admin/FlaggedStudentsSection.jsx'
import { OverrideConfirmModal } from '../../components/admin/OverrideConfirmModal.jsx'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { useAdminSync } from '../../context/AdminSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { banStudent, unbanStudent } from '../../services/api.js'

function useModerationHandlers(runWithLock, refreshAll, showToast) {
  const [banTarget, setBanTarget] = useState(null)

  const handleConfirmBan = async (reason) => {
    if (!banTarget) return
    const { student, durationHours } = banTarget
    // Why: Double-tap submit lock prevents duplicate ban audit entries and notifications.
    await runWithLock(`ban-${student.id}`, async () => {
      try {
        await banStudent(student.id, { duration_hours: durationHours, reason })
        showToast(`${student.full_name} restricted for ${durationHours}h.`, 'warning')
        setBanTarget(null)
        await refreshAll()
      } catch { /* Central toast handled by ToastContext. */ }
    })
  }

  const handleLiftRestriction = async (student) => {
    // Why: Double-tap submit lock avoids duplicate unban audit log entries on slow networks.
    await runWithLock(`unban-${student.id}`, async () => {
      try {
        await unbanStudent(student.id)
        showToast(`Restriction and cooldown cleared for ${student.full_name}.`, 'success')
        await refreshAll()
      } catch { /* Central toast handled by ToastContext. */ }
    })
  }

  return { banTarget, setBanTarget, handleConfirmBan, handleLiftRestriction }
}

function ModerationSection({ isLoaded, flaggedStudents, isActionPending, onRequestBan, onLiftRestriction }) {
  if (!isLoaded) {
    return (
      <section className="rounded-lg border border-light-border-subtle bg-light-surface p-5 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Loading flagged student accounts...
        </p>
      </section>
    )
  }
  return (
    <FlaggedStudentsSection
      flaggedStudents={flaggedStudents}
      isActionPending={isActionPending}
      onRequestBan={onRequestBan}
      onLiftRestriction={onLiftRestriction}
    />
  )
}

/**
 * Screen AD2 — Bulk Semester Timetable Upload/Editor & Student Abuse Moderation.
 */
export function AdminTimetablesModPage() {
  const { flaggedStudents, isLoaded, isOnline, justReconnected, refreshAll } = useAdminSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
  const { banTarget, setBanTarget, handleConfirmBan, handleLiftRestriction } = useModerationHandlers(
    runWithLock,
    refreshAll,
    showToast,
  )

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} trailingLabel="Moderation" />
      <BulkTimetableCard isActionPending={isActionPending} runWithLock={runWithLock} onPublished={refreshAll} showToast={showToast} />
      <ModerationSection
        isLoaded={isLoaded}
        flaggedStudents={flaggedStudents}
        isActionPending={isActionPending}
        onRequestBan={(student, durationHours) => setBanTarget({ student, durationHours })}
        onLiftRestriction={(student) => void handleLiftRestriction(student)}
      />
      <AdminMockScenarioPanel onRefresh={refreshAll} />
      {/* Why: Wrap temporary student bans in explicit confirmation + audit reason before draining active queues. */}
      <OverrideConfirmModal
        isOpen={Boolean(banTarget)}
        title="Apply Temporary Ban"
        targetLabel={banTarget ? `${banTarget.student.full_name} (${banTarget.durationHours}h)` : ''}
        impactNotice="Drains the student's active queue spots immediately, blocks new joins/bookings until expiry, and logs this action."
        confirmLabel="Confirm Ban"
        defaultReason="Repeated join/cancel queue spam"
        isSubmitting={banTarget ? isActionPending(`ban-${banTarget.student.id}`) : false}
        onCancel={() => setBanTarget(null)}
        onConfirm={(reason) => void handleConfirmBan(reason)}
      />
    </div>
  )
}
