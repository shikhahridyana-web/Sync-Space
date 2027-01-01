import { ClipboardList } from 'lucide-react'
import { ADMIN_ACTION_LABELS, formatUtcTimestampShort } from '../../utils/adminFormatters.js'

// Why: Map AdminLogItem fields verbatim (action_type, target_user_name, details) and handle
// nullable target/admin names for department-wide actions like SETTINGS_UPDATED.
function formatAuditLogHeader(log) {
  const actionLabel = ADMIN_ACTION_LABELS[log.action_type] || log.action_type || 'Admin Action'
  if (log.target_user_name) {
    return `${actionLabel} · ${log.target_user_name}`
  }
  return actionLabel
}

function formatAuditLogDetail(log) {
  const detailsText = log.details || 'No details recorded'
  if (log.admin_name) {
    return `${detailsText} — ${log.admin_name}`
  }
  return detailsText
}

function AuditLogRow({ log }) {
  return (
    <li className="flex flex-col gap-0.5 px-4 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {formatAuditLogHeader(log)}
        </span>
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
          {formatUtcTimestampShort(log.created_at)}
        </span>
      </div>
      <p className="font-body text-body-sm line-clamp-2 text-light-text-secondary dark:text-dark-text-secondary">
        {formatAuditLogDetail(log)}
      </p>
    </li>
  )
}

/**
 * Compact recent admin audit log feed displaying recorded overrides, approvals, and bans.
 */
export function AdminAuditLogCard({ adminLogs }) {
  const recent = (adminLogs || []).slice(0, 6)
  return (
    <section
      aria-label="Recent admin audit logs"
      className="flex flex-col overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="flex items-center justify-between gap-2 border-b border-light-border-subtle px-4 py-3 dark:border-dark-border-subtle">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardList className="h-4 w-4 shrink-0 text-light-accent-warm-fg dark:text-dark-accent-warm-fg" strokeWidth={1.75} />
          <h2 className="font-title text-title-sm truncate">Recent Audit Log</h2>
        </div>
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
          {adminLogs.length} total
        </span>
      </div>
      {recent.length === 0 ? (
        <p className="px-4 py-4 font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          No department actions logged yet.
        </p>
      ) : (
        <ul className="divide-y divide-light-border-subtle dark:divide-dark-border-subtle">
          {recent.map((log) => <AuditLogRow key={log.id} log={log} />)}
        </ul>
      )}
    </section>
  )
}
