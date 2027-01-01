import { CalendarClock, Check, FlaskConical, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ColdStartBanner } from '../../components/common/ColdStartBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { GuardrailNotice } from '../../components/common/GuardrailNotice.jsx'
import { StatusPill } from '../../components/common/StatusPill.jsx'
import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { USE_MOCK, bookSlot, getFacultySlots, getProfessor, getServerNowMs } from '../../services/api.js'
import { mockSimulateSlotTaken } from '../../services/mockData.js'
import {
  PURPOSE_OPTIONS,
  formatDayTileParts,
  formatShortDate,
  formatTime12h,
} from '../../utils/studentFormatters.js'

function ProfessorStrip({ professor }) {
  return (
    <section className="flex items-center justify-between gap-2.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-primary-subtle font-title text-title-sm text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
          {professor.avatar_initials || 'PR'}
        </span>
        <div className="min-w-0">
          <h2 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {professor.full_name}
          </h2>
          <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
            Cabin {professor.cabin_number || 'TBD'}
          </p>
        </div>
      </div>
      <StatusPill status={professor.live_status} />
    </section>
  )
}

function DaySelectorStrip({ dates, selectedDate, onSelect }) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Select date">
      {dates.map((isoDate) => {
        const { day, num } = formatDayTileParts(isoDate)
        const active = selectedDate === isoDate
        return (
          <button
            key={isoDate}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(isoDate)}
            className={`flex min-h-[68px] w-[62px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 transition-transform active:scale-[0.97] ${
              active
                ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary'
                : 'border-light-border-subtle bg-light-surface text-light-text-primary dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary'
            }`}
          >
            <span className="font-label text-label-sm opacity-85">{day}</span>
            <span className="font-mono text-title-sm font-semibold tabular-nums">{num}</span>
          </button>
        )
      })}
    </div>
  )
}

// Why: Backend GET /api/slots/faculty/{prof_id} returns conflict_details as a formatted string;
// keep an object fallback only if a legacy payload shape is ever passed.
function formatSlotConflictText(slot) {
  const info = slot?.conflict_details
  if (typeof info === 'string' && info.trim() !== '') {
    return info
  }
  if (info && typeof info === 'object') {
    const profName = info.professor_name || 'another booking'
    return `Conflicts with ${profName} at ${formatTime12h(info.start_time)}`
  }
  return 'Conflicts with another booked slot'
}

function SlotConflictRow({ slot, timeRange }) {
  return (
    <div className="flex items-center justify-between gap-2 bg-light-surface-subtle/70 p-4 dark:bg-dark-surface-subtle/70">
      <div className="min-w-0 border-l-4 border-l-light-accent-warm-fg pl-2.5 dark:border-l-dark-accent-warm">
        <p className="font-mono text-mono-code whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
          {timeRange}
        </p>
        {/* Why: Warn student proactively about overlapping bookings across faculty cabins. */}
        <p className="font-body text-body-sm mt-0.5 break-words text-light-accent-warm-fg dark:text-dark-accent-warm-fg">
          {formatSlotConflictText(slot)}
        </p>
      </div>
      <span className="shrink-0 whitespace-nowrap rounded-full bg-light-accent-warm-subtle px-2.5 py-1 font-label text-label-sm text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg">
        Conflict
      </span>
    </div>
  )
}

function SlotUnavailableRow({ slot, timeRange, isBookedByMe }) {
  const isCancelled = String(slot.status).startsWith('CANCELLED')
  const subtitle = isBookedByMe ? 'Booked by you' : isCancelled ? 'Cancelled' : 'Slot just taken'
  const pillLabel = isBookedByMe ? 'Booked' : isCancelled ? 'Cancelled' : 'Taken'

  return (
    <div className="flex items-center justify-between gap-2 bg-light-surface-subtle/60 p-4 dark:bg-dark-surface-subtle/60">
      <div className="min-w-0">
        <p className={`font-mono text-mono-code whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary ${!isBookedByMe ? 'line-through' : ''}`}>
          {timeRange}
        </p>
        <p className="font-body text-body-sm mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {subtitle}
        </p>
      </div>
      <span
        className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-label text-label-sm ${
          isBookedByMe
            ? 'bg-light-status-free-bg text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg'
            : 'bg-light-status-closing-soon-bg text-light-status-closing-soon-fg dark:bg-dark-status-closing-soon-bg dark:text-dark-status-closing-soon-fg'
        }`}
      >
        {pillLabel}
      </span>
    </div>
  )
}

function SlotRowItem({ slot, isSelected, onSelect }) {
  const timeRange = `${formatTime12h(slot.start_time)} – ${formatTime12h(slot.end_time)}`
  const isBookedByMe = slot.is_booked_by_me && slot.status === 'BOOKED'
  if (slot.status === 'OPEN' && slot.has_my_conflict) return <SlotConflictRow slot={slot} timeRange={timeRange} />
  if (slot.status !== 'OPEN') return <SlotUnavailableRow slot={slot} timeRange={timeRange} isBookedByMe={isBookedByMe} />

  return (
    <button
      type="button"
      onClick={() => onSelect(slot)}
      className={`flex w-full items-center justify-between gap-2 p-4 text-left transition-colors ${
        isSelected
          ? 'bg-light-primary-subtle/45 dark:bg-dark-primary-subtle/50'
          : 'hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle'
      }`}
    >
      <div className="min-w-0">
        <p className="font-mono text-mono-code whitespace-nowrap font-semibold text-light-text-primary dark:text-dark-text-primary">
          {timeRange}
        </p>
        <p className="font-body text-body-sm mt-0.5 text-light-text-secondary dark:text-dark-text-secondary">
          30 min · Office Hours
        </p>
      </div>
      <span
        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 font-label text-label-sm ${
          isSelected
            ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
            : 'border border-light-primary bg-light-surface text-light-primary dark:border-dark-primary dark:bg-dark-surface dark:text-dark-primary'
        }`}
      >
        {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
        {isSelected ? 'Selected' : 'Select'}
      </span>
    </button>
  )
}

function SlotPurposeStrip({ value, onChange }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
      <div className="flex items-center justify-between">
        <span className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">Visit Purpose</span>
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Required</span>
      </div>
      {/* Why: Wrap purpose chips so all 5 options remain visible at 375px with zero clipped edges. */}
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Slot visit purpose">
        {PURPOSE_OPTIONS.map((opt) => {
          const active = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 font-label text-label-sm ${
                active
                  ? 'border-light-primary bg-light-primary text-light-on-primary dark:border-dark-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'border-light-border-subtle bg-light-surface text-light-text-secondary dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-secondary'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}

function useWeeklySlotData(profId) {
  const [professor, setProfessor] = useState(null)
  const [slots, setSlots] = useState([])
  const [selectedDate, setSelectedDate] = useState('')
  const [loadError, setLoadError] = useState(null)

  const loadSlots = useCallback(async () => {
    setLoadError(null)
    try {
      // Why: Query from server UTC date so device clock timezone offsets never skip today's open slots.
      const todayIso = new Date(getServerNowMs()).toISOString().slice(0, 10)
      const [profRes, slotsRes] = await Promise.all([
        getProfessor(profId, { suppressToast: true }),
        getFacultySlots(profId, { from_date: todayIso, days: 7 }, { suppressToast: true }),
      ])
      setProfessor(profRes.professor)
      const list = Array.isArray(slotsRes.slots) ? slotsRes.slots : []
      setSlots(list)
      setSelectedDate((curr) => curr || list[0]?.slot_date || '')
    } catch (err) {
      setLoadError(err?.message || 'Unable to load weekly slots right now.')
    }
  }, [profId])

  useEffect(() => {
    void loadSlots()
  }, [loadSlots])

  return { professor, slots, selectedDate, setSelectedDate, loadError, loadSlots }
}

async function submitSlotBooking({ selectedSlot, purpose, showToast, loadSlots, setSelectedSlotId, setConflictBanner }) {
  try {
    await bookSlot(selectedSlot.id, { purpose, purpose_note: '', group_size: 1, teammates: [] }, { suppressToast: true })
    showToast(`Reserved ${formatShortDate(selectedSlot.slot_date)} · ${formatTime12h(selectedSlot.start_time)}.`, 'success')
    setSelectedSlotId(null)
    await loadSlots()
  } catch (err) {
    if (err?.code === 'SLOT_TAKEN') {
      showToast('Slot just taken by another student. Refreshing slots.', 'warning', { status: 409, code: 'SLOT_TAKEN' })
      setConflictBanner('Slot just taken — list refreshed with latest availability.')
      setSelectedSlotId(null)
      await loadSlots()
      return
    }
    if (err?.code === 'SLOT_OVERLAP') {
      showToast('You already have another slot at this overlapping time.', 'warning', { status: 409, code: 'SLOT_OVERLAP' })
      setConflictBanner(err.message)
      return
    }
    showToast(err?.message || 'Unable to book slot.', 'destructive')
  }
}

function ReserveSlotFooter({ selectedSlot, isSubmitting, onReserve }) {
  return (
    <footer className="fixed bottom-0 left-1/2 z-40 w-full max-w-md -translate-x-1/2 border-t border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface-chrome">
      <button
        type="button"
        disabled={!selectedSlot || isSubmitting}
        onClick={onReserve}
        className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary transition-transform hover:bg-light-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        {isSubmitting && <Loader2 className="h-4 w-4" style={{ animation: 'spinLinear 900ms linear infinite' }} />}
        <span className="truncate">
          {selectedSlot
            ? `Reserve ${formatShortDate(selectedSlot.slot_date)} · ${formatTime12h(selectedSlot.start_time)}`
            : 'Select an open slot'}
        </span>
      </button>
    </footer>
  )
}

function WeeklySlotList({ visibleSlots, selectedSlotId, onSelectSlot, onFallbackNavigate }) {
  if (visibleSlots.length === 0) {
    return (
      <EmptyStateCard
        icon={CalendarClock}
        title="No slots for this day"
        message="Choose another date or check back when faculty opens new hours."
        actionLabel="View My Bookings"
        onAction={onFallbackNavigate}
      />
    )
  }
  return (
    <section className="divide-y divide-light-border-subtle overflow-hidden rounded-lg border border-light-border-subtle bg-light-surface dark:divide-dark-border-subtle dark:border-dark-border-subtle dark:bg-dark-surface">
      {visibleSlots.map((slot) => (
        <SlotRowItem key={slot.id} slot={slot} isSelected={slot.id === selectedSlotId} onSelect={onSelectSlot} />
      ))}
    </section>
  )
}

function MockSlotTakenRaceButton({ selectedSlot, onSimulateRace }) {
  // Why: Hide the mock 409 slot-race simulator completely when connected to the live FastAPI backend.
  if (!USE_MOCK) return null
  if (!selectedSlot) return null
  return (
    <button
      type="button"
      onClick={onSimulateRace}
      className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-md border border-dashed border-light-border-strong bg-light-surface-subtle px-3 font-label text-label-sm text-light-text-secondary dark:border-dark-border-strong dark:bg-dark-surface-subtle dark:text-dark-text-secondary"
    >
      <FlaskConical className="h-3.5 w-3.5 text-light-primary dark:text-dark-primary" />
      Simulate Slot Taken Race (409 · USE_MOCK)
    </button>
  )
}

function WeeklySlotMainContent({
  professor, loadError, uniqueDates, selectedDate, conflictBanner,
  visibleSlots, selectedSlotId, selectedSlot, purpose,
  onSelectDate, onSelectSlot, onChangePurpose, onSimulateRace, onFallbackNavigate,
}) {
  if (loadError) {
    return (
      <EmptyStateCard
        icon={CalendarClock}
        title="Unable to load slots"
        message={loadError}
        actionLabel="Back to Directory"
        onAction={onFallbackNavigate}
      />
    )
  }
  return (
    <>
      {professor && <ProfessorStrip professor={professor} />}
      {uniqueDates.length > 0 && (
        <DaySelectorStrip dates={uniqueDates} selectedDate={selectedDate} onSelect={onSelectDate} />
      )}
      {conflictBanner && <GuardrailNotice tone="warning">{conflictBanner}</GuardrailNotice>}
      <WeeklySlotList
        visibleSlots={visibleSlots}
        selectedSlotId={selectedSlotId}
        onSelectSlot={onSelectSlot}
        onFallbackNavigate={onFallbackNavigate}
      />
      <SlotPurposeStrip value={purpose} onChange={onChangePurpose} />
      <MockSlotTakenRaceButton selectedSlot={selectedSlot} onSimulateRace={onSimulateRace} />
    </>
  )
}

/**
 * Screen S4 — Weekly Slot Booking with conflict badges, submit lock, and 409 slot-taken refresh.
 */
export function BookWeeklySlotPage() {
  const { profId } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { isSubmitting, runWithLock } = useSubmitLock()
  const { professor, slots, selectedDate, setSelectedDate, loadError, loadSlots } = useWeeklySlotData(profId)
  const [selectedSlotId, setSelectedSlotId] = useState(null)
  const [purpose, setPurpose] = useState('DOUBT')
  const [conflictBanner, setConflictBanner] = useState(null)

  const uniqueDates = useMemo(() => [...new Set(slots.map((s) => s.slot_date))].sort(), [slots])
  const visibleSlots = useMemo(
    () => slots.filter((s) => !selectedDate || s.slot_date === selectedDate),
    [slots, selectedDate],
  )
  const selectedSlot = slots.find((s) => s.id === selectedSlotId) || null

  const handleReserve = () => {
    if (!selectedSlot) return
    setConflictBanner(null)
    // Why: Double-tap submit lock plus instant refresh on 409 SLOT_TAKEN handles concurrent slot races cleanly.
    void runWithLock(`book-slot-${selectedSlot.id}`, () =>
      submitSlotBooking({ selectedSlot, purpose, showToast, loadSlots, setSelectedSlotId, setConflictBanner }),
    )
  }

  const handleSimulateRace = () => {
    if (!selectedSlot) return
    mockSimulateSlotTaken(selectedSlot.id)
    showToast('Another student just claimed that slot in mock state. Tap Reserve to test 409!', 'info')
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <SubPageHeader title="Book Weekly Slot" fallbackPath="/student/queues" />
      <ColdStartBanner stickyTopClass="top-[52px]" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-[118px]">
        <WeeklySlotMainContent
          professor={professor}
          loadError={loadError}
          uniqueDates={uniqueDates}
          selectedDate={selectedDate}
          conflictBanner={conflictBanner}
          visibleSlots={visibleSlots}
          selectedSlotId={selectedSlotId}
          selectedSlot={selectedSlot}
          purpose={purpose}
          onSelectDate={(d) => { setSelectedDate(d); setSelectedSlotId(null) }}
          onSelectSlot={(chosen) => setSelectedSlotId(chosen.id)}
          onChangePurpose={setPurpose}
          onSimulateRace={handleSimulateRace}
          onFallbackNavigate={() => navigate(loadError ? '/student/directory' : '/student/queues')}
        />
      </main>
      <ReserveSlotFooter selectedSlot={selectedSlot} isSubmitting={isSubmitting} onReserve={handleReserve} />
      <ToastViewport />
    </div>
  )
}
