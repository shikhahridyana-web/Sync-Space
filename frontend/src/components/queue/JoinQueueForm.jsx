import { Loader2, MapPin, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { joinQueue } from '../../services/api.js'
import {
  PURPOSE_OPTIONS,
  describeQueueError,
  getDepartmentShortCode,
  isFacultyJoinable,
} from '../../utils/studentFormatters.js'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'
import { StatusPill } from '../common/StatusPill.jsx'

function parseTeammates(rawText) {
  return rawText
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 4)
}

function CabinConfirmationCard({ professor }) {
  return (
    <section className="overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2.5 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-primary-subtle font-title text-title-sm text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
            {professor.avatar_initials || 'PR'}
          </span>
          <div className="min-w-0">
            <h3 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
              {professor.full_name}
            </h3>
            <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
              {getDepartmentShortCode(professor.department)} · {professor.designation || 'Faculty'}
            </p>
          </div>
        </div>
        <StatusPill status={professor.live_status} />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-light-border-subtle bg-light-surface-subtle px-4 py-3 dark:border-dark-border-subtle dark:bg-dark-surface-subtle">
        <div className="flex min-w-0 items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={1.8} />
          <span className="font-mono text-mono-code truncate font-semibold text-light-text-primary dark:text-dark-text-primary">
            Cabin {professor.cabin_number || 'TBD'}
          </span>
        </div>
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
          {professor.waiting_count} waiting · ~{professor.estimated_wait_mins}m
        </span>
      </div>
    </section>
  )
}

function PurposePicker({ value, onChange }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
          Visit Purpose <span className="text-light-accent-warm-fg dark:text-dark-accent-warm-fg">*</span>
        </span>
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Required</span>
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Visit purpose options">
        {PURPOSE_OPTIONS.map((option) => {
          const isSelected = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onChange(option.value)}
              className={`min-h-[44px] whitespace-nowrap rounded-md border px-2.5 py-2 font-label text-label-sm transition-transform duration-150 active:scale-[0.97] ${
                isSelected
                  ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'border-light-border-subtle bg-light-surface text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'
              }`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function GroupSizeControl({ groupSize, onChangeSize, teammateNote, onChangeNote }) {
  const decrement = () => onChangeSize(Math.max(1, groupSize - 1))
  const increment = () => onChangeSize(Math.min(5, groupSize + 1))

  return (
    <div className="flex flex-col gap-2.5 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
            Group Size (1–5)
          </p>
          <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
            1 shared ticket keeps wait times honest.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={decrement}
            disabled={groupSize <= 1}
            aria-label="Decrease group size"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-light-border-strong bg-light-surface text-light-text-primary disabled:opacity-40 dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary"
          >
            <Minus className="h-4 w-4" strokeWidth={2} />
          </button>
          <span className="font-mono text-title-sm w-5 text-center tabular-nums">{groupSize}</span>
          <button
            type="button"
            onClick={increment}
            disabled={groupSize >= 5}
            aria-label="Increase group size"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-light-border-strong bg-light-surface text-light-text-primary disabled:opacity-40 dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      </div>

      {groupSize > 1 && (
        <input
          id="join-teammate-note"
          name="teammates_note"
          type="text"
          value={teammateNote}
          onChange={(event) => onChangeNote(event.target.value)}
          placeholder="Teammates (comma-separated, e.g., Riya 25CS1088)"
          aria-label="Teammates note"
          className="min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface-subtle px-3 font-body text-body-sm text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary"
        />
      )}
    </div>
  )
}

function JoinAvailabilityGuard({ professor }) {
  if (professor.current_student_joined) {
    return (
      <GuardrailNotice tone="info" title="Already in This Queue">
        You already hold an active ticket with {professor.full_name}. Check your position in{' '}
        <Link to="/student/queues" className="font-semibold underline">
          Active Queues
        </Link>
        .
      </GuardrailNotice>
    )
  }
  if (!isFacultyJoinable(professor)) {
    const reason =
      professor.queue_mode !== 'OPEN'
        ? 'This queue is currently closing or closed.'
        : 'This professor is currently unavailable for walk-in queue joins.'
    return (
      <GuardrailNotice tone="warning" title="Live Queue Unavailable">
        {reason} Reserve a future Weekly Slot below instead.
      </GuardrailNotice>
    )
  }
  return null
}

function JoinSubmitControls({ professorId, groupSize, isSubmitting, isBlocked, onCancel }) {
  return (
    <div className="flex flex-col gap-2 pt-1">
      <button
        type="submit"
        disabled={isSubmitting || isBlocked}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary transition-transform hover:bg-light-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        {isSubmitting && <Loader2 className="h-4 w-4" style={{ animation: 'spinLinear 900ms linear infinite' }} />}
        {isSubmitting
          ? 'Joining queue...'
          : groupSize > 1
            ? `Confirm & Join Queue (Group of ${groupSize})`
            : 'Confirm & Join Queue'}
      </button>
      <Link
        to={`/student/book/${professorId}`}
        onClick={() => onCancel && onCancel()}
        className="inline-flex min-h-[40px] w-full items-center justify-center whitespace-nowrap rounded-md font-label text-label-sm text-light-primary hover:underline dark:text-dark-primary"
      >
        Book a Weekly Slot Instead
      </Link>
    </div>
  )
}

function JoinQueueDetailsSection({
  purpose,
  onPurposeChange,
  purposeNote,
  onPurposeNoteChange,
  groupSize,
  onGroupSizeChange,
  teammateNote,
  onTeammateNoteChange,
}) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <PurposePicker value={purpose} onChange={onPurposeChange} />
      <textarea
        id="join-purpose-note"
        name="purpose_note"
        rows={2}
        value={purposeNote}
        onChange={(event) => onPurposeNoteChange(event.target.value)}
        placeholder="Brief note for professor (optional)"
        aria-label="Brief note for professor"
        className="w-full resize-none rounded-md border border-light-border-subtle bg-light-surface-subtle px-3 py-2 font-body text-body-sm text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary"
      />
      <GroupSizeControl
        groupSize={groupSize}
        onChangeSize={onGroupSizeChange}
        teammateNote={teammateNote}
        onChangeNote={onTeammateNoteChange}
      />
    </section>
  )
}

function useJoinQueueSubmit({ professorId, isBlocked, purpose, purposeNote, groupSize, teammateNote, onJoined, setErrorMsg }) {
  const { isSubmitting, runWithLock } = useSubmitLock()

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (isBlocked) return
    if (!purpose) {
      setErrorMsg('Please select a visit purpose before joining.')
      return
    }
    setErrorMsg(null)
    // Why: Double-tap submit lock prevents duplicate POST /api/queues/join calls on slow corridor Wi-Fi.
    await runWithLock(`join-queue-${professorId}`, async () => {
      try {
        const response = await joinQueue({
          prof_id: professorId,
          purpose,
          purpose_note: purposeNote.trim(),
          group_size: groupSize,
          teammates: groupSize > 1 ? parseTeammates(teammateNote) : [],
        })
        onJoined(response)
      } catch (err) {
        setErrorMsg(describeQueueError(err))
      }
    })
  }

  return { isSubmitting, handleSubmit }
}

/**
 * Shared Join Queue form rendered inside JoinQueueModal and /student/join/:profId (S3).
 */
export function JoinQueueForm({ professor, onJoined, onCancel = null }) {
  const [purpose, setPurpose] = useState('')
  const [purposeNote, setPurposeNote] = useState('')
  const [groupSize, setGroupSize] = useState(1)
  const [teammateNote, setTeammateNote] = useState('')
  const [errorMsg, setErrorMsg] = useState(null)
  // Why: Block direct deep-links (/student/join/:profId) upfront when faculty is unavailable or student already holds a ticket.
  const isBlocked = Boolean(professor.current_student_joined) || !isFacultyJoinable(professor)
  const { isSubmitting, handleSubmit } = useJoinQueueSubmit({
    professorId: professor.id, isBlocked, purpose, purposeNote, groupSize, teammateNote, onJoined, setErrorMsg,
  })

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <CabinConfirmationCard professor={professor} />
      <JoinAvailabilityGuard professor={professor} />
      <JoinQueueDetailsSection
        purpose={purpose}
        onPurposeChange={(next) => { setPurpose(next); setErrorMsg(null) }}
        purposeNote={purposeNote}
        onPurposeNoteChange={setPurposeNote}
        groupSize={groupSize}
        onGroupSizeChange={setGroupSize}
        teammateNote={teammateNote}
        onTeammateNoteChange={setTeammateNote}
      />
      {errorMsg && <GuardrailNotice tone="warning">{errorMsg}</GuardrailNotice>}
      <GuardrailNotice tone="info">
        Confirm cabin <span className="font-mono font-semibold">{professor.cabin_number || 'TBD'}</span> before joining.
        Once called, you have <span className="font-mono font-semibold">2:00</span> to accept and{' '}
        <span className="font-mono font-semibold">4:00</span> to arrive. Max 2 active queues.
      </GuardrailNotice>
      <JoinSubmitControls professorId={professor.id} groupSize={groupSize} isSubmitting={isSubmitting} isBlocked={isBlocked} onCancel={onCancel} />
    </form>
  )
}
