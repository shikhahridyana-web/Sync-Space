import { Inbox } from 'lucide-react'

/**
 * Clean empty-state card used for filtered searches, empty queues, and bookings.
 */
export function EmptyStateCard({ icon: Icon = Inbox, title, message, actionLabel = null, onAction = null }) {
  return (
    <section className="flex flex-col items-center gap-2 rounded-lg border border-light-border-subtle bg-light-surface px-5 py-7 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-light-surface-subtle text-light-text-secondary dark:bg-dark-surface-subtle dark:text-dark-text-secondary">
        <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h3 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">{title}</h3>
      <p className="font-body text-body-sm max-w-[260px] text-light-text-secondary dark:text-dark-text-secondary">
        {message}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-sm text-light-primary transition-colors hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-surface-subtle"
        >
          {actionLabel}
        </button>
      )}
    </section>
  )
}
