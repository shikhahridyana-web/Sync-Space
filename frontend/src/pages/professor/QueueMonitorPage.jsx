import { PhoneCall, Plus, Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { CalledOrArrivalCard } from '../../components/professor/CalledOrArrivalCard.jsx'
import { ProfMockScenarioPanel } from '../../components/professor/ProfMockScenarioPanel.jsx'
import { QueueModeSwitch } from '../../components/professor/QueueModeSwitch.jsx'
import { WaitingQueueRow } from '../../components/professor/WaitingQueueRow.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useProfessorSync } from '../../context/ProfessorSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import {
  callStudent,
  markNoShow,
  markUnreachable,
  reorderQueue,
  startMeeting,
  updateQueueMode,
} from '../../services/api.js'
import { QUEUE_FILTER_OPTIONS } from '../../utils/professorFormatters.js'

function FilterAndWalkInRow({ filter, waiting, onSelectFilter, onAddWalkIn }) {
  return (
    <div className="flex items-center gap-2">
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
        {QUEUE_FILTER_OPTIONS.map((opt) => {
          const count = opt.value === 'ALL'
            ? waiting.length
            : waiting.filter((row) => row.purpose === opt.value).length
          const active = filter === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onSelectFilter(opt.value)}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3 font-label text-label-sm ${
                active
                  ? 'border-transparent bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'border-light-border-subtle bg-light-surface text-light-text-secondary dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-secondary'
              }`}
            >
              {opt.label} ({count})
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={onAddWalkIn}
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-light-primary-subtle px-2.5 font-label text-label-sm font-semibold text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary"
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
        Walk-In
      </button>
    </div>
  )
}

function PriorityNoteInput({ value, onChange }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        Reorder Reason (visible to students as priority note)
      </span>
      <input
        type="text"
        maxLength={140}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Order updated by faculty"
        className="min-h-[40px] rounded-md border border-light-border-subtle bg-light-surface px-3 font-body text-body-sm text-light-text-primary focus:border-light-primary focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:focus:border-dark-primary"
      />
    </label>
  )
}

function PausedEntriesSection({ paused }) {
  if (!paused || paused.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-title text-title-sm text-light-text-secondary dark:text-dark-text-secondary">
        Paused ({paused.length})
      </h2>
      {paused.map((entry) => (
        <div
          key={entry.id}
          className="flex items-center justify-between gap-2 rounded-md border border-light-border-subtle bg-light-surface-subtle px-3 py-2.5 dark:border-dark-border-subtle dark:bg-dark-surface-subtle"
        >
          <span className="font-body text-body-sm truncate">{entry.student_name}</span>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-light-status-closing-soon-bg px-2.5 py-0.5 font-label text-label-sm text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg">
            Paused
          </span>
        </div>
      ))}
    </section>
  )
}

function useQueueMonitorActions(refreshAll, waitingEntries, priorityNote) {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { isSubmitting, runWithLock } = useSubmitLock()

  const runAction = (key, task, successMessage) =>
    runWithLock(key, async () => {
      try {
        await task()
        if (successMessage) showToast(successMessage, 'success')
        await refreshAll()
      } catch { /* Error toast handled centrally in api.js */ }
    })

  return {
    busy: isSubmitting,
    setMode: (mode) => runAction('queue-mode', () => updateQueueMode(mode), `Queue set to ${mode.replace('_', ' ')}.`),
    call: (entry) => runAction(`call-${entry.id}`, () => callStudent(entry.id), `Called ${entry.student_name}.`),
    start: (entry) => runAction(`start-${entry.id}`, async () => {
      await startMeeting(entry.id)
      navigate('/professor/meeting')
    }, `Meeting started with ${entry.student_name}.`),
    noShow: (entry) => runAction(`noshow-${entry.id}`, () => markNoShow(entry.id), `Marked ${entry.student_name} as No-Show.`),
    skipUnreachable: (entry) => runAction(`skip-${entry.id}`, async () => {
      await markUnreachable(entry.id)
      const next = waitingEntries[0]
      if (next) await callStudent(next.id)
    }, 'Skipped unreachable student.'),
    move: (fromIndex, delta) => {
      const targetIndex = fromIndex + delta
      if (targetIndex < 0 || targetIndex >= waitingEntries.length) return
      const nextOrder = [...waitingEntries]
      const [moved] = nextOrder.splice(fromIndex, 1)
      nextOrder.splice(targetIndex, 0, moved)
      const note = priorityNote.trim() || 'Order updated by faculty'
      void runAction(
        'reorder-queue',
        // Why: Contract field name in docs/API_SPEC.md is priority_note (verbatim).
        () => reorderQueue({ ordered_entry_ids: nextOrder.map((row) => row.id), priority_note: note }),
        'Queue order updated with student notice.',
      )
    },
  }
}

/**
 * Screen P3 — Live Queue Monitor with mode drain switch, Call Next, countdowns, reorder, and walk-ins.
 */
export function QueueMonitorPage() {
  const { user } = useAuth()
  const {
    professor, active_meeting: activeMeeting, called_or_on_the_way: calledEntry,
    waiting_entries: waiting = [], paused_entries: paused = [],
    isOnline, justReconnected, refreshAll, openWalkInModal,
  } = useProfessorSync()
  const [filter, setFilter] = useState('ALL')
  const [priorityNote, setPriorityNote] = useState('Order updated by faculty')
  const actions = useQueueMonitorActions(refreshAll, waiting, priorityNote)

  const filtered = filter === 'ALL' ? waiting : waiting.filter((entry) => entry.purpose === filter)
  const canCallNext = !activeMeeting && !calledEntry && waiting.length > 0

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} alwaysShowOnline />
      <QueueModeSwitch
        mode={professor?.queue_mode || 'OPEN'}
        disabled={actions.busy}
        onChange={actions.setMode}
      />
      <FilterAndWalkInRow
        filter={filter}
        waiting={waiting}
        onSelectFilter={setFilter}
        onAddWalkIn={openWalkInModal}
      />
      <button
        type="button"
        disabled={!canCallNext || actions.busy}
        onClick={() => waiting[0] && actions.call(waiting[0])}
        className="cta-sheen inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary hover:bg-light-primary-hover disabled:cursor-not-allowed disabled:opacity-55 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        <PhoneCall className="h-4 w-4 shrink-0" strokeWidth={1.8} />
        {waiting[0] ? `Call Next · ${waiting[0].student_name}` : 'Call Next'}
      </button>
      <CalledOrArrivalCard
        entry={calledEntry}
        acceptWindowSec={user?.accept_window_sec || 120}
        arrivalWindowSec={user?.arrival_window_sec || 240}
        busy={actions.busy}
        onStartMeeting={actions.start}
        onMarkNoShow={actions.noShow}
        onSkipUnreachable={actions.skipUnreachable}
      />
      {waiting.length > 1 && <PriorityNoteInput value={priorityNote} onChange={setPriorityNote} />}
      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={Users}
          title="No waiting students"
          message={filter === 'ALL' ? 'Share your Cabin Door QR or add a Walk-In guest.' : 'No students match this purpose filter.'}
          actionLabel="Add Walk-In Guest"
          onAction={openWalkInModal}
        />
      ) : (
        <section className="flex flex-col gap-2.5" aria-label="Waiting queue">
          {filtered.map((entry) => {
            const realIndex = waiting.findIndex((row) => row.id === entry.id)
            return (
              <WaitingQueueRow
                key={entry.id}
                entry={entry}
                index={realIndex}
                total={waiting.length}
                busy={actions.busy}
                canCall={!activeMeeting && !calledEntry}
                onCall={() => actions.call(entry)}
                onMoveUp={() => actions.move(realIndex, -1)}
                onMoveDown={() => actions.move(realIndex, 1)}
              />
            )
          })}
        </section>
      )}
      <PausedEntriesSection paused={paused} />
      <ProfMockScenarioPanel onRefresh={refreshAll} />
    </div>
  )
}
