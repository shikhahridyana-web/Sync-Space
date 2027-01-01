import { FlaskConical, Moon, RefreshCw, ShieldCheck, Sun } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BrandMark } from '../../components/common/BrandMark.jsx'
import { ColdStartBanner } from '../../components/common/ColdStartBanner.jsx'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { GuardrailNotice } from '../../components/common/GuardrailNotice.jsx'
import { StatusPill } from '../../components/common/StatusPill.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import { useLivePolling } from '../../hooks/useLivePolling.js'
import { USE_MOCK, getPublicCabin } from '../../services/api.js'
import { mockToggleCabinAfterHours } from '../../services/mockData.js'
import { formatSyncedAgoLabel } from '../../utils/adminFormatters.js'
import { getHomeRouteForUser } from '../../utils/roleRouting.js'

const PUBLIC_POLL_INTERVAL_MS = 10000

function PublicCabinHeader() {
  const { isDark, toggleTheme } = useTheme()
  return (
    <header
      className="sticky top-0 z-40 flex h-14 items-center justify-between gap-2 rounded-b-header-canopy px-4"
      style={{ background: 'linear-gradient(135deg, #073B42 0%, #0F666C 100%)' }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <BrandMark size="sm" />
        <span className="font-brand text-headline-md truncate text-white">
          Sync<span className="text-brand-highlight-sand">Space</span>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="shrink-0 whitespace-nowrap rounded-full border border-white/25 bg-black/25 px-2.5 py-1 font-mono text-label-sm text-white">
          Public Door View
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-highlight-sand"
        >
          {isDark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}
        </button>
      </div>
    </header>
  )
}

function LiveDoorSyncBar({ lastSyncedAt, isSyncing, isOnline, onRefresh }) {
  const [label, setLabel] = useState(() => formatSyncedAgoLabel(lastSyncedAt))
  useEffect(() => {
    setLabel(formatSyncedAgoLabel(lastSyncedAt))
    const tickId = window.setInterval(() => setLabel(formatSyncedAgoLabel(lastSyncedAt)), 5000)
    // Why: Clear relative sync-label timer on unmount to prevent leaked intervals.
    return () => window.clearInterval(tickId)
  }, [lastSyncedAt])

  if (!isOnline) return null
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-light-border-subtle bg-light-status-free-bg px-3 py-2 text-light-status-free-fg dark:border-dark-border-subtle dark:bg-dark-status-free-bg dark:text-dark-status-free-fg">
      <div className="flex min-w-0 items-center gap-2">
        <span className="relative flex h-2 w-2 shrink-0 items-center justify-center" aria-hidden="true">
          <span className="animate-radar-pulse absolute inline-flex h-full w-full rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
        </span>
        <span className="font-label text-label-sm truncate">{label} · Auto 10s</span>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        disabled={isSyncing}
        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-2.5 font-label text-label-sm hover:bg-black/5 disabled:opacity-70 dark:hover:bg-white/10"
      >
        <RefreshCw
          className={`h-3.5 w-3.5 shrink-0 ${isSyncing ? 'animate-[spinLinear_900ms_linear_infinite]' : ''}`}
          strokeWidth={2}
          aria-hidden="true"
        />
        Refresh
      </button>
    </div>
  )
}

function CabinMetricsStrip({ cabin }) {
  // Why: After-hours privacy mask hides live queue counts and schedule estimates outside campus hours.
  if (cabin.is_after_hours) {
    return (
      <div className="rounded-md border border-light-border-subtle bg-light-surface-subtle px-3 py-2.5 dark:border-dark-border-subtle dark:bg-dark-surface-subtle">
        <p className="font-label text-label-sm text-light-text-primary dark:text-dark-text-primary">
          Outside campus hours — live presence hidden
        </p>
        <p className="font-body text-body-sm mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
          Live status resumes automatically during {cabin.campus_hours_label || 'campus working hours'}.
        </p>
      </div>
    )
  }
  const waitUnit = cabin.waiting_count === 1 ? 'student' : 'students'
  return (
    <div className="grid grid-cols-2 divide-x divide-light-border-subtle border-t border-light-border-subtle pt-4 dark:divide-dark-border-subtle dark:border-dark-border-subtle">
      <div className="flex min-w-0 flex-col gap-1 pr-3">
        <span className="font-mono text-label-sm uppercase text-light-text-secondary dark:text-dark-text-secondary">
          Waiting
        </span>
        <span className="font-mono text-headline-md tabular-nums whitespace-nowrap">
          {cabin.waiting_count} {waitUnit}
        </span>
        <span className="font-mono text-mono-code text-light-text-secondary dark:text-dark-text-secondary">
          ~{cabin.estimated_wait_mins}m est.
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-1 pl-4">
        <span className="font-mono text-label-sm uppercase text-light-text-secondary dark:text-dark-text-secondary">
          Next Free
        </span>
        <span className="font-mono text-headline-md tabular-nums truncate text-light-primary dark:text-dark-primary">
          {cabin.next_free_estimate || '—'}
        </span>
      </div>
    </div>
  )
}

function CabinHeroCard({ cabin }) {
  // Why: Force OFFLINE status pill when is_after_hours is true so private schedules never leak.
  const displayStatus = cabin.is_after_hours ? 'OFFLINE' : cabin.live_status
  const displaySubtitle = cabin.is_after_hours ? 'Outside campus hours' : cabin.status_subtitle
  return (
    <section
      aria-label="Faculty cabin status"
      className="flex flex-col gap-4 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="flex flex-col gap-1 min-w-0">
        <span className="font-mono text-mono-code truncate uppercase text-light-primary dark:text-dark-primary">
          Cabin {cabin.cabin_number || 'TBD'} · {cabin.department}
        </span>
        <h1 className="font-headline text-headline-lg truncate">{cabin.full_name}</h1>
        {cabin.designation && (
          <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
            {cabin.designation}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <div>
          <StatusPill status={displayStatus} />
        </div>
        {displaySubtitle && (
          <p className="font-body text-body-sm text-light-text-primary dark:text-dark-text-primary">
            {displaySubtitle}
          </p>
        )}
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Campus hours:{' '}
          <span className="font-mono text-mono-code text-light-text-primary dark:text-dark-text-primary">
            {cabin.campus_hours_label || '08:30 AM – 06:00 PM'}
          </span>
        </p>
      </div>
      <CabinMetricsStrip cabin={cabin} />
    </section>
  )
}

function PublicMockAfterHoursToggle({ profId, isAfterHours, onToggled }) {
  // Why: Strictly gate the after-hours privacy preview toggle behind USE_MOCK === true.
  if (!USE_MOCK) return null
  const handleToggle = () => {
    mockToggleCabinAfterHours(profId)
    void onToggled()
  }
  let buttonLabel = 'Preview After-Hours Privacy Mask (Mock)'
  if (isAfterHours) {
    buttonLabel = 'Preview In-Hours Mode (Mock)'
  }
  return (
    <button
      type="button"
      onClick={handleToggle}
      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-dashed border-light-border-strong bg-light-surface-subtle px-3 font-label text-label-sm text-light-text-secondary hover:bg-light-surface dark:border-dark-border-strong dark:bg-dark-surface-subtle dark:text-dark-text-secondary dark:hover:bg-dark-surface"
    >
      <FlaskConical className="h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={1.75} />
      {buttonLabel}
    </button>
  )
}

function OpenAppCtaCard({ isAuthenticated, user }) {
  const destination = isAuthenticated ? getHomeRouteForUser(user) : '/login'
  const ctaLabel = isAuthenticated ? 'Open SyncSpace App' : 'Open SyncSpace App / Sign In'
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <Link
        to={destination}
        className="inline-flex min-h-[48px] w-full items-center justify-center whitespace-nowrap rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary transition-transform duration-150 hover:bg-light-primary-hover active:scale-[0.97] dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        {ctaLabel}
      </Link>
      <p className="font-body text-body-sm text-center text-light-text-secondary dark:text-dark-text-secondary">
        No app install or login required to check live door status.
      </p>
    </section>
  )
}

function CabinBody({ cabin, errorMsg }) {
  if (errorMsg) {
    return (
      <section className="rounded-lg border border-light-border-subtle bg-light-surface p-5 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
        <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-light-text-secondary dark:text-dark-text-secondary" strokeWidth={1.75} />
        <p className="font-title text-title-sm">{errorMsg}</p>
      </section>
    )
  }
  if (!cabin) {
    return (
      <section className="rounded-lg border border-light-border-subtle bg-light-surface p-5 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Loading public cabin status...
        </p>
      </section>
    )
  }
  return (
    <>
      <CabinHeroCard cabin={cabin} />
      <GuardrailNotice tone="info" title="Privacy Safe View">
        {cabin.privacy_note || 'Live cabin status automatically hides outside campus hours.'}
      </GuardrailNotice>
    </>
  )
}

function usePublicCabinData(profId) {
  const [cabin, setCabin] = useState(null)
  const [errorMsg, setErrorMsg] = useState(null)
  const hasCabinRef = useRef(false)

  useEffect(() => {
    hasCabinRef.current = false
    setCabin(null)
    setErrorMsg(null)
  }, [profId])

  const fetchCabin = useCallback(async () => {
    try {
      // Why: Public QR calls GET /api/public/cabin/{prof_id} with zero auth header and zero login wall.
      const data = await getPublicCabin(profId, { suppressToast: true })
      hasCabinRef.current = true
      setCabin(data)
      setErrorMsg(null)
    } catch (err) {
      if (err?.status === 404 || !hasCabinRef.current) {
        setErrorMsg(err?.message || 'Cabin page not found.')
      }
    }
  }, [profId])

  // Why: Poll every 10s with sendPings=false so public visitors never hit auth-only heartbeat routes,
  // while still getting automatic interval cleanup on unmount and instant 'online' reconnect sync.
  const polling = useLivePolling(fetchCabin, {
    enabled: true,
    intervalMs: PUBLIC_POLL_INTERVAL_MS,
    sendPings: false,
  })

  return { cabin, errorMsg, ...polling }
}

/**
 * Screen S10 — Zero-install unauthenticated public Cabin Door QR view (/cabin/:profId).
 * Auto-refreshes every 10s with unmount cleanup and never redirects logged-out visitors to /login.
 */
export function CabinDoorQrPage() {
  const { profId } = useParams()
  const { isAuthenticated, user } = useAuth()
  const { cabin, errorMsg, isOnline, isSyncing, justReconnected, lastSyncedAt, refreshNow } =
    usePublicCabinData(profId)

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <PublicCabinHeader />
      <ColdStartBanner stickyTopClass="top-14" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-10">
        <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} trailingLabel="Door QR" />
        <LiveDoorSyncBar
          lastSyncedAt={lastSyncedAt}
          isSyncing={isSyncing}
          isOnline={isOnline}
          onRefresh={() => void refreshNow()}
        />
        <CabinBody cabin={cabin} errorMsg={errorMsg} />
        {cabin && (
          <PublicMockAfterHoursToggle
            profId={profId}
            isAfterHours={Boolean(cabin.is_after_hours)}
            onToggled={refreshNow}
          />
        )}
        <OpenAppCtaCard isAuthenticated={isAuthenticated} user={user} />
      </main>
      <ToastViewport />
    </div>
  )
}
