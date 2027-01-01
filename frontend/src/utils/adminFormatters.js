/**
 * Pure formatting and CSV/JSON parsing helpers for Admin & Public Cabin QR screens (Step A8).
 * Every field name and enum matches docs/API_SPEC.md verbatim with zero external parsing packages.
 */

export const DAY_OPTIONS = [
  { value: 0, label: 'Mon' },
  { value: 1, label: 'Tue' },
  { value: 2, label: 'Wed' },
  { value: 3, label: 'Thu' },
  { value: 4, label: 'Fri' },
  { value: 5, label: 'Sat' },
  { value: 6, label: 'Sun' },
]

export const BLOCK_TYPE_OPTIONS = [
  { value: 'LECTURE', label: 'Lecture' },
  { value: 'LAB', label: 'Lab' },
  { value: 'OFFICE_HOURS', label: 'Office Hours' },
]

export const BAN_DURATION_OPTIONS = [
  { value: 24, label: '24 Hours' },
  { value: 48, label: '48 Hours' },
  { value: 168, label: '7 Days' },
]

export const ADMIN_ACTION_LABELS = {
  FACULTY_APPROVED: 'Approved Faculty',
  FACULTY_REJECTED: 'Rejected Faculty',
  EMERGENCY_LEAVE: 'Marked On Leave',
  RESET_QUEUE: 'Reset Stuck Queue',
  BULK_TIMETABLE_UPLOAD: 'Published Timetables',
  STUDENT_BANNED: 'Applied Ban',
  STUDENT_UNBANNED: 'Lifted Restriction',
  SETTINGS_UPDATED: 'Updated Settings',
  DEMO_RESET: 'Demo Data Reset',
}

export const ADMIN_ACTION_BADGE_CLASSES = {
  DEMO_RESET:
    'border border-light-accent-warm/40 bg-light-accent-warm-subtle text-light-accent-warm-fg dark:border-dark-accent-warm/40 dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg',
  EMERGENCY_LEAVE:
    'border border-light-destructive/30 bg-light-destructive-subtle text-light-destructive dark:border-dark-destructive/40 dark:bg-dark-destructive-subtle dark:text-dark-destructive',
  STUDENT_BANNED:
    'border border-light-destructive/30 bg-light-destructive-subtle text-light-destructive dark:border-dark-destructive/40 dark:bg-dark-destructive-subtle dark:text-dark-destructive',
  FACULTY_APPROVED:
    'border border-light-primary/30 bg-light-primary-subtle text-light-primary dark:border-dark-primary/35 dark:bg-dark-primary-subtle dark:text-dark-primary',
  STUDENT_UNBANNED:
    'border border-light-primary/30 bg-light-primary-subtle text-light-primary dark:border-dark-primary/35 dark:bg-dark-primary-subtle dark:text-dark-primary',
}

const DEFAULT_ADMIN_BADGE_CLASS =
  'border border-light-border-subtle bg-light-surface-subtle text-light-text-secondary dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-secondary'

export function getAdminActionLabel(actionType) {
  // Why: Falls back to the raw action code if a new backend audit log type is added later.
  const mappedLabel = ADMIN_ACTION_LABELS[actionType]
  if (mappedLabel) {
    return mappedLabel
  }
  if (actionType) {
    return actionType
  }
  return 'Admin Action'
}

export function getAdminActionBadgeClass(actionType) {
  // Why: Keeps audit badge styling consistent across known actions with a neutral fallback token.
  const badgeClass = ADMIN_ACTION_BADGE_CLASSES[actionType]
  if (badgeClass) {
    return badgeClass
  }
  return DEFAULT_ADMIN_BADGE_CLASS
}

export const SAMPLE_TIMETABLE_BLOCKS = [
  {
    prof_email: 'prof@syncspace.demo',
    day_of_week: 2,
    start_time: '11:00:00',
    end_time: '12:00:00',
    block_type: 'OFFICE_HOURS',
    title: 'Mid-Sem Project Office Hours',
    room: 'AB1-312',
  },
  {
    prof_email: 'sen@syncspace.demo',
    day_of_week: 3,
    start_time: '14:00:00',
    end_time: '15:30:00',
    block_type: 'LECTURE',
    title: 'Distributed Systems (CSE3021)',
    room: 'Room 204',
  },
]

export function toHms(value = '') {
  const trimmed = String(value).trim()
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed
}

export function toHm(value = '') {
  return String(value || '').slice(0, 5)
}

export function createEmptyTimetableRow() {
  return {
    prof_email: 'prof@syncspace.demo',
    day_of_week: 2,
    start_time: '11:00:00',
    end_time: '12:00:00',
    block_type: 'OFFICE_HOURS',
    title: '',
    room: 'AB1-312',
  }
}

function splitCsvLine(line) {
  const cells = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"' && line[i + 1] === '"') {
      current += '"'
      i += 1
    } else if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

function normalizeParsedBlock(raw = {}) {
  const rawDow = String(raw.day_of_week ?? '').trim()
  // Why: Preserve blank or non-numeric day_of_week instead of coercing to 0 so invalid CSV rows fail validation.
  const dayOfWeek = rawDow === '' ? null : Number(rawDow)
  return {
    prof_email: String(raw.prof_email || '').trim(),
    day_of_week: dayOfWeek,
    start_time: toHms(raw.start_time || ''),
    end_time: toHms(raw.end_time || ''),
    block_type: String(raw.block_type || 'LECTURE').trim().toUpperCase(),
    title: String(raw.title || '').trim(),
    room: String(raw.room || '').trim(),
  }
}

/**
 * Parses a CSV string matching docs/API_SPEC.md bulk timetable columns.
 */
export function parseTimetableCsv(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one timetable row.')
  }
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase())
  const required = ['prof_email', 'day_of_week', 'start_time', 'end_time', 'block_type', 'title', 'room']
  const missing = required.filter((col) => !headers.includes(col))
  if (missing.length > 0) {
    throw new Error(`Missing CSV column(s): ${missing.join(', ')}`)
  }
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line)
    const row = {}
    headers.forEach((header, idx) => { row[header] = values[idx] ?? '' })
    return normalizeParsedBlock(row)
  })
}

/**
 * Parses a JSON file containing either an array of blocks or `{ blocks: [...] }`.
 */
export function parseTimetableJson(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON file. Expected an array or { "blocks": [...] }.')
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.blocks
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('JSON must contain a non-empty "blocks" array.')
  }
  return list.map(normalizeParsedBlock)
}

// Why: Backend AdminFacultyItem computes active_meeting_duration_mins and is_zombie_warning
// on the server clock; respect is_zombie_warning === false so configured thresholds hold.
export function getStuckMeetingMinutes(prof) {
  if (!prof || prof.live_status !== 'IN_MEETING') {
    return null
  }
  if (prof.is_zombie_warning === false) {
    return null
  }
  const rawDuration = prof.active_meeting_duration_mins
  if (rawDuration !== null && rawDuration !== undefined) {
    const parsedDuration = Number(rawDuration)
    if (Number.isFinite(parsedDuration)) {
      return Math.max(0, Math.floor(parsedDuration))
    }
  }
  return null
}

export function formatUtcTimestampShort(isoStr) {
  if (!isoStr) return ''
  const parsed = Date.parse(isoStr)
  if (!Number.isFinite(parsed)) return isoStr
  return new Date(parsed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function formatSyncedAgoLabel(lastSyncedAt) {
  if (!lastSyncedAt) return 'Syncing live status...'
  const elapsedSec = Math.max(0, Math.floor((Date.now() - Date.parse(lastSyncedAt)) / 1000))
  if (elapsedSec < 4) return 'Synced just now'
  if (elapsedSec < 60) return `Synced ${elapsedSec}s ago`
  return `Synced ${Math.floor(elapsedSec / 60)}m ago`
}
