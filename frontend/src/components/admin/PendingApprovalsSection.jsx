import { CheckCircle2, Loader2 } from 'lucide-react'
import { EmptyStateCard } from '../common/EmptyStateCard.jsx'

function ApprovalActionButtons({ prof, busy, activeAction, onApprove, onReject }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => onApprove(prof)}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary transition-transform duration-150 hover:bg-light-primary-hover active:scale-[0.97] disabled:cursor-wait disabled:opacity-75 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        {busy && activeAction === 'approve' && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
        Approve
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onReject(prof)}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg transition-transform duration-150 active:scale-[0.97] disabled:cursor-wait disabled:opacity-75 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
      >
        {busy && activeAction === 'reject' && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
        Reject
      </button>
    </div>
  )
}

function PendingFacultyCard({ prof, isActionPending, activeApproval, onApprove, onReject }) {
  // Why: Lock both Approve and Reject together on the shared per-professor key so conflicting actions never race.
  const busy = isActionPending(`faculty-approval-${prof.id}`)
  const activeAction = activeApproval?.profId === prof.id ? activeApproval.action : null

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="min-w-0">
        <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {prof.full_name}
        </h3>
        {/* Why: Keep Cabin code on its own line so long faculty emails never clip room digits on 375px screens. */}
        <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {prof.email}
        </p>
        <p className="font-mono text-mono-code mt-0.5 text-light-primary dark:text-dark-primary">
          Cabin {prof.cabin_number || 'TBD'}
        </p>
        {prof.designation && (
          <p className="font-body text-body-sm mt-0.5 line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
            {prof.designation} · {prof.department}
          </p>
        )}
      </div>
      <ApprovalActionButtons
        prof={prof}
        busy={busy}
        activeAction={activeAction}
        onApprove={onApprove}
        onReject={onReject}
      />
    </article>
  )
}

/**
 * Pending Faculty Verification list (AD1) preventing unverified accounts from going live.
 */
export function PendingApprovalsSection({
  pendingFaculty,
  isActionPending,
  activeApproval,
  onApprove,
  onReject,
}) {
  return (
    <section aria-label="Pending faculty approvals" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
          Pending Approvals
        </h2>
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
          {pendingFaculty.length} waiting
        </span>
      </div>
      {pendingFaculty.length === 0 ? (
        <EmptyStateCard
          icon={CheckCircle2}
          title="All Faculty Verified"
          message="No pending faculty sign-ups require review right now."
        />
      ) : (
        pendingFaculty.map((prof) => (
          <PendingFacultyCard
            key={prof.id}
            prof={prof}
            isActionPending={isActionPending}
            activeApproval={activeApproval}
            onApprove={onApprove}
            onReject={onReject}
          />
        ))
      )}
    </section>
  )
}
