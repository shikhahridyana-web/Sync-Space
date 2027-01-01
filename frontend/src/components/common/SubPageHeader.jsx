import { ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

/**
 * Locked 52px sticky sub-page header matching Google Stitch S3, S4, and S7.
 */
export function SubPageHeader({ title, fallbackPath = '/student', onBack = null, trailing = null }) {
  const navigate = useNavigate()

  const handleBack = () => {
    if (onBack) {
      onBack()
      return
    }
    if (window.history.length > 1) {
      navigate(-1)
      return
    }
    navigate(fallbackPath, { replace: true })
  }

  return (
    <header className="sticky top-0 z-40 flex h-[52px] items-center justify-between gap-2 border-b border-light-border-subtle bg-light-surface-chrome px-2 dark:border-dark-border-subtle dark:bg-dark-surface-chrome">
      <button
        type="button"
        onClick={handleBack}
        aria-label="Go back"
        className="group inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-light-text-primary transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:text-dark-text-primary dark:hover:bg-white/10 dark:focus-visible:ring-dark-primary"
      >
        <ArrowLeft
          className="h-5 w-5 transition-transform duration-150 group-hover:-translate-x-0.5"
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>
      <h1 className="font-title min-w-0 flex-1 truncate text-center text-[16px] font-semibold text-light-text-primary dark:text-dark-text-primary">
        {title}
      </h1>
      <div className="flex min-w-[44px] shrink-0 items-center justify-end pr-1">
        {trailing}
      </div>
    </header>
  )
}
