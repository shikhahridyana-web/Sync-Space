import { X } from 'lucide-react'
import { useState } from 'react'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { addTimetableBlock } from '../../services/api.js'
import { TIMETABLE_DAYS } from '../../utils/professorFormatters.js'

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface px-3 font-body text-body-md text-light-text-primary focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle'

function BlockTimeFields({ form, onUpdate }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          Start Time
        </span>
        <input
          type="time"
          required
          value={form.start_time.slice(0, 5)}
          onChange={(event) => onUpdate('start_time', `${event.target.value}:00`)}
          className={INPUT_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          End Time
        </span>
        <input
          type="time"
          required
          value={form.end_time.slice(0, 5)}
          onChange={(event) => onUpdate('end_time', `${event.target.value}:00`)}
          className={INPUT_CLASS}
        />
      </label>
    </div>
  )
}

function AddTimetableForm({ defaultDay, defaultRoom, onClose }) {
  const { refreshAll } = useProfessorSync()
  const { showToast } = useToast()
  const { isActionPending, runWithLock } = useSubmitLock()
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
  const isValid = Boolean(form.title.trim() && form.room.trim() && form.end_time > form.start_time)
  const pending = isActionPending('add-block')

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!isValid) return
    await runWithLock('add-block', async () => {
      try {
        const res = await addTimetableBlock(form)
        showToast(`Block added (${res.slots_created || 0} slots generated).`, 'success')
        await refreshAll()
        onClose()
      } catch { /* Error toast handled centrally in api.js */ }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Day</span>
          <select value={form.day_of_week} onChange={(e) => update('day_of_week', Number(e.target.value))} className={INPUT_CLASS}>
            {TIMETABLE_DAYS.map((day) => (
              <option key={day.value} value={day.value}>{day.full}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Type</span>
          <select value={form.block_type} onChange={(e) => update('block_type', e.target.value)} className={INPUT_CLASS}>
            <option value="OFFICE_HOURS">Office Hours</option>
            <option value="LECTURE">Lecture</option>
            <option value="LAB">Lab</option>
          </select>
        </label>
      </div>
      <BlockTimeFields form={form} onUpdate={update} />
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Title</span>
        <input type="text" required value={form.title} onChange={(e) => update('title', e.target.value)} className={INPUT_CLASS} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Room / Cabin</span>
        <input type="text" required value={form.room} onChange={(e) => update('room', e.target.value)} className={INPUT_CLASS} />
      </label>
      <label className="flex min-h-[40px] items-center gap-2 font-body text-body-sm">
        <input
          type="checkbox"
          checked={form.generate_weekly_slots}
          onChange={(e) => update('generate_weekly_slots', e.target.checked)}
          className="h-4 w-4 accent-[#0F666C]"
        />
        Auto-generate 30-min bookable weekly slots
      </label>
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
      className="fixed inset-0 z-[60] mx-auto flex max-w-md items-end justify-center bg-[#0C1719]/60 p-3 sm:items-center sm:p-4"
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
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-light-text-secondary hover:bg-black/5 dark:text-dark-text-secondary dark:hover:bg-white/10"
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
