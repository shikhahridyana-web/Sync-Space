import { FlaskConical, RotateCcw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { USE_MOCK } from '../../services/api.js'
import {
  mockClearPreClassWarning,
  mockSimulateEmptyCabinFlag,
  mockSimulatePreClassWarning,
  mockSimulateUnreachableCall,
  mockSimulateZombieMeeting,
  resetMockState,
} from '../../services/mockData.js'

const BTN_CLASS =
  'min-h-[40px] rounded-md border border-light-border-strong bg-light-surface px-2.5 py-1.5 text-left font-label text-label-sm text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'

function buildProfActions(profId, showToast, refreshAll) {
  const run = (fn, okMsg, failMsg) => {
    if (!fn()) {
      showToast(failMsg, 'warning')
      return
    }
    showToast(okMsg, 'info')
    void refreshAll()
  }

  return [
    {
      label: '25m Zombie Meeting',
      onClick: () => run(() => mockSimulateZombieMeeting(profId), 'Active meeting set to 26 mins elapsed.', 'No waiting student to start.'),
    },
    {
      label: '5m Pre-Class Warning',
      onClick: () => run(() => mockSimulatePreClassWarning(profId), '5-min class warning active & queue draining.', 'Unable to simulate warning.'),
    },
    {
      label: 'Clear Class Warning',
      onClick: () => run(() => mockClearPreClassWarning(profId), 'Pre-class warning cleared.', 'Failed to clear warning.'),
    },
    {
      label: 'Cabin Empty? Flag',
      onClick: () => run(() => mockSimulateEmptyCabinFlag(profId), 'Simulated student empty-cabin flag.', 'Unable to flag cabin.'),
    },
    {
      label: 'Unreachable Student',
      onClick: () => run(() => mockSimulateUnreachableCall(profId), 'Simulated stale heartbeat on called student.', 'No waiting student to call.'),
    },
  ]
}

/**
 * Collapsible Professor edge-case simulator strictly gated behind USE_MOCK === true.
 */
export function ProfMockScenarioPanel({ onRefresh }) {
  const { user } = useAuth()
  const { showToast } = useToast()

  // Why: Hide mock simulators completely when USE_MOCK is false against the live backend.
  if (USE_MOCK !== true) return null

  // Why: Seeded Dr. Vikram Rao uses ID 4 in backend/seed.py after demo students 1-3.
  const actions = buildProfActions(user?.id || 4, showToast, onRefresh)

  const handleReset = () => {
    resetMockState()
    showToast('Mock demo state reset to seed defaults.', 'success')
    void onRefresh()
  }

  return (
    <details className="print-hide rounded-lg border border-dashed border-light-border-strong bg-light-surface-subtle p-3 dark:border-dark-border-strong dark:bg-dark-surface-subtle">
      <summary className="flex min-h-[36px] cursor-pointer items-center gap-2 font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        <FlaskConical className="h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={1.75} />
        Professor Edge-Case Simulator (USE_MOCK only)
      </summary>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {actions.map((item) => (
          <button key={item.label} type="button" onClick={item.onClick} className={BTN_CLASS}>
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border border-light-accent-warm bg-light-accent-warm-subtle px-2.5 py-1.5 font-label text-label-sm font-semibold text-light-accent-warm-fg dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Reset Seed
        </button>
      </div>
    </details>
  )
}
