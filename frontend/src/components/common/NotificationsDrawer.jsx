import { Bell, CheckCheck, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  getNotifications,
  getServerNowMs,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/api.js'

function formatRelativeTime(isoString) {
  const parsed = Date.parse(isoString)
  if (!Number.isFinite(parsed)) return ''
  // Why: Compare timestamps against synced server UTC so lagging device clocks stay accurate.
  const mins = Math.max(0, Math.floor((getServerNowMs() - parsed) / 60000))
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  return `${hours}h ago`
}

function NotificationItemRow({ item, onMarkRead }) {
  const isUnread = !item.is_read
  // Why: Support both mock `message` and SCHEMA.sql `body` fields during Phase 2 backend swap.
  const detailText = item.body || item.message || ''

  return (
    <button
      type="button"
      onClick={() => isUnread && onMarkRead(item.id)}
      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
        isUnread
          ? 'bg-light-primary-subtle/40 hover:bg-light-primary-subtle/70 dark:bg-dark-primary-subtle/50 dark:hover:bg-dark-primary-subtle/80'
          : 'hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle'
      }`}
    >
      <span
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
          isUnread
            ? 'bg-light-accent-warm dark:bg-dark-accent-warm'
            : 'bg-light-border-strong dark:bg-dark-border-strong'
        }`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {item.title}
          </p>
          <span className="font-mono text-mono-code shrink-0 text-light-text-muted dark:text-dark-text-muted">
            {formatRelativeTime(item.created_at)}
          </span>
        </div>
        {detailText && (
          <p className="font-body text-body-sm mt-0.5 line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
            {detailText}
          </p>
        )}
      </div>
    </button>
  )
}

function NotificationsBody({ isLoading, items, onMarkRead }) {
  if (isLoading) {
    return (
      <p className="font-body text-body-sm px-4 py-8 text-center text-light-text-secondary dark:text-dark-text-secondary">
        Loading alerts...
      </p>
    )
  }
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
        <Bell className="h-6 w-6 text-light-text-muted dark:text-dark-text-muted" strokeWidth={1.75} />
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          You are all caught up. Live queue alerts will show up here.
        </p>
      </div>
    )
  }
  return (
    <div className="divide-y divide-light-border-subtle dark:divide-dark-border-subtle">
      {items.map((item) => (
        <NotificationItemRow key={item.id} item={item} onMarkRead={onMarkRead} />
      ))}
    </div>
  )
}

function useNotificationsDrawerState(isOpen, setUnreadNotifications) {
  const [items, setItems] = useState([])
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!isOpen) return undefined
    let active = true
    setIsLoading(true)
    getNotifications({ suppressToast: true })
      .then((data) => {
        if (!active) return
        setItems(Array.isArray(data.notifications) ? data.notifications : [])
        setUnreadNotifications(Number(data.unread_count || 0))
      })
      .catch(() => {})
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [isOpen, setUnreadNotifications])

  const handleMarkRead = async (notifId) => {
    try {
      await markNotificationRead(notifId, { suppressToast: true })
      setItems((prev) => {
        const next = prev.map((row) => (row.id === notifId ? { ...row, is_read: true } : row))
        setUnreadNotifications(next.filter((row) => !row.is_read).length)
        return next
      })
    } catch { /* Keep existing list if mark-read fails offline. */ }
  }

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead({ suppressToast: true })
      setItems((prev) => prev.map((row) => ({ ...row, is_read: true })))
      setUnreadNotifications(0)
    } catch { /* Keep unread state if offline. */ }
  }

  return { items, isLoading, hasUnread: items.some((row) => !row.is_read), handleMarkRead, handleMarkAll }
}

function NotificationsHeader({ hasUnread, onMarkAll, onClose }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-light-border-subtle px-4 py-3 dark:border-dark-border-subtle">
      <h2 className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">
        Notifications
      </h2>
      <div className="flex items-center gap-1">
        {hasUnread && (
          <button
            type="button"
            onClick={onMarkAll}
            className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-sm px-2 font-label text-label-sm text-light-primary hover:bg-light-primary-subtle dark:text-dark-primary dark:hover:bg-dark-primary-subtle"
          >
            <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Mark all
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close notifications"
          className="flex h-11 w-11 items-center justify-center rounded-full text-light-text-secondary hover:bg-light-surface-subtle dark:text-dark-text-secondary dark:hover:bg-dark-surface-subtle"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  )
}

/**
 * Interactive slide-in Notifications Drawer wired to /api/notifications.
 * Uses a blur-free #0C1719/60 scrim and max-h-[85dvh] scroll guard per docs/DESIGN.md.
 */
export function NotificationsDrawer({ isOpen, onClose }) {
  const { setUnreadNotifications } = useAuth()
  const { items, isLoading, hasUnread, handleMarkRead, handleMarkAll } = useNotificationsDrawerState(
    isOpen,
    setUnreadNotifications,
  )

  if (!isOpen) return null

  return (
    // Why: Use z-[60] so the drawer scrim dims the z-50 BottomNavBar just like all other modals.
    <div
      className="fixed inset-0 z-[60] mx-auto flex max-w-md items-start justify-center bg-[#0C1719]/60 p-4 pt-16"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      onClick={onClose}
    >
      <section
        className="flex max-h-[80dvh] w-full flex-col overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface dark:border-dark-border-subtle dark:bg-dark-surface"
        style={{ boxShadow: '0 20px 44px -12px rgba(16, 43, 47, 0.34)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <NotificationsHeader hasUnread={hasUnread} onMarkAll={handleMarkAll} onClose={onClose} />
        <div className="overflow-y-auto">
          <NotificationsBody isLoading={isLoading} items={items} onMarkRead={handleMarkRead} />
        </div>
      </section>
    </div>
  )
}
