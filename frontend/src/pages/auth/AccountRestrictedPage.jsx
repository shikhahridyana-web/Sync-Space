import { LogOut, ShieldAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { BrandMark } from '../../components/common/BrandMark.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { getHomeRouteForUser } from '../../utils/roleRouting.js'

function GateBrandHeader() {
  return (
    <header className="flex items-center justify-center gap-2.5">
      <BrandMark size="md" />
      <span className="font-brand text-brand-wordmark tracking-tight">
        Sync<span className="text-light-primary dark:text-dark-primary">Space</span>
      </span>
    </header>
  )
}

function RestrictionNoticeCard({ banReason, banExpiry }) {
  return (
    <main className="rounded-lg border border-l-4 border-light-border-subtle border-l-light-accent-warm bg-light-surface p-5 text-center dark:border-dark-border-subtle dark:border-l-dark-accent-warm dark:bg-dark-surface">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-light-accent-warm-subtle text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
        <ShieldAlert className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <h1 className="font-headline text-headline-md">Queue Access Temporarily Restricted</h1>
      <p className="font-body text-body-sm mt-2 text-light-text-secondary dark:text-dark-text-secondary">
        {banReason || 'Repeated missed turns or rapid queue spam triggered a fairness cooldown.'}
      </p>
      <p className="font-mono text-mono-code mt-3 border-t border-light-border-subtle pt-3 text-light-accent-warm-fg dark:border-dark-border-subtle dark:text-dark-accent-warm-fg">
        {banExpiry}
      </p>
    </main>
  )
}

/**
 * Lightweight A4 restriction screen showing ban reason and expiry timestamp.
 */
export function AccountRestrictedPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const banExpiry = user?.banned_until ? new Date(user.banned_until).toUTCString() : 'Not currently restricted'

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between gap-4 bg-light-canvas px-4 py-6 text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <GateBrandHeader />
      <RestrictionNoticeCard banReason={user?.ban_reason} banExpiry={banExpiry} />
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => navigate(getHomeRouteForUser(user))}
          className="min-h-[44px] w-full rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
        >
          Back to Dashboard
        </button>
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-light-border-strong bg-light-surface px-4 font-label text-label-lg text-light-destructive dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-accent-warm-fg"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} />
          Sign Out
        </button>
      </div>
      <ToastViewport />
    </div>
  )
}
