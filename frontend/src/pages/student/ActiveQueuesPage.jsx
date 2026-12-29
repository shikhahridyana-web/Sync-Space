import { Calendar, Ticket } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { ActiveQueueTicketCard } from '../../components/queue/ActiveQueueTicketCard.jsx'
import { BookedSlotCard } from '../../components/queue/BookedSlotCard.jsx'
import { MockScenarioPanel } from '../../components/queue/MockScenarioPanel.jsx'
import { useStudentSync } from '../../context/StudentSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import {
  cancelSlot,
  flagCabinEmpty,
  getMySlots,
  leaveQueue,
  pauseQueue,
  resumeQueue,
} from '../../services/api.js'

const TAB_ACTIVE =
  'bg-light-primary text-light-on-primary font-semibold dark:bg-dark-primary dark:text-dark-on-primary'
const TAB_IDLE =
  'bg-light-primary-subtle border-[1.5px] border-light-primary text-light-text-primary font-semibold dark:bg-dark-primary-subtle dark:border-dark-primary dark:text-dark-text-primary'

function SectionSwitcher({ activeTab, queueCount, maxQueues, bookingCount, onChange }) {
  return (
    <div
      role="tablist"
      aria-label="Queue and booking sections"
      className="grid min-h-[44px] grid-cols-2 gap-1.5 rounded-md border border-light-border-subtle bg-light-surface p-1 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'queues'}
        onClick={() => onChange('queues')}
        className={`min-h-[38px] whitespace-nowrap rounded-sm px-2 py-1.5 font-label text-label-sm ${
          activeTab === 'queues' ? TAB_ACTIVE : TAB_IDLE
        }`}
      >
        Live Queues ({queueCount}/{maxQueues})
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'bookings'}
        onClick={() => onChange('bookings')}
        className={`min-h-[38px] whitespace-nowrap rounded-sm px-2 py-1.5 font-label text-label-sm ${
          activeTab === 'bookings' ? TAB_ACTIVE : TAB_IDLE
        }`}
      >
        Bookings ({bookingCount})
      </button>
    </div>
  )
}

/**
 * Screen S5 — Active & Paused live queues + Scheduled Bookings + USE_MOCK simulator panel.
 */
export function ActiveQueuesPage() {
  const { myQueues, isOnline, justReconnected, refreshAll } = useStudentSync()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { isActionPending, runWithLock } = useSubmitLock()
  const [activeTab, setActiveTab] = useState('queues')
  const [bookings, setBookings] = useState([])

  const loadBookings = useCallback(async () => {
    try {
      const res = await getMySlots({ suppressToast: true })
      setBookings(Array.isArray(res.bookings) ? res.bookings : [])
    } catch { /* Keep previous bookings while offline. */ }
  }, [])

  useEffect(() => {
    void loadBookings()
  }, [loadBookings, myQueues.server_time_utc])

  const handleRefreshBoth = async () => {
    await Promise.all([refreshAll(), loadBookings()])
  }

  const handleLeave = (entryId) =>
    // Why: Double-tap submit lock prevents rapid duplicate leave actions that trigger spam rate limits.
    runWithLock(`leave-${entryId}`, async () => {
      try {
        await leaveQueue(entryId)
        showToast('Left queue.', 'info')
        await refreshAll()
      } catch { /* Handled by ToastContext. */ }
    })

  const handlePause = (entryId) =>
    runWithLock(`pause-${entryId}`, async () => {
      try {
        await pauseQueue(entryId)
        showToast('Queue paused.', 'info')
        await refreshAll()
      } catch { /* Handled by ToastContext. */ }
    })

  const handleResume = (entryId) =>
    runWithLock(`resume-${entryId}`, async () => {
      try {
        await resumeQueue(entryId)
        showToast('Queue resumed.', 'success')
        await refreshAll()
      } catch { /* 409 QUEUE_CAP_EXCEEDED toast emitted centrally. */ }
    })

  const handleFlagEmpty = (profId) =>
    runWithLock(`flag-${profId}`, async () => {
      try {
        await flagCabinEmpty(profId)
        showToast('Cabin Empty? flag sent to faculty for check-in.', 'success')
      } catch { /* Handled by ToastContext. */ }
    })

  const handleCancelSlot = (slotId) =>
    runWithLock(`cancel-slot-${slotId}`, async () => {
      try {
        await cancelSlot(slotId, 'Cancelled by student')
        showToast('Scheduled booking cancelled.', 'info')
        await loadBookings()
      } catch { /* Handled by ToastContext. */ }
    })

  const allQueueEntries = [...myQueues.active_entries, ...myQueues.paused_entries]

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} alwaysShowOnline />
      <SectionSwitcher
        activeTab={activeTab}
        queueCount={myQueues.active_count}
        maxQueues={myQueues.max_active_queues}
        bookingCount={bookings.length}
        onChange={setActiveTab}
      />

      {activeTab === 'queues' ? (
        <section aria-label="Live queues" className="flex flex-col gap-3">
          {allQueueEntries.length === 0 ? (
            <EmptyStateCard
              icon={Ticket}
              title="No active queues"
              message="Browse live faculty availability to join a smart cabin queue."
              actionLabel="Browse Directory"
              onAction={() => navigate('/student/directory')}
            />
          ) : (
            allQueueEntries.map((entry) => (
              <ActiveQueueTicketCard
                key={entry.id}
                entry={entry}
                isActionPending={isActionPending}
                onLeave={handleLeave}
                onPause={handlePause}
                onResume={handleResume}
                onFlagEmpty={handleFlagEmpty}
              />
            ))
          )}
        </section>
      ) : (
        <section aria-label="Scheduled bookings" className="flex flex-col gap-3">
          {bookings.length === 0 ? (
            <EmptyStateCard
              icon={Calendar}
              title="No booked slots yet"
              message="Reserve a weekly office-hour slot for a guaranteed meeting window."
              actionLabel="Book with Prof. Sen"
              onAction={() => navigate('/student/book/11')}
            />
          ) : (
            bookings.map((booking) => (
              <BookedSlotCard
                key={booking.id}
                booking={booking}
                isCancelling={isActionPending(`cancel-slot-${booking.id}`)}
                onCancel={handleCancelSlot}
              />
            ))
          )}
        </section>
      )}

      <MockScenarioPanel onRefresh={handleRefreshBoth} />
    </div>
  )
}
