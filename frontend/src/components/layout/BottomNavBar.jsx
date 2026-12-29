import { Calendar, LayoutGrid, Settings, ShieldAlert, Ticket, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getRoleConfig } from '../../utils/roleRouting.js'

const NAV_ICONS = {
  dashboard: LayoutGrid,
  users: Users,
  ticket: Ticket,
  calendar: Calendar,
  shield: ShieldAlert,
  settings: Settings,
}

function resolveActiveTabIndex(tabs, pathname) {
  // Why: Fall back to tab 0 so nested sub-routes never break the wave crest track transform.
  const matchIdx = tabs.findIndex((tab) =>
    tab.end
      ? pathname === tab.path
      : pathname === tab.path || pathname.startsWith(`${tab.path}/`),
  )
  return matchIdx >= 0 ? matchIdx : 0
}

function useWaveSwell(activeIndex) {
  const previousIndexRef = useRef(activeIndex)
  const [isSwelling, setIsSwelling] = useState(false)

  useEffect(() => {
    if (previousIndexRef.current === activeIndex) return undefined
    previousIndexRef.current = activeIndex
    // Why: Trigger the Stitch ocean-wave swell animation only on actual tab changes, never initial mount.
    setIsSwelling(true)
    const timerId = window.setTimeout(() => setIsSwelling(false), 440)
    return () => window.clearTimeout(timerId)
  }, [activeIndex])

  return isSwelling
}

function WaveCrestIndicator({ roleConfig, activeIndex, tabCount, isSwelling }) {
  const widthClass = tabCount === 3 ? 'w-1/3' : 'w-1/4'
  return (
    <div
      className={`wave-crest-track pointer-events-none absolute -top-[22px] left-0 flex justify-center ${widthClass}`}
      style={{ transform: `translateX(${activeIndex * 100}%)` }}
      aria-hidden="true"
    >
      {/* Why: Clamp crest width inside edge tabs at 375px while xMidYMax keeps the base flush on the nav border. */}
      <svg
        className={`wave-crest-svg h-[24px] w-[112px] max-w-full overflow-visible ${isSwelling ? 'is-swelling' : ''}`}
        viewBox="0 0 112 24"
        preserveAspectRatio="xMidYMax meet"
        fill="none"
      >
        <defs>
          <linearGradient id={roleConfig.gradientId} x1="56" y1="2" x2="56" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={roleConfig.waveTop} />
            <stop offset="100%" stopColor={roleConfig.waveBottom} />
          </linearGradient>
        </defs>
        <path
          d="M0,24 C24,24 30,2 56,2 C82,2 88,24 112,24 Z"
          fill={`url(#${roleConfig.gradientId})`}
        />
      </svg>
    </div>
  )
}

function NavTabButton({ tab, isActive, roleConfig, onSelect }) {
  const Icon = NAV_ICONS[tab.icon] || LayoutGrid
  const iconWrapClass = isActive
    ? `z-20 h-[38px] w-[38px] -translate-y-4 ${roleConfig.activeCircleClass}`
    : 'h-7 w-7 text-light-text-secondary dark:text-dark-text-secondary'
  const labelClass = isActive
    ? roleConfig.activeLabelClass
    : 'text-light-text-secondary dark:text-dark-text-secondary'

  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      onClick={() => onSelect(tab.path)}
      className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset ${roleConfig.focusRingClass}`}
    >
      <span
        className={`flex items-center justify-center rounded-full transition-all duration-[420ms] [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] ${iconWrapClass}`}
      >
        <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className={`font-label text-label-sm whitespace-nowrap ${labelClass}`}>
        {tab.label}
      </span>
    </button>
  )
}

/**
 * Role-locked 68px ocean-wave bottom navigation bar matching Google Stitch & docs/DESIGN.md.
 */
export function BottomNavBar() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const roleConfig = getRoleConfig(user?.role)
  const activeIndex = resolveActiveTabIndex(roleConfig.tabs, pathname)
  const isSwelling = useWaveSwell(activeIndex)
  const gridColsClass = roleConfig.tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-4'

  return (
    <nav
      aria-label={`${roleConfig.label} primary navigation`}
      className="fixed bottom-0 left-1/2 z-50 h-[68px] w-full max-w-md -translate-x-1/2 overflow-visible border-t border-light-border-subtle bg-light-surface dark:border-dark-border-subtle dark:bg-dark-surface-chrome"
    >
      <WaveCrestIndicator
        roleConfig={roleConfig}
        activeIndex={activeIndex}
        tabCount={roleConfig.tabs.length}
        isSwelling={isSwelling}
      />
      <div role="tablist" aria-label={`${roleConfig.label} tabs`} className={`relative z-10 grid h-full ${gridColsClass}`}>
        {roleConfig.tabs.map((tab, index) => (
          <NavTabButton
            key={tab.key}
            tab={tab}
            isActive={index === activeIndex}
            roleConfig={roleConfig}
            onSelect={(path) => navigate(path)}
          />
        ))}
      </div>
    </nav>
  )
}
