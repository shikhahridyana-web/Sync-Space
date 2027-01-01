/**
 * Formatting helpers, locked enums, and server-UTC schedule utilities for Professor flows (Step A7).
 * Every enum value matches docs/API_SPEC.md and docs/SCHEMA.sql verbatim.
 */

import { formatTime12h } from './studentFormatters.js'

export const OVERRIDE_STATUS_OPTIONS = [
  { value: 'FREE', label: 'Free', hint: 'Open for students' },
  { value: 'BUSY', label: 'Busy', hint: 'Heads-down / call' },
  { value: 'AWAY', label: 'Away', hint: 'Stepped out briefly' },
  { value: 'ON_LEAVE', label: 'On Leave', hint: 'Unavailable today' },
]

export const OVERRIDE_EXPIRY_OPTIONS = [
  { value: '15_MINS', label: '15 mins' },
  { value: '30_MINS', label: '30 mins' },
  { value: '1_HOUR', label: '1 hour' },
  { value: 'UNTIL_NEXT_CLASS', label: 'Until Next Class' },
  { value: 'END_OF_DAY', label: 'Rest of Day' },
  { value: 'CUSTOM', label: 'Custom Time' },
]

export const QUEUE_MODE_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'CLOSING_SOON', label: 'Closing Soon' },
  { value: 'CLOSED', label: 'Closed' },
]

export const WALKIN_PLACEMENT_OPTIONS = [
  { value: 'END', label: 'Add to End of Queue', hint: 'Appends behind waiting students' },
  { value: 'NEXT', label: 'Insert Next', hint: 'Notifies displaced students: "Walk-in added"' },
  { value: 'START_NOW', label: 'Start Meeting Immediately', hint: 'Starts live timer right away' },
]

export const TIMETABLE_DAYS = [
  { value: 0, short: 'MON', full: 'Monday' },
  { value: 1, short: 'TUE', full: 'Tuesday' },
  { value: 2, short: 'WED', full: 'Wednesday' },
  { value: 3, short: 'THU', full: 'Thursday' },
  { value: 4, short: 'FRI', full: 'Friday' },
  { value: 5, short: 'SAT', full: 'Saturday' },
  { value: 6, short: 'SUN', full: 'Sunday' },
]

export const TIMETABLE_TYPES = [
  { value: 'ALL', label: 'All' },
  { value: 'LECTURE', label: 'Lectures' },
  { value: 'LAB', label: 'Labs' },
  { value: 'OFFICE_HOURS', label: 'Office Hours' },
]

export const BLOCK_TYPE_LABEL_MAP = {
  LECTURE: 'Lecture',
  LAB: 'Lab',
  OFFICE_HOURS: 'Office Hours',
}

export const QUEUE_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'SIGNATURE', label: 'Signatures' },
  { value: 'PROJECT_REVIEW', label: 'Reviews' },
  { value: 'DOUBT', label: 'Doubts' },
  { value: 'GRADE_QUERY', label: 'Grades' },
]

export function getOverrideExpiryLabel(value) {
  return OVERRIDE_EXPIRY_OPTIONS.find((item) => item.value === value)?.label || value
}

export function getBlockTypeLabel(blockType) {
  return BLOCK_TYPE_LABEL_MAP[blockType] || blockType
}

export function formatWaitingDuration(createdAtIso, serverNowMs) {
  if (!createdAtIso) return '0m wait'
  const createdMs = Date.parse(createdAtIso)
  if (!Number.isFinite(createdMs)) return '0m wait'
  // Why: Use server-UTC now offset instead of device clock so waiting durations stay accurate on skew phones.
  const mins = Math.max(0, Math.floor((serverNowMs - createdMs) / 60000))
  if (mins < 1) return '<1m wait'
  if (mins < 60) return `${mins}m wait`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ${mins % 60}m`
}

function buildTodayTimestampMs(timeStr, serverNowMs) {
  const [rawH, rawM] = String(timeStr || '').split(':')
  const hours = Number(rawH)
  const minutes = Number(rawM || 0)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  const date = new Date(serverNowMs)
  date.setHours(hours, minutes, 0, 0)
  return date.getTime()
}

export function findImminentClassWarning(blocks, todayDow, serverNowMs, apiWarning) {
  if (apiWarning) return apiWarning
  // Why: Derive 5-minute pre-class collision warnings against server UTC offset so phone clock skew cannot hide them.
  const classBlocks = (blocks || []).filter(
    (block) =>
      block.day_of_week === todayDow &&
      !block.is_cancelled &&
      ['LECTURE', 'LAB'].includes(block.block_type),
  )
  for (const block of classBlocks) {
    const startMs = buildTodayTimestampMs(block.start_time, serverNowMs)
    if (!startMs) continue
    const diffMins = Math.ceil((startMs - serverNowMs) / 60000)
    if (diffMins > 0 && diffMins <= 5) {
      return {
        title: block.title,
        room: block.room,
        start_time: block.start_time,
        starts_at_utc: new Date(startMs).toISOString().replace(/\.\d{3}Z$/, 'Z'),
        // Why: Match backend ClassCollisionWarning field name verbatim.
        minutes_until_start: diffMins,
      }
    }
  }
  return null
}

export function getNextScheduledTransition(blocks, todayDow, professor, serverNowMs) {
  const todayBlocks = (blocks || [])
    .filter((block) => block.day_of_week === todayDow && !block.is_cancelled)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))

  const nextClass = todayBlocks.find((block) => {
    const startMs = buildTodayTimestampMs(block.start_time, serverNowMs)
    return ['LECTURE', 'LAB'].includes(block.block_type) && startMs && startMs > serverNowMs
  })
  if (nextClass) {
    return `In Class at ${formatTime12h(nextClass.start_time)} (${nextClass.room})`
  }
  if (professor?.next_class?.start_time) {
    return `Next Class at ${formatTime12h(professor.next_class.start_time)} (${professor.next_class.room})`
  }
  return professor?.status_subtitle || 'Auto-synced from timetable'
}

export function parseCustomExpiryToUtcIso(datetimeLocalValue, serverNowMs) {
  if (!datetimeLocalValue) return null
  const parsedMs = Date.parse(datetimeLocalValue)
  if (!Number.isFinite(parsedMs) || parsedMs <= serverNowMs + 60 * 1000) {
    return null
  }
  return new Date(parsedMs).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export function formatTodayHeaderDate(serverNowMs) {
  const date = new Date(serverNowMs)
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
