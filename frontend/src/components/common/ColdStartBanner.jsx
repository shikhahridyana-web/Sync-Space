import { Loader2 } from 'lucide-react'
import { useToast } from '../../context/ToastContext.jsx'

/**
 * Minimal global cold-start banner shown when live API calls exceed 3000ms.
 * Styled strictly with docs/DESIGN.md Light & Dark closing-soon tokens and scanShimmer bar.
 */
export function ColdStartBanner({ stickyTopClass = 'top-[84px]' }) {
  const { wakingServer } = useToast()

  if (!wakingServer) {
    return null
  }

  return (
    <div className={`sticky ${stickyTopClass} z-30 w-full px-4 pt-2 pb-1`}>
      <div
        role="status"
        aria-live="polite"
        className="relative w-full overflow-hidden rounded-sm border border-light-status-closing-soon-dot/35 bg-light-status-closing-soon-bg px-3.5 py-2 text-light-status-closing-soon-fg dark:border-dark-status-closing-soon-dot/35 dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Loader2
            className="h-4 w-4 shrink-0"
            strokeWidth={1.75}
            style={{ animation: 'spinLinear 900ms linear infinite' }}
            aria-hidden="true"
          />
          <p className="font-label text-label-sm min-w-0 leading-snug">
            Waking up free-tier server (~30–50s on first load)...
          </p>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
        >
          <div
            className="h-full w-full bg-light-status-closing-soon-dot dark:bg-dark-status-closing-soon-dot"
            style={{ animation: 'scanShimmer 1.8s linear infinite' }}
          />
        </div>
      </div>
    </div>
  )
}
