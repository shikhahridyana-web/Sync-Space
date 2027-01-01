import { X } from 'lucide-react'
import { useState } from 'react'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { addTimetableBlock } from '../../services/api.js'
import { TIMETABLE_DAYS } from '../../utils/professorFormatters.js'

const TIME_HHMMSS_REGEX = /^\d{2}:\d{2}:\d{2}$/
const INPUT_CLASS =
  'min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface px-3 font-body text-body-md text-light-text-primary focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle'

function DayAndTypeFields({ form, onUpdate }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <label htmlFor="timetable-day" className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Day</span>
        <select
          id="timetable-day"
          name="day_of_week"
          value={form.day_of_week}
          onChange={(e) => onUpdate('day_of_week', Number(e.target.value))}
          className={INPUT_CLASS}
        >
          {TIMETABLE_DAYS.map((day) => (
            <option key={day.value} value={day.value}>{day.full}</option>
          ))}
        </select>
      </label>
      <label htmlFor="timetable-type" className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Type</span>
        <select
          id="timetable-type"
          name="block_type"
          value={form.block_type}
          onChange={(e) => onUpdate('block_type', e.target.value)}
          className={INPUT_CLASS}
        >
          <option value="OFFICE_HOURS">Office Hours</option>
          <option value="LECTURE">Lecture</option>
          <option value="LAB">Lab</option>
        </select>
      </label>
    </div>
  )
}

function BlockTimeFields({ form, onUpdate }) {
  // Why: Guard cleared <input type="time"> values to '' instead of ':00' so HH:MM:SS validation rejects empty times.
  const handleTimeChange = (field) => (event) => {
    onUpdate(field, event.target.value ? `${event.target.value}:00` : '')
  }

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <label htmlFor="timetable-start-time" className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Start Time
        </span>
        <input
          id="timetable-start-time"
          name="start_time"
          type="time"
          required
          value={form.start_time.slice(0, 5)}
          onChange={handleTimeChange('start_time')}
          className={INPUT_CLASS}
        />
      </label>
      <label htmlFor="timetable-end-time" className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          End Time
        </span>
        <input
          id="timetable-end-time"
          name="end_time"
          type="time"
          required
          value={form.end_time.slice(0, 5)}
          onChange={handleTimeChange('end_time')}
          className={INPUT_CLASS}
        />
      </label>
    </div>
  )
}

function TitleRoomFields({ form, onUpdate }) {
  return (
    <>
      <label htmlFor="timetable-title" className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Title</span>
        <input
          id="timetable-title"
          name="title"
          type="text"
          required
          value={form.title}
          onChange={(e) => onUpdate('title', e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      <label htmlFor="timetable-room" className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Room / Cabin</span>
        <input
          id="timetable-room"
          name="room"
          type="text"
          required
          value={form.room}
          onChange={(e) => onUpdate('room', e.target.value)}
          className={INPUT_CLASS}
        />
      </label>
    </>
  )
}

function AutoSlotCheckbox({ checked, onChange }) {
  return (
    <label htmlFor="timetable-generate-slots" className="flex min-h-[44px] items-center gap-2 font-body text-body-sm">
      <input
        id="timetable-generate-slots"
        name="generate_weekly_slots"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[#0F666C]"
      />
      Auto-generate 30-min bookable weekly slots
    </label>
  )
}

function useAddTimetableSubmit(form, isValid, onClose) {
  const { refreshAll } = useProfessorSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!isValid) return
    // Why: Double-tap lock prevents creating duplicate timetable blocks and weekly slots.
    await runWithLock('add-block', async () => {
      try {
        const res = await addTimetableBlock(form)
        showToast(`Block added (${res.slots_created || 0} slots generated).`, 'success')
        onClose()
      } catch { /* Error toast handled centrally in api.js */ } finally {
        await refreshAll()
      }
    })
  }

  return { pending: isActionPending('add-block'), handleSubmit }
}

function AddTimetableForm({ defaultDay, defaultRoom, onClose }) {
  const [form, setForm] = useState({
    day_of_week: defaultDay,
    start_time: '15:00:00',
    end_time: '16:30:00',
    block_type: 'OFFICE_HOURS',
    title: 'Office Hours',
    room: defaultRoom || 'AB1-312',
    generate_weekly_slots: true,
    slot_duration_mins: 30,
  })
  const update = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))
  const hasValidTimes =
    TIME_HHMMSS_REGEX.test(form.start_time) &&
    TIME_HHMMSS_REGEX.test(form.end_time) &&
    form.end_time > form.start_time
  const isValid = Boolean(form.title.trim() && form.room.trim() && hasValidTimes)
  const { pending, handleSubmit } = useAddTimetableSubmit(form, isValid, onClose)

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <DayAndTypeFields form={form} onUpdate={update} />
      <BlockTimeFields form={form} onUpdate={update} />
      <TitleRoomFields form={form} onUpdate={update} />
      <AutoSlotCheckbox
        checked={form.generate_weekly_slots}
        onChange={(checked) => update('generate_weekly_slots', checked)}
      />
      <button
        type="submit"
        disabled={!isValid || pending}
        className="min-h-[44px] w-full rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary disabled:opacity-60 dark:bg-dark-primary dark:text-dark-on-primary"
      >
        {pending ? 'Saving...' : 'Save Schedule Block'}
      </button>
    </form>
  )
}

/**
 * Modal for adding a new timetable block (P6).
 */
export function AddTimetableModal({ isOpen, defaultDay, defaultRoom, onClose }) {
  if (!isOpen) return null
  return (
    <div
      className="fixed inset-0 z-[60] mx-auto flex max-w-md items-end justify-center bg-[#0C1719]/60 p-3 pb-4 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-block-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-lg border border-light-border-subtle bg-light-canvas dark:border-dark-border-subtle dark:bg-dark-canvas"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-border-subtle bg-light-surface-chrome px-4 py-3 dark:border-dark-border-subtle dark:bg-dark-surface-chrome">
          <h2 id="add-block-title" className="font-headline text-headline-md truncate">
            Add Schedule Block
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add block modal"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-light-text-secondary hover:bg-black/5 dark:text-dark-text-secondary dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          <AddTimetableForm defaultDay={defaultDay} defaultRoom={defaultRoom} onClose={onClose} />
        </div>
      </div>
    </div>
  )
}
