import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BrandMark } from '../../components/common/BrandMark.jsx'
import { ColdStartBanner } from '../../components/common/ColdStartBanner.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { getPublicCabin } from '../../services/api.js'

const STATUS_BADGE_MAP = {
  FREE: 'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
  CLOSING_SOON:
    'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
  IN_CLASS:
    'bg-light-status-in-class-bg text-light-status-in-class-fg dark:bg-dark-status-in-class-bg dark:text-dark-status-in-class-fg',
  IN_MEETING:
    'bg-light-status-in-meeting-bg text-light-status-in-meeting-fg dark:bg-dark-status-in-meeting-bg dark:text-dark-status-in-meeting-fg',
  BUSY: 'bg-light-status-busy-bg text-light-status-busy-fg dark:bg-dark-status-busy-bg dark:text-dark-status-busy-fg',
  ON_LEAVE:
    'bg-light-status-on-leave-bg text-light-status-on-leave-fg dark:bg-dark-status-on-leave-bg dark:text-dark-status-on-leave-fg',
  OFFLINE:
    'bg-light-status-offline-bg text-light-status-offline-fg dark:bg-dark-status-offline-bg dark:text-dark-status-offline-fg',
}

function PublicCabinHeader() {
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
      <span className="shrink-0 whitespace-nowrap rounded-full border border-white/25 bg-black/25 px-2.5 py-1 font-mono text-label-sm text-white">
        Public Door View
      </span>
    </header>
  )
}

/**
 * Unauthenticated zero-install public Cabin Door QR route (/cabin/:profId).
 * Displays only safe public availability with zero student names, roll numbers, or emails.
 */
export function CabinDoorQrPage() {
  const { profId } = useParams()
  const [cabin, setCabin] = useState(null)
  const [errorMsg, setErrorMsg] = useState(null)

  useEffect(() => {
    let active = true
    setErrorMsg(null)
    // Why: Public QR bypasses AuthContext guards so visitors can check cabin status without signing in.
    getPublicCabin(profId, { suppressToast: true })
      .then((data) => {
        if (active) setCabin(data)
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message || 'Cabin page not found.')
      })
    return () => {
      active = false
    }
  }, [profId])

  const badgeClass = STATUS_BADGE_MAP[cabin?.live_status] || STATUS_BADGE_MAP.OFFLINE

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <PublicCabinHeader />
      <ColdStartBanner stickyTopClass="top-14" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-10">
        {errorMsg ? (
          <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
            <p className="font-title text-title-sm">{errorMsg}</p>
          </section>
        ) : !cabin ? (
          <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 text-center dark:border-dark-border-subtle dark:bg-dark-surface">
            <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
              Loading public cabin status...
            </p>
          </section>
        ) : (
          <section className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-headline text-headline-md truncate">{cabin.full_name}</h1>
                <p className="font-mono text-mono-code mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
                  {cabin.cabin_number}
                </p>
                <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
                  {cabin.department}
                </p>
              </div>
              <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 font-label text-label-sm ${badgeClass}`}>
                {cabin.live_status}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
              <div>
                <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Waiting</p>
                <p className="font-mono text-headline-md tabular-nums">{cabin.waiting_count}</p>
              </div>
              <div>
                <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Est. Wait</p>
                <p className="font-mono text-headline-md tabular-nums">{cabin.estimated_wait_mins}m</p>
              </div>
            </div>
            <p className="font-body text-body-sm border-t border-light-border-subtle pt-3 text-light-text-secondary dark:border-dark-border-subtle dark:text-dark-text-secondary">
              {cabin.privacy_note}
            </p>
          </section>
        )}

        <Link
          to="/login"
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
        >
          Sign In to Join Queue
        </Link>
      </main>
      <ToastViewport />
    </div>
  )
}
