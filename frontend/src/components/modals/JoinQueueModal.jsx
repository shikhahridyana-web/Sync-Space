import { X } from 'lucide-react'
import { JoinQueueForm } from '../queue/JoinQueueForm.jsx'

/**
 * Scrollable blur-free Join Queue Modal (S3) launched directly from faculty cards.
 */
export function JoinQueueModal({ professor, onClose, onJoined }) {
  if (!professor) return null

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex max-w-md items-end justify-center bg-[#0C1719]/60 p-3 pb-4 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-queue-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-lg border border-light-border-subtle bg-light-canvas dark:border-dark-border-subtle dark:bg-dark-canvas"
        style={{ boxShadow: '0 20px 44px -12px rgba(16, 43, 47, 0.34)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-border-subtle bg-light-surface-chrome px-4 py-3 dark:border-dark-border-subtle dark:bg-dark-surface-chrome">
          <h2
            id="join-queue-modal-title"
            className="font-headline text-headline-md truncate text-light-text-primary dark:text-dark-text-primary"
          >
            Join Live Queue
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close join queue modal"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-light-text-secondary hover:bg-black/5 dark:text-dark-text-secondary dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          <JoinQueueForm professor={professor} onJoined={onJoined} onCancel={onClose} />
        </div>
      </div>
    </div>
  )
}
