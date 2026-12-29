import { useState } from 'react'
import { CheckCircle2, Clock, Moon, ShieldCheck, Sun } from 'lucide-react'
import { ColdStartBanner } from './components/common/ColdStartBanner.jsx'
import { ToastViewport } from './components/common/ToastViewport.jsx'
import { useTheme } from './context/ThemeContext.jsx'
import { useToast } from './context/ToastContext.jsx'
import { useSubmitLock } from './hooks/useSubmitLock.js'
import {
  USE_MOCK,
  acceptCall,
  demoLogin,
  getPublicCabin,
  joinQueue,
  setStoredToken,
} from './services/api.js'

// All 7 canonical docs/API_SPEC.md live_status enum values; only FREE and CLOSING_SOON animate.
const STATUS_PILLS = [
  {
    enumKey: 'FREE',
    label: 'FREE',
    pillClass:
      'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
    dotClass: 'bg-light-status-free-dot dark:bg-dark-status-free-dot',
    pulseClass: 'animate-live-breathe',
  },
  {
    enumKey: 'CLOSING_SOON',
    label: 'CLOSING_SOON',
    pillClass:
      'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
    dotClass: 'bg-light-status-closing-soon-dot dark:bg-dark-status-closing-soon-dot animate-closing-heartbeat',
    pulseClass: null,
  },
  {
    enumKey: 'IN_CLASS',
    label: 'IN_CLASS',
    pillClass:
      'bg-light-status-in-class-bg text-light-status-in-class-fg dark:bg-dark-status-in-class-bg dark:text-dark-status-in-class-fg',
    dotClass: 'bg-light-status-in-class-dot dark:bg-dark-status-in-class-dot',
    pulseClass: null,
  },
  {
    enumKey: 'IN_MEETING',
    label: 'IN_MEETING',
    pillClass:
      'bg-light-status-in-meeting-bg text-light-status-in-meeting-fg dark:bg-dark-status-in-meeting-bg dark:text-dark-status-in-meeting-fg',
    dotClass: 'bg-light-status-in-meeting-dot dark:bg-dark-status-in-meeting-dot',
    pulseClass: null,
  },
  {
    enumKey: 'BUSY',
    label: 'BUSY',
    pillClass:
      'bg-light-status-busy-bg text-light-status-busy-fg dark:bg-dark-status-busy-bg dark:text-dark-status-busy-fg',
    dotClass: 'bg-light-status-busy-dot dark:bg-dark-status-busy-dot',
    pulseClass: null,
  },
  {
    enumKey: 'ON_LEAVE',
    label: 'ON_LEAVE',
    pillClass:
      'bg-light-status-on-leave-bg text-light-status-on-leave-fg dark:bg-dark-status-on-leave-bg dark:text-dark-status-on-leave-fg',
    dotClass: 'bg-light-status-on-leave-dot dark:bg-dark-status-on-leave-dot',
    pulseClass: null,
  },
  {
    enumKey: 'OFFLINE',
    label: 'OFFLINE',
    pillClass:
      'bg-light-status-offline-bg text-light-status-offline-fg dark:bg-dark-status-offline-bg dark:text-dark-status-offline-fg',
    dotClass: 'bg-light-status-offline-dot dark:bg-dark-status-offline-dot',
    pulseClass: null,
  },
]

const COLOR_SWATCHES = [
  { name: 'Canvas', token: 'canvas', swatchClass: 'bg-light-canvas dark:bg-dark-canvas' },
  { name: 'Surface', token: 'surface', swatchClass: 'bg-light-surface dark:bg-dark-surface' },
  { name: 'Primary', token: 'primary', swatchClass: 'bg-light-primary dark:bg-dark-primary' },
  { name: 'Warm', token: 'accent-warm', swatchClass: 'bg-light-accent-warm dark:bg-dark-accent-warm' },
  { name: 'Destructive', token: 'destructive', swatchClass: 'bg-light-destructive dark:bg-dark-destructive' },
]

function SyncSpaceDoorMark() {
  return (
    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-logo-tile bg-logo-tile-ivory">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="5"
          y="4"
          width="14"
          height="16"
          fill="#D3ECEA"
          stroke="#0F666C"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M5 20V4l8 2.75V20H5Z"
          fill="#F5FAF8"
          stroke="#0F666C"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M2.5 20h19" stroke="#0F666C" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="19" cy="4.25" r="2.75" fill="#E8623A" className="animate-spark-breathe" />
      </svg>
    </div>
  )
}

function HeroHeader() {
  return (
    <header className="syncspace-hero-canopy sticky top-0 z-40 flex h-[84px] items-center justify-between overflow-hidden rounded-b-header-canopy px-4">
      <div className="syncspace-hero-sheen pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative flex min-w-0 items-center gap-3">
        <SyncSpaceDoorMark />
        <div className="min-w-0">
          <h1 className="font-brand text-brand-wordmark truncate leading-none tracking-[-0.66px]">
            <span className="text-white">Sync</span>
            <span className="text-brand-highlight-sand">Space</span>
          </h1>
          <p className="font-body text-body-sm mt-0.5 truncate text-white/80">
            Step A4 API Client Shell
          </p>
        </div>
      </div>
      <span className="relative shrink-0 whitespace-nowrap rounded-full border border-white/25 bg-black/25 px-2.5 py-1 font-mono text-mono-code text-white">
        {USE_MOCK ? 'Mock ON' : 'Live API'}
      </span>
    </header>
  )
}

function ThemeToggleButton({ label, active, icon: Icon, onClick }) {
  const activeClass =
    'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary border-[1.5px] border-transparent'
  const inactiveClass =
    'bg-light-accent-warm-subtle text-light-accent-warm-fg border-[1.5px] border-light-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg dark:border-dark-accent-warm font-semibold'

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2.5 font-label text-label-lg transition-transform duration-150 active:scale-[0.97] ${
        active ? activeClass : inactiveClass
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      {label}
    </button>
  )
}

function ThemeToggleCard() {
  const { isDark, setTheme } = useTheme()

  return (
    <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-headline text-headline-md truncate text-light-text-primary dark:text-dark-text-primary">
            Theme Polarity
          </h2>
          <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
            Dual-option high-contrast switcher
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-light-primary-subtle px-2.5 py-1 font-mono text-mono-code text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
          {isDark ? '.dark' : 'light'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Theme mode">
        <ThemeToggleButton label="Light" active={!isDark} icon={Sun} onClick={() => setTheme('light')} />
        <ThemeToggleButton label="Dark" active={isDark} icon={Moon} onClick={() => setTheme('dark')} />
      </div>
    </section>
  )
}

function TokenSwatchesCard() {
  return (
    <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <h2 className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">
        Palette Tokens
      </h2>
      <p className="font-body text-body-sm mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
        Canonical Aegean Tide values from docs/DESIGN.md
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2.5">
        {COLOR_SWATCHES.map((swatch) => (
          <div key={swatch.token} className="min-w-0 text-center">
            <div
              className={`h-10 w-full rounded-sm border border-light-border-strong dark:border-dark-border-strong ${swatch.swatchClass}`}
            />
            <p className="font-label text-label-sm mt-1.5 text-light-text-primary dark:text-dark-text-primary">
              {swatch.name}
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}

function StatusPillsCard() {
  return (
    <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <h2 className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">
        7-State Status Pills
      </h2>
      <p className="font-body text-body-sm mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
        Only FREE and CLOSING_SOON animate
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {STATUS_PILLS.map((status) => (
          <span
            key={status.enumKey}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 font-label text-label-sm ${status.pillClass}`}
          >
            <span className="relative flex h-2 w-2 shrink-0 items-center justify-center">
              {status.pulseClass && (
                <span
                  className={`absolute inline-flex h-full w-full rounded-full ${status.dotClass} ${status.pulseClass}`}
                />
              )}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${status.dotClass}`} />
            </span>
            {status.label}
          </span>
        ))}
      </div>
    </section>
  )
}

function TypographySpecimenCard() {
  return (
    <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            DM Sans &amp; IBM Plex Mono
          </p>
          <p className="font-body text-body-sm mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
            Tabular countdown &amp; cabin IDs
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-sm border border-light-purpose-signature-border bg-light-purpose-signature-bg px-2 py-1 font-label text-label-sm text-light-purpose-signature-fg dark:border-dark-purpose-signature-border dark:bg-dark-purpose-signature-bg dark:text-dark-purpose-signature-fg">
          SIGNATURE
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
        <div className="flex min-w-0 items-center gap-2 text-light-primary dark:text-dark-primary">
          <Clock className="h-5 w-5 shrink-0" strokeWidth={1.75} />
          <span className="font-mono text-mono-timer tabular-nums whitespace-nowrap">01:42</span>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="whitespace-nowrap rounded-full bg-light-accent-warm-fg px-2.5 py-0.5 font-mono text-mono-code text-white dark:bg-dark-accent-warm dark:text-dark-on-primary">
            #2 of 5
          </span>
          <span className="whitespace-nowrap font-mono text-mono-code text-light-text-secondary dark:text-dark-text-secondary">
            AB1-312
          </span>
        </div>
      </div>
    </section>
  )
}

const SMOKE_BTN_CLASS =
  'flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface px-3 py-2 font-label text-label-sm text-light-primary transition-transform duration-150 active:scale-[0.97] disabled:cursor-wait disabled:opacity-70 dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary'

function SmokeActionGrid({ isSubmitting, onQr, onConflict, onExpired, onCooldown }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <button type="button" disabled={isSubmitting} onClick={onQr} className={SMOKE_BTN_CLASS}>
        Public QR (No Auth)
      </button>
      <button type="button" disabled={isSubmitting} onClick={onConflict} className={SMOKE_BTN_CLASS}>
        Test 409 Toast
      </button>
      <button type="button" disabled={isSubmitting} onClick={onExpired} className={SMOKE_BTN_CLASS}>
        Test 410 Toast
      </button>
      <button type="button" onClick={onCooldown} className={SMOKE_BTN_CLASS}>
        Test 429 Toast
      </button>
    </div>
  )
}

async function runExpectedSmokeError(runWithLock, lockKey, requestFn, setLastSummary) {
  return runWithLock(lockKey, async () => {
    try {
      const auth = await demoLogin('STUDENT')
      setStoredToken(auth.access_token)
      await requestFn()
    } catch (err) {
      setLastSummary(`${err.status} ${err.code}`)
    }
  })
}

function useApiSmokeHandlers(showToast, setLastSummary) {
  const { isSubmitting, runWithLock } = useSubmitLock()

  const handlePublicQrCheck = () =>
    runWithLock('smoke-qr', async () => {
      try {
        const cabin = await getPublicCabin(10)
        setLastSummary(`QR OK · ${cabin.cabin_number} · ${cabin.live_status}`)
        showToast(`Public QR loaded for ${cabin.full_name} (${cabin.live_status}).`, 'success')
      } catch (err) {
        setLastSummary(`${err.status || 0} ${err.code || 'QR_ERROR'}`)
      }
    })

  const handleCooldownPreview = () => {
    showToast('Missed-turn cooldown is active. Wait before rejoining.', 'warning', {
      status: 429,
      code: 'COOLDOWN_ACTIVE',
    })
    setLastSummary('429 COOLDOWN_ACTIVE')
  }

  return {
    isSubmitting,
    handlePublicQrCheck,
    handleConflictCheck: () =>
      runExpectedSmokeError(runWithLock, 'smoke-409', () => joinQueue({ prof_id: 12, purpose: 'DOUBT' }), setLastSummary),
    handleExpiredCheck: () =>
      runExpectedSmokeError(runWithLock, 'smoke-410', () => acceptCall(55), setLastSummary),
    handleCooldownPreview,
  }
}

function ApiSmokeCheckCard() {
  const { wakingServer, setWakingServer, showToast } = useToast()
  const [lastSummary, setLastSummary] = useState('Ready · 52 endpoints wired')
  const smoke = useApiSmokeHandlers(showToast, setLastSummary)

  return (
    <section className="rounded-lg border border-l-4 border-light-border-subtle border-l-light-primary bg-light-primary-subtle p-3.5 pl-4 dark:border-dark-border-subtle dark:border-l-dark-primary dark:bg-dark-primary-subtle">
      <div className="flex items-start gap-2.5">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <p className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
            Step A4 API Client Smoke Check
          </p>
          <p className="font-mono text-mono-code mt-1 truncate text-light-text-secondary dark:text-dark-text-secondary">
            {lastSummary}
          </p>
          <SmokeActionGrid
            isSubmitting={smoke.isSubmitting}
            onQr={smoke.handlePublicQrCheck}
            onConflict={smoke.handleConflictCheck}
            onExpired={smoke.handleExpiredCheck}
            onCooldown={smoke.handleCooldownPreview}
          />
          <button
            type="button"
            onClick={() => setWakingServer((prev) => !prev)}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary px-3 py-2 font-label text-label-sm text-light-on-primary transition-transform duration-150 active:scale-[0.97] dark:bg-dark-primary dark:text-dark-on-primary"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {wakingServer ? 'Hide Cold-Start Banner' : 'Preview Cold-Start Banner'}
          </button>
        </div>
      </div>
    </section>
  )
}

export default function App() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-md overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <HeroHeader />
      <ColdStartBanner />
      <main className="flex flex-col gap-3 px-4 py-4 pb-28">
        <ThemeToggleCard />
        <TokenSwatchesCard />
        <StatusPillsCard />
        <TypographySpecimenCard />
        <ApiSmokeCheckCard />
      </main>
      <ToastViewport />
    </div>
  )
}
