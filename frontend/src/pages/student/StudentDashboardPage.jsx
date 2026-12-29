import { ArrowRight, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { GuardrailNotice } from '../../components/common/GuardrailNotice.jsx'
import { PurposeGroupTag } from '../../components/common/PurposeGroupTag.jsx'
import { SearchFilterBar } from '../../components/common/SearchFilterBar.jsx'
import { ServerCountdown } from '../../components/common/ServerCountdown.jsx'
import { QueueStatusBadge } from '../../components/common/StatusPill.jsx'
import { FacultyAvailabilityCard } from '../../components/queue/FacultyAvailabilityCard.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useStudentSync } from '../../context/StudentSyncContext.jsx'
import { getServerNowMs } from '../../services/api.js'
import { getDepartmentShortCode } from '../../utils/studentFormatters.js'

const HOME_FILTER_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'FREE', label: 'Free Now' },
  { key: 'CLOSING_SOON', label: 'Closing Soon' },
  { key: 'IN_CLASS', label: 'In Class' },
  { key: 'OFFLINE', label: 'Offline' },
]

function StudentIdentityStrip({ user, activeCount, maxQueues }) {
  const dept = getDepartmentShortCode(user?.department || '')
  const capReached = activeCount >= maxQueues

  return (
    <section
      aria-label="Student identity"
      className="flex items-center justify-between gap-3 rounded-lg border border-light-border-subtle bg-light-surface px-4 py-3 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="min-w-0">
        <h1 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
          {user?.full_name || 'Student'}
        </h1>
        <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {user?.roll_or_faculty_id || 'CAMPUS-ID'} · {dept}
        </p>
      </div>
      {/* Why: Show live X/2 active queue cap upfront so students know before hitting a 409 cap error. */}
      <span
        className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-label-sm ${
          capReached
            ? 'bg-light-accent-warm-subtle text-light-accent-warm-fg dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg'
            : 'bg-light-primary-subtle text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary'
        }`}
      >
        {activeCount}/{maxQueues} Queues
      </span>
    </section>
  )
}

function ActiveQueueHighlightCard({ entry }) {
  const isWaiting = entry.status === 'WAITING'
  const positionText =
    isWaiting && entry.position ? `#${entry.position} of ${Math.max(entry.total_waiting || 1, entry.position)}` : null

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-l-4 border-light-border-subtle border-l-light-accent-warm bg-light-surface p-4 dark:border-dark-border-subtle dark:border-l-dark-accent-warm dark:bg-dark-surface">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm uppercase tracking-wider text-light-primary dark:text-dark-primary">
          Active Live Queue
        </span>
        <QueueStatusBadge status={entry.status} />
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-title text-title-sm truncate text-light-text-primary dark:text-dark-text-primary">
            {entry.professor_name}
          </h2>
          <p className="font-mono text-mono-code mt-0.5 truncate text-light-text-secondary dark:text-dark-text-secondary">
            Cabin {entry.professor_cabin || 'TBD'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {positionText && (
            <p className="font-mono text-title-sm whitespace-nowrap font-semibold text-light-primary dark:text-dark-primary">
              {positionText}
            </p>
          )}
          <p className="font-body text-body-sm whitespace-nowrap text-light-text-secondary dark:text-dark-text-secondary">
            {isWaiting ? `~${entry.estimated_wait_mins}m wait` : 'Active now'}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-light-border-subtle pt-3 dark:border-dark-border-subtle">
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
        <Link
          to={entry.status === 'ON_THE_WAY' || entry.status === 'IN_MEETING' ? `/student/session/${entry.id}` : '/student/queues'}
          className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-md bg-light-primary px-3.5 py-2 font-label text-label-sm text-light-on-primary hover:bg-light-primary-hover dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
        >
          View Ticket
        </Link>
      </div>
    </section>
  )
}

function filterDashboardFaculty(facultyList, search, activeChip) {
  const needle = search.trim().toLowerCase()
  return facultyList.filter((prof) => {
    const matchesChip = activeChip === 'all' || prof.live_status === activeChip
    if (!matchesChip) return false
    if (!needle) return true
    const deptCode = getDepartmentShortCode(prof.department)
    const haystack = `${prof.full_name} ${prof.department} ${deptCode} ${prof.cabin_number || ''}`.toLowerCase()
    return haystack.includes(needle)
  })
}

function LiveFacultyFeed({ isInitialLoaded, filteredFaculty, onResetFilters, onJoinClick }) {
  return (
    <section aria-label="Live faculty availability" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <h2 className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">
          Live Faculty
        </h2>
        <Link
          to="/student/directory"
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap font-label text-label-sm text-light-primary hover:underline dark:text-dark-primary"
        >
          Directory <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
        </Link>
      </div>

      {!isInitialLoaded ? (
        <p className="font-body text-body-sm py-6 text-center text-light-text-secondary dark:text-dark-text-secondary">
          Loading live faculty availability...
        </p>
      ) : filteredFaculty.length === 0 ? (
        <EmptyStateCard
          icon={Users}
          title="No faculty match"
          message="Try clearing your search or switching the live status filter."
          actionLabel="Reset Filters"
          onAction={onResetFilters}
        />
      ) : (
        filteredFaculty.map((prof) => (
          <FacultyAvailabilityCard
            key={prof.id}
            professor={prof}
            onJoinClick={onJoinClick}
            showAvatar={false}
          />
        ))
      )}
    </section>
  )
}

/**
 * Screen S1 — Student Home Dashboard with live faculty cards, cap strip, and active ticket summary.
 */
export function StudentDashboardPage() {
  const { user } = useAuth()
  const { myQueues, facultyList, isOnline, justReconnected, isInitialLoaded, openJoinModal } = useStudentSync()
  const [search, setSearch] = useState('')
  const [activeChip, setActiveChip] = useState('all')

  const filteredFaculty = useMemo(
    () => filterDashboardFaculty(facultyList, search, activeChip),
    [facultyList, search, activeChip],
  )
  const featuredEntry = myQueues.active_session || myQueues.active_entries[0] || null
  // Why: Compare cooldown_until against server UTC offset rather than raw device Date.now().
  const cooldownActive = Boolean(myQueues.cooldown_until && Date.parse(myQueues.cooldown_until) > getServerNowMs())

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} />
      <StudentIdentityStrip user={user} activeCount={myQueues.active_count} maxQueues={myQueues.max_active_queues} />
      {cooldownActive && (
        <GuardrailNotice tone="warning" title="Missed-Turn Cooldown Active">
          Queue joins are paused for <ServerCountdown targetIso={myQueues.cooldown_until} compact showProgress={false} />.
        </GuardrailNotice>
      )}
      {featuredEntry && <ActiveQueueHighlightCard entry={featuredEntry} />}
      <SearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        chips={HOME_FILTER_CHIPS}
        activeChip={activeChip}
        onChipChange={setActiveChip}
      />
      <LiveFacultyFeed
        isInitialLoaded={isInitialLoaded}
        filteredFaculty={filteredFaculty}
        onResetFilters={() => { setSearch(''); setActiveChip('all') }}
        onJoinClick={openJoinModal}
      />
    </div>
  )
}
