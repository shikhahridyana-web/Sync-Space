import { CheckCircle2, Loader2 } from 'lucide-react'
import { EmptyStateCard } from '../common/EmptyStateCard.jsx'

function PendingFacultyCard({ prof, isActionPending, onApprove, onReject }) {
  const approveKey = `approve-${prof.id}`
  const rejectKey = `reject-${prof.id}`
  const busy = isActionPending(approveKey) || isActionPending(rejectKey)

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="min-w-0">
        <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {prof.full_name}
        </h3>
        <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {prof.email} · Cabin {prof.cabin_number || 'TBD'}
        </p>
        {prof.designation && (
          <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
            {prof.designation} · {prof.department}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onApprove(prof)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary transition-transform duration-150 hover:bg-light-primary-hover active:scale-[0.97] disabled:cursor-wait disabled:opacity-75 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
        >
          {isActionPending(approveKey) && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
          Approve
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onReject(prof)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg transition-transform duration-150 active:scale-[0.97] disabled:cursor-wait disabled:opacity-75 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          {isActionPending(rejectKey) && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
          Reject
        </button>
      </div>
    </article>
  )
}

/**
 * Pending Faculty Verification list (AD1) preventing unverified accounts from going live.
 */
export function PendingApprovalsSection({ pendingFaculty, isActionPending, onApprove, onReject }) {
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
            onApprove={onApprove}
            onReject={onReject}
          />
        ))
      )}
    </section>
  )
}
