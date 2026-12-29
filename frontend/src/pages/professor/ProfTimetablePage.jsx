import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { AddTimetableModal } from '../../components/professor/AddTimetableModal.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { cancelTimetableBlock } from '../../services/api.js'
import { TIMETABLE_DAYS, TIMETABLE_TYPES, getBlockTypeLabel } from '../../utils/professorFormatters.js'
import { formatTime12h } from '../../utils/studentFormatters.js'

function DayChipStrip({ selectedDay, onSelect }) {
  return (
    <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
      {TIMETABLE_DAYS.map((day) => {
        const active = selectedDay === day.value
        return (
          <button
            key={day.value}
            type="button"
            onClick={() => onSelect(day.value)}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-md border px-3 font-mono text-label-sm ${
              active
                ? 'border-transparent bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                : 'border-light-border-subtle bg-light-surface text-light-text-secondary dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-secondary'
            }`}
          >
            {day.short}
          </button>
        )
      })}
    </div>
  )
}

function TimetableBlockCard({ block, busy, onCancel }) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-mono-code text-light-text-secondary dark:text-dark-text-secondary">
            {formatTime12h(block.start_time)} – {formatTime12h(block.end_time)}
          </p>
          <h3 className={`font-title text-title-sm truncate ${block.is_cancelled ? 'line-through opacity-60' : ''}`}>
            {block.title}
          </h3>
          <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
            {getBlockTypeLabel(block.block_type)} · {block.room}
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-light-surface-chrome px-2.5 py-0.5 font-label text-label-sm text-light-text-secondary dark:bg-dark-surface-chrome dark:text-dark-text-secondary">
          {block.is_cancelled ? 'Cancelled' : block.booked_slots_count ? `${block.booked_slots_count} booked` : block.live_state}
        </span>
      </div>
      {block.is_cancelled && block.cancel_reason && (
        <p className="font-label text-label-sm text-light-accent-warm-fg dark:text-dark-accent-warm-fg">
          Reason: {block.cancel_reason}
        </p>
      )}
      {!block.is_cancelled && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onCancel(block)}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle px-3 font-label text-label-sm font-semibold text-light-accent-warm-fg disabled:opacity-60 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          Cancel Block
        </button>
      )}
    </article>
  )
}

/**
 * Screen P6 — Weekly Timetable & Office Hours manager (/professor/timetable).
 */
export function ProfTimetablePage() {
  const { user } = useAuth()
  const { scheduleBlocks, todayDayOfWeek, refreshAll } = useProfessorSync()
  const { showToast } = useToast()
  const { isSubmitting, runWithLock } = useSubmitLock()

  const [selectedDay, setSelectedDay] = useState(todayDayOfWeek)
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [addOpen, setAddOpen] = useState(false)

  const filteredBlocks = scheduleBlocks
    .filter((block) => block.day_of_week === selectedDay)
    .filter((block) => typeFilter === 'ALL' || block.block_type === typeFilter)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))

  const handleCancel = (block) => {
    void runWithLock(`cancel-block-${block.id}`, async () => {
      try {
        const res = await cancelTimetableBlock(block.id, 'Cancelled by faculty')
        showToast(`Block cancelled (${res.notified_students || 0} student notified).`, 'info')
        await refreshAll()
      } catch { /* Error toast handled centrally in api.js */ }
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-headline text-headline-md">Weekly Timetable</h1>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2} />
          Add Hours
        </button>
      </div>
      <DayChipStrip selectedDay={selectedDay} onSelect={setSelectedDay} />
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {TIMETABLE_TYPES.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setTypeFilter(opt.value)}
            className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-full border px-3 font-label text-label-sm ${
              typeFilter === opt.value
                ? 'border-light-primary bg-light-primary-subtle font-semibold text-light-primary dark:border-dark-primary dark:bg-dark-primary-subtle dark:text-dark-primary'
                : 'border-light-border-subtle bg-light-surface text-light-text-secondary dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-secondary'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {filteredBlocks.length === 0 ? (
        <EmptyStateCard
          title="No schedule blocks"
          message="No lectures, labs, or office hours match this day and filter."
          actionLabel="Add Office Hours"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredBlocks.map((block) => (
            <TimetableBlockCard
              key={block.id}
              block={block}
              busy={isSubmitting}
              onCancel={handleCancel}
            />
          ))}
        </div>
      )}
      <AddTimetableModal
        isOpen={addOpen}
        defaultDay={selectedDay}
        defaultRoom={user?.cabin_number}
        onClose={() => setAddOpen(false)}
      />
    </div>
  )
}
