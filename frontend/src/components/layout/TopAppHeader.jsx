import { Bell, Moon, Sun } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { getRoleConfig } from '../../utils/roleRouting.js'
import { BrandMark } from '../common/BrandMark.jsx'

function HeaderThemeToggle() {
  const { isDark, toggleTheme } = useTheme()

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-highlight-sand"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/15 text-white transition-colors duration-150 hover:bg-white/25">
        {isDark ? (
          <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        )}
      </span>
    </button>
  )
}

function HeaderNotificationBell({ unreadCount, onClick }) {
  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount)

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
      className="bell-btn inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-highlight-sand"
    >
      <span className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/15 text-white transition-colors duration-150 hover:bg-white/25">
        <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white/40 bg-light-accent-warm-fg px-1 font-mono text-[11px] font-semibold leading-none text-white">
            {badgeText}
          </span>
        )}
      </span>
    </button>
  )
}

function HeaderAvatarButton({ initials, fullName, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${initials} — Open settings for ${fullName}`}
      title={`Open settings for ${fullName}`}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-highlight-sand"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/25 font-title text-title-sm text-brand-highlight-sand transition-colors duration-150 hover:bg-black/35">
        {initials}
      </span>
    </button>
  )
}

function HeaderBrandLink({ roleConfig, onNavigate }) {
  return (
    <button
      type="button"
      onClick={() => onNavigate(roleConfig.homePath)}
      className="relative z-10 flex min-w-0 items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-highlight-sand"
    >
      <BrandMark size="md" />
      <div className="min-w-0">
        <p className="font-brand text-brand-wordmark truncate leading-tight tracking-[-0.66px]">
          <span className="text-white">Sync</span>
          <span className="text-brand-highlight-sand">Space</span>
        </p>
        <p className="font-label text-label-sm truncate text-white/80">
          {roleConfig.headerSubtitle}
        </p>
      </div>
    </button>
  )
}

/**
 * Locked 84px hero canopy app header from Google Stitch & docs/DESIGN.md.
 * Keeps three 44px tap targets crisp on the right without clipping the wordmark at 375px.
 */
export function TopAppHeader() {
  const { user, unreadNotifications } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const roleConfig = getRoleConfig(user?.role)

  const handleNotifications = () => {
    const label = unreadNotifications === 1 ? '1 unread alert' : `${unreadNotifications} unread alerts`
    showToast(`Notifications drawer arrives in Step A6 (${label}).`, 'info')
  }

  return (
    <header className="syncspace-hero-canopy sticky top-0 z-40 flex h-[84px] items-center justify-between gap-2 overflow-hidden rounded-b-header-canopy px-4">
      <div className="syncspace-hero-sheen pointer-events-none absolute inset-0" aria-hidden="true" />
      <HeaderBrandLink roleConfig={roleConfig} onNavigate={navigate} />
      <div className="relative z-10 flex shrink-0 items-center">
        <HeaderThemeToggle />
        <HeaderNotificationBell unreadCount={unreadNotifications} onClick={handleNotifications} />
        <HeaderAvatarButton
          initials={user?.avatar_initials || 'SS'}
          fullName={user?.full_name || 'Account'}
          onClick={() => navigate(`${roleConfig.homePath}/settings`)}
        />
      </div>
    </header>
  )
}
