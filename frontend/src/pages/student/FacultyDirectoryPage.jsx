import { ArrowUpDown, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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

function useDirectorySearch(syncedFaculty) {
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('')
  const [activeChip, setActiveChip] = useState('all')
  const [sortBy, setSortBy] = useState('wait')
  const [results, setResults] = useState(syncedFaculty)
  const [isLoading, setIsLoading] = useState(false)
  const hasLoadedRef = useRef(syncedFaculty.length > 0)

  useEffect(() => {
    let active = true
    // Why: Track initial hydration in a ref so flipping loaded state never triggers a duplicate mount fetch.
    if (!hasLoadedRef.current) setIsLoading(true)
    const query = buildDirectoryQuery({ search, department, chip: activeChip, sortBy })
    getFacultyList(query, { suppressToast: true })
      .then((res) => {
        if (!active) return
        const rawList = Array.isArray(res.faculty) ? res.faculty : []
        let list = activeChip === 'SLOTS' ? rawList.filter((item) => item.open_slots_count > 0) : [...rawList]
        if (sortBy === 'name') list.sort((a, b) => a.full_name.localeCompare(b.full_name))
        hasLoadedRef.current = true
        setResults(list)
      })
      .catch(() => {})
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [search, department, activeChip, sortBy, syncedFaculty])

  const resetFilters = () => {
    setSearch('')
    setDepartment('')
    setActiveChip('all')
  }

  return { search, setSearch, department, setDepartment, activeChip, setActiveChip, sortBy, setSortBy, results, isLoading, resetFilters }
}

function DirectoryResultToolbar({ count, isLoading, sortBy, onToggleSort }) {
  return (
    <div className="flex items-center justify-between gap-2 pt-0.5">
      <p className="font-body text-body-sm min-w-0 truncate text-light-text-secondary dark:text-dark-text-secondary">
        {isLoading ? 'Refreshing directory...' : `Showing ${count} faculty`}
      </p>
      <button
        type="button"
        onClick={onToggleSort}
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-2 font-label text-label-sm text-light-primary hover:bg-light-primary-subtle dark:text-dark-primary dark:hover:bg-dark-primary-subtle"
      >
        <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.8} />
        {sortBy === 'wait' ? 'Shortest Wait' : 'Name A–Z'}
      </button>
    </div>
  )
}

/**
 * Screen S2 — Full searchable and filterable Faculty Directory using GET /api/faculty.
 */
export function FacultyDirectoryPage() {
  const { isOnline, justReconnected, facultyList, openJoinModal } = useStudentSync()
  const directory = useDirectorySearch(facultyList)

  return (
    <div className="flex flex-col gap-3">
      <ConnectionSyncBanner isOnline={isOnline} justReconnected={justReconnected} />
      <SearchFilterBar
        searchValue={directory.search}
        onSearchChange={directory.setSearch}
        chips={DIRECTORY_CHIPS}
        activeChip={directory.activeChip}
        onChipChange={directory.setActiveChip}
        department={directory.department}
        departments={DEPARTMENT_OPTIONS}
        onDepartmentChange={directory.setDepartment}
      />
      <DirectoryResultToolbar
        count={directory.results.length}
        isLoading={directory.isLoading}
        sortBy={directory.sortBy}
        onToggleSort={() => directory.setSortBy((prev) => (prev === 'wait' ? 'name' : 'wait'))}
      />
      {directory.results.length === 0 && !directory.isLoading ? (
        <EmptyStateCard
          icon={Users}
          title="No faculty found"
          message="No professors matched your current search and department filters."
          actionLabel="Clear Filters"
          onAction={directory.resetFilters}
        />
      ) : (
        <section aria-label="Faculty directory results" className="flex flex-col gap-3">
          {directory.results.map((prof) => (
            <FacultyAvailabilityCard key={prof.id} professor={prof} onJoinClick={openJoinModal} />
          ))}
        </section>
      )}
    </div>
  )
}
