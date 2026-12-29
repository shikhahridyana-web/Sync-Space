/**
 * Pure formatting and enum-metadata helpers for Student screens (Step A6).
 * Every enum value matches docs/API_SPEC.md and docs/SCHEMA.sql verbatim.
 */

export const PURPOSE_OPTIONS = [
  { value: 'SIGNATURE', label: 'Signature', shortLabel: 'Signature' },
  { value: 'DOUBT', label: 'Doubt', shortLabel: 'Doubt' },
  { value: 'PROJECT_REVIEW', label: 'Project Review', shortLabel: 'Project Review' },
  { value: 'GRADE_QUERY', label: 'Grade Query', shortLabel: 'Grade Query' },
  { value: 'OTHER', label: 'Other', shortLabel: 'Other' },
]

export const PURPOSE_LABEL_MAP = {
  SIGNATURE: 'Signature',
  DOUBT: 'Doubt',
  PROJECT_REVIEW: 'Project Review',
  GRADE_QUERY: 'Grade Query',
  OTHER: 'Other',
}

export const PURPOSE_STYLE_MAP = {
  SIGNATURE:
    'bg-light-purpose-signature-bg border-light-purpose-signature-border text-light-purpose-signature-fg dark:bg-dark-purpose-signature-bg dark:border-dark-purpose-signature-border dark:text-dark-purpose-signature-fg',
  DOUBT:
    'bg-light-purpose-doubt-bg border-light-purpose-doubt-border text-light-purpose-doubt-fg dark:bg-dark-purpose-doubt-bg dark:border-dark-purpose-doubt-border dark:text-dark-purpose-doubt-fg',
  PROJECT_REVIEW:
    'bg-light-purpose-project-review-bg border-light-purpose-project-review-border text-light-purpose-project-review-fg dark:bg-dark-purpose-project-review-bg dark:border-dark-purpose-project-review-border dark:text-dark-purpose-project-review-fg',
  GRADE_QUERY:
    'bg-light-purpose-grade-query-bg border-light-purpose-grade-query-border text-light-purpose-grade-query-fg dark:bg-dark-purpose-grade-query-bg dark:border-dark-purpose-grade-query-border dark:text-dark-purpose-grade-query-fg',
  OTHER:
    'bg-light-surface-chrome border-light-border-subtle text-light-text-secondary dark:bg-dark-surface-chrome dark:border-dark-border-subtle dark:text-dark-text-secondary',
}

export const LIVE_STATUS_META = {
  FREE: {
    label: 'Free',
    pill: 'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
    dot: 'bg-light-status-free-dot dark:bg-dark-status-free-dot',
    animationClass: 'animate-live-breathe',
  },
  CLOSING_SOON: {
    label: 'Closing Soon',
    pill: 'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
    dot: 'bg-light-status-closing-soon-dot dark:bg-dark-status-closing-soon-dot',
    animationClass: 'animate-closing-heartbeat',
  },
  IN_CLASS: {
    label: 'In Class',
    pill: 'bg-light-status-in-class-bg text-light-status-in-class-fg dark:bg-dark-status-in-class-bg dark:text-dark-status-in-class-fg',
    dot: 'bg-light-status-in-class-dot dark:bg-dark-status-in-class-dot',
    animationClass: '',
  },
  IN_MEETING: {
    label: 'In Meeting',
    pill: 'bg-light-status-in-meeting-bg text-light-status-in-meeting-fg dark:bg-dark-status-in-meeting-bg dark:text-dark-status-in-meeting-fg',
    dot: 'bg-light-status-in-meeting-dot dark:bg-dark-status-in-meeting-dot',
    animationClass: '',
  },
  BUSY: {
    label: 'Busy',
    pill: 'bg-light-status-busy-bg text-light-status-busy-fg dark:bg-dark-status-busy-bg dark:text-dark-status-busy-fg',
    dot: 'bg-light-status-busy-dot dark:bg-dark-status-busy-dot',
    animationClass: '',
  },
  ON_LEAVE: {
    label: 'On Leave',
    pill: 'bg-light-status-on-leave-bg text-light-status-on-leave-fg dark:bg-dark-status-on-leave-bg dark:text-dark-status-on-leave-fg',
    dot: 'bg-light-status-on-leave-dot dark:bg-dark-status-on-leave-dot',
    animationClass: '',
  },
  OFFLINE: {
    label: 'Offline',
    pill: 'bg-light-status-offline-bg text-light-status-offline-fg dark:bg-dark-status-offline-bg dark:text-dark-status-offline-fg',
    dot: 'bg-light-status-offline-dot dark:bg-dark-status-offline-dot',
    animationClass: '',
  },
}

export const QUEUE_MODE_META = {
  OPEN: {
    label: 'Queue Open',
    className:
      'bg-light-primary-subtle text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary',
  },
  CLOSING_SOON: {
    label: 'Closing Soon',
    className:
      'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
  },
  CLOSED: {
    label: 'Queue Closed',
    className:
      'bg-light-accent-warm-subtle text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg',
  },
}

export const QUEUE_STATUS_META = {
  WAITING: {
    label: 'Waiting',
    className:
      'bg-light-primary-subtle text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary',
  },
  CALLED: {
    label: 'Called',
    className:
      'bg-light-accent-warm-fg text-white dark:bg-dark-accent-warm dark:text-dark-on-primary',
  },
  ON_THE_WAY: {
    label: 'On the Way',
    className:
      'bg-light-primary-subtle text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary',
  },
  IN_MEETING: {
    label: 'In Meeting',
    className:
      'bg-light-status-in-meeting-bg text-light-status-in-meeting-fg dark:bg-dark-status-in-meeting-bg dark:text-dark-status-in-meeting-fg',
  },
  PAUSED: {
    label: 'PAUSED',
    className:
      'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg',
  },
  COMPLETED: {
    label: 'Completed',
    className:
      'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg',
  },
  CANCELLED: {
    label: 'Cancelled',
    className:
      'bg-light-status-offline-bg text-light-status-offline-fg dark:bg-dark-status-offline-bg dark:text-dark-status-offline-fg',
  },
  NO_SHOW: {
    label: 'No-Show',
    className:
      'bg-light-destructive-subtle text-light-destructive dark:bg-dark-destructive-subtle dark:text-dark-accent-warm-fg',
  },
  UNREACHABLE: {
    label: 'Unreachable',
    className:
      'bg-light-accent-warm-subtle text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg',
  },
}

export const DEPARTMENT_OPTIONS = [
  { value: '', label: 'All Departments' },
  { value: 'CSE', label: 'CSE' },
  { value: 'ECE', label: 'ECE' },
  { value: 'ME', label: 'Mechanical' },
]

export function getDepartmentShortCode(department = '') {
  const lower = department.toLowerCase()
  if (lower.includes('computer science')) return 'CSE'
  if (lower.includes('electronics')) return 'ECE'
  if (lower.includes('electrical')) return 'EE'
  if (lower.includes('mechanical')) return 'ME'
  return department.slice(0, 6).toUpperCase() || 'DEPT'
}

export function formatMmSs(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const mins = String(Math.floor(safe / 60)).padStart(2, '0')
  const secs = String(safe % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

export function formatTime12h(timeStr = '') {
  const [rawH, rawM] = String(timeStr).split(':')
  const hour = Number(rawH)
  if (!Number.isFinite(hour)) return timeStr
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const hour12 = hour % 12 || 12
  return `${String(hour12).padStart(2, '0')}:${rawM || '00'} ${suffix}`
}

export function formatShortDate(isoDate = '') {
  const date = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatDayTileParts(isoDate = '') {
  const date = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return { day: 'DAY', num: '--' }
  const day = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()
  const num = String(date.getUTCDate()).padStart(2, '0')
  return { day, num }
}

export function getPurposeLabel(purpose) {
  return PURPOSE_LABEL_MAP[purpose] || purpose || 'Other'
}

export function isFacultyJoinable(prof) {
  if (!prof) return false
  const unavailable = ['IN_CLASS', 'BUSY', 'ON_LEAVE', 'OFFLINE']
  return prof.queue_mode === 'OPEN' && !unavailable.includes(prof.live_status)
}

export function describeQueueError(error) {
  const code = error?.code
  if (code === 'QUEUE_CAP_EXCEEDED') {
    return 'You already hold the maximum of 2 active queues. Leave one before joining another.'
  }
  if (code === 'QUEUE_CLOSED') {
    return 'This queue is closing or closed right now. Book a weekly slot instead.'
  }
  if (code === 'FACULTY_UNAVAILABLE') {
    return 'This professor is currently unavailable. Book a weekly slot instead.'
  }
  if (code === 'COOLDOWN_ACTIVE') {
    return 'Missed-turn cooldown is active. Wait for the timer to clear before rejoining.'
  }
  if (code === 'RATE_LIMITED') {
    return 'Too many join/cancel actions for this professor. Please pause and try shortly.'
  }
  return error?.message || 'Unable to join queue right now.'
}
