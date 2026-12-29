import { ArrowUpDown, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ConnectionSyncBanner } from '../../components/common/ConnectionSyncBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { SearchFilterBar } from '../../components/common/SearchFilterBar.jsx'
import { FacultyAvailabilityCard } from '../../components/queue/FacultyAvailabilityCard.jsx'
import { useStudentSync } from '../../context/StudentSyncContext.jsx'
import { getFacultyList } from '../../services/api.js'
import { DEPARTMENT_OPTIONS } from '../../utils/studentFormatters.js'

const DIRECTORY_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'FREE', label: 'Free Now' },
  { key: 'OPEN_QUEUE', label: 'Queue Open' },
  { key: 'SLOTS', label: 'Weekly Slots' },
  { key: 'IN_CLASS', label: 'In Class' },
]

function buildDirectoryQuery({ search, department, chip, sortBy }) {
  const query = {}
  if (search.trim()) query.search = search.trim()
  if (department) query.department = department
  if (chip === 'FREE' || chip === 'IN_CLASS') query.status = chip
  if (chip === 'OPEN_QUEUE') query.queue_open = true
  if (sortBy === 'wait') query.sort = 'wait'
  return query
}

/**
 * Screen S2 — Full searchable and filterable Faculty Directory using GET /api/faculty.
 */
export function FacultyDirectoryPage() {
  const { isOnline, justReconnected, facultyList: syncedFaculty, openJoinModal } = useStudentSync()
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('')
  const [activeChip, setActiveChip] = useState('all')
  const [sortBy, setSortBy] = useState('wait')
  const [results, setResults] = useState(syncedFaculty)
  const [hasLoaded, setHasLoaded] = useState(syncedFaculty.length > 0)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    let active = true
    // Why: Only flag loading on initial mount or filter change — avoid unmounting empty-state buttons during 5s background syncs.
    if (!hasLoaded) setIsLoading(true)
    const query = buildDirectoryQuery({ search, department, chip: activeChip, sortBy })
    getFacultyList(query, { suppressToast: true })
      .then((res) => {
        if (!active) return
        let list = Array.isArray(res.faculty) ? res.faculty : []
        if (activeChip === 'SLOTS') list = list.filter((item) => item.open_slots_count > 0)
        if (sortBy === 'name') list.sort((a, b) => a.full_name.localeCompare(b.full_name))
        setResults(list)
        setHasLoaded(true)
      })
      .catch(() => {})
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [search, department, activeChip, sortBy, syncedFaculty, hasLoaded])

  const resetFilters = () => {
    setSearch('')
    setDepartment('')
    setActiveChip('all')
  }

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} />
      <SearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        chips={DIRECTORY_CHIPS}
        activeChip={activeChip}
        onChipChange={setActiveChip}
        department={department}
        departments={DEPARTMENT_OPTIONS}
        onDepartmentChange={setDepartment}
      />

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <p className="font-body text-body-sm min-w-0 truncate text-light-text-secondary dark:text-dark-text-secondary">
          {isLoading ? 'Refreshing directory...' : `Showing ${results.length} faculty`}
        </p>
        <button
          type="button"
          onClick={() => setSortBy((prev) => (prev === 'wait' ? 'name' : 'wait'))}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-2 font-label text-label-sm text-light-primary hover:bg-light-primary-subtle dark:text-dark-primary dark:hover:bg-dark-primary-subtle"
        >
          <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.8} />
          {sortBy === 'wait' ? 'Shortest Wait' : 'Name A–Z'}
        </button>
      </div>

      {results.length === 0 && !isLoading ? (
        <EmptyStateCard
          icon={Users}
          title="No faculty found"
          message="No professors matched your current search and department filters."
          actionLabel="Clear Filters"
          onAction={resetFilters}
        />
      ) : (
        <section aria-label="Faculty directory results" className="flex flex-col gap-3">
          {results.map((prof) => (
            <FacultyAvailabilityCard key={prof.id} professor={prof} onJoinClick={openJoinModal} />
          ))}
        </section>
      )}
    </div>
  )
}
