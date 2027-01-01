import { Search, X } from 'lucide-react'

const CHIP_ACTIVE =
  'bg-light-primary text-light-on-primary border border-transparent dark:bg-dark-primary dark:text-dark-on-primary'
const CHIP_IDLE =
  'bg-light-surface text-light-text-secondary border border-light-border-subtle hover:bg-light-surface-subtle dark:bg-dark-surface dark:text-dark-text-secondary dark:border-dark-border-subtle dark:hover:bg-dark-surface-subtle'

function FilterChipRail({ chips, activeChip, onChipChange }) {
  if (!chips || chips.length === 0) return null
  return (
    <div
      className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto pb-0.5"
      role="group"
      aria-label="Filter faculty"
    >
      {chips.map((chip) => {
        const isActive = activeChip === chip.key
        return (
          <button
            key={chip.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChipChange(chip.key)}
            className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 font-label text-label-sm transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
              isActive ? CHIP_ACTIVE : CHIP_IDLE
            }`}
          >
            {chip.label}
          </button>
        )
      })}
    </div>
  )
}

function SearchInputBox({ searchValue, onSearchChange, placeholder }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-light-text-secondary dark:text-dark-text-secondary"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <input
        id="faculty-search-input"
        name="faculty_search"
        type="search"
        value={searchValue}
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`min-h-[44px] w-full rounded-md border border-light-border-subtle bg-light-surface pl-9 font-body text-body-md text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle ${
          searchValue ? 'pr-9' : 'pr-3'
        }`}
      />
      {searchValue && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          aria-label="Clear search"
          className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-light-text-secondary hover:bg-light-surface-subtle dark:text-dark-text-secondary dark:hover:bg-dark-surface-subtle"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

function DepartmentSelect({ department, departments, onDepartmentChange }) {
  if (!onDepartmentChange || departments.length === 0) return null
  return (
    <select
      id="faculty-department-select"
      name="faculty_department"
      value={department}
      onChange={(event) => onDepartmentChange(event.target.value)}
      aria-label="Filter by department"
      className="min-h-[44px] max-w-[108px] shrink-0 rounded-md border border-light-border-subtle bg-light-surface px-2 font-label text-label-sm text-light-text-primary focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle"
    >
      {departments.map((opt) => (
        <option key={opt.value || 'all'} value={opt.value}>
          {opt.value || 'Dept: All'}
        </option>
      ))}
    </select>
  )
}

/**
 * Shared search input and horizontally scrollable filter chip bar (Stitch S1 / S2).
 */
export function SearchFilterBar({
  searchValue,
  onSearchChange,
  placeholder = 'Name, cabin, dept...',
  chips = [],
  activeChip = 'all',
  onChipChange,
  department = '',
  departments = [],
  onDepartmentChange = null,
}) {
  return (
    <section aria-label="Search and filter faculty" className="flex min-w-0 flex-col gap-2.5">
      <div className="flex min-w-0 gap-2">
        <SearchInputBox searchValue={searchValue} onSearchChange={onSearchChange} placeholder={placeholder} />
        <DepartmentSelect
          department={department}
          departments={departments}
          onDepartmentChange={onDepartmentChange}
        />
      </div>
      <FilterChipRail chips={chips} activeChip={activeChip} onChipChange={onChipChange} />
    </section>
  )
}
