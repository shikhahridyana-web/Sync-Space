import { FlaskConical, RotateCcw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { USE_MOCK } from '../../services/api.js'
import {
  mockClearCooldown,
  mockExpireActiveCall,
  mockSimulateCooldown,
  mockSimulatePriorityReorder,
  mockSimulateProfBusyDuringCall,
  mockSimulateSecondOpenQueue,
  mockTriggerUrgentCall,
  resetMockState,
} from '../../services/mockData.js'

const BTN_CLASS =
  'min-h-[40px] rounded-md border border-light-border-strong bg-light-surface px-2.5 py-1.5 text-left font-label text-label-sm text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'

function buildScenarioActions(userId, showToast, refreshAll) {
  const run = (action, okMsg, failMsg) => {
    const res = action()
    if (!res) {
      showToast(failMsg, 'warning')
      return
    }
    showToast(okMsg, 'info')
    void refreshAll()
  }

  return [
    {
      label: 'Trigger Call-In (S6)',
      onClick: () => run(() => mockTriggerUrgentCall(userId), 'Incoming call-in triggered.', 'No WAITING entry to call.'),
    },
    {
      label: 'Expire Call (410)',
      onClick: () => run(() => mockExpireActiveCall(userId), 'Call deadline expired. Tap Accept to test 410.', 'Trigger Call-In first.'),
    },
    {
      label: 'Prof Busy Mid-Call (410)',
      onClick: () => run(() => mockSimulateProfBusyDuringCall(userId), 'Professor switched Busy. Tap Accept to test 410.', 'Trigger Call-In first.'),
    },
    {
      label: 'Add 2nd Queue (Cap/Pause)',
      onClick: () => run(() => mockSimulateSecondOpenQueue(userId), 'Added 2nd active queue & opened Prof. Sen for 3rd-join 409 test.', 'Unable to add 2nd queue.'),
    },
    {
      label: 'Faculty Reorder Note',
      onClick: () => run(() => mockSimulatePriorityReorder(userId), 'Priority update notice applied.', 'No WAITING entry found.'),
    },
    {
      label: 'Simulate Cooldown (429)',
      onClick: () => run(() => mockSimulateCooldown(userId), '15-min cooldown enabled.', 'Student not found.'),
    },
    {
      label: 'Clear Cooldown',
      onClick: () => run(() => mockClearCooldown(userId), 'Cooldown cleared.', 'Student not found.'),
    },
  ]
}

/**
 * Collapsible edge-case test panel strictly gated behind USE_MOCK === true.
 * Never renders when connected to the live backend API.
 */
export function MockScenarioPanel({ onRefresh }) {
  const { user } = useAuth()
  const { showToast } = useToast()

  // Why: Strictly hide mock test controls whenever USE_MOCK is false in production builds.
  if (USE_MOCK !== true) return null

  const actions = buildScenarioActions(user?.id || 1, showToast, onRefresh)

  const handleReset = () => {
    resetMockState()
    showToast('Mock demo state reset to seed defaults.', 'success')
    void onRefresh()
  }

  return (
    <details className="rounded-lg border border-dashed border-light-border-strong bg-light-surface-subtle p-3 dark:border-dark-border-strong dark:bg-dark-surface-subtle">
      <summary className="flex min-h-[36px] cursor-pointer items-center gap-2 font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        <FlaskConical className="h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={1.75} />
        Mock Edge-Case Simulator (USE_MOCK only)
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
