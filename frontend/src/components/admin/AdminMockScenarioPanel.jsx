import { FlaskConical, RotateCcw } from 'lucide-react'
import { useToast } from '../../context/ToastContext.jsx'
import { USE_MOCK } from '../../services/api.js'
import {
  mockFlagStudentCooldown,
  mockSimulateStuckMeeting,
  mockToggleCabinAfterHours,
  resetMockState,
} from '../../services/mockData.js'

const BTN_CLASS =
  'min-h-[44px] rounded-md border border-light-border-strong bg-light-surface px-2.5 py-1.5 text-left font-label text-label-sm text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle'

function buildAdminSimActions(showToast, refreshAll) {
  const run = (fn, msg) => {
    fn()
    showToast(msg, 'info')
    void refreshAll()
  }
  return [
    {
      label: 'Stuck Meeting (52m)',
      // Why: Seeded faculty IDs in backend/seed.py place Prof. Meera Nair at ID 7 and Dr. Vikram Rao at ID 4.
      onClick: () => run(() => mockSimulateStuckMeeting(7, 52), 'Prof. Meera Nair set to 52m stuck meeting.'),
    },
    {
      label: 'Flag Cooldown Student',
      onClick: () => run(() => mockFlagStudentCooldown(2), 'Riya Singh placed on 15m missed-turn cooldown.'),
    },
    {
      label: 'Toggle QR After-Hours',
      onClick: () => {
        const isAfter = mockToggleCabinAfterHours(4)
        let modeLabel = 'In-Hours Live'
        if (isAfter) {
          modeLabel = 'After-Hours Offline'
        }
        showToast(`Dr. Vikram Rao QR preview: ${modeLabel}.`, 'info')
        void refreshAll()
      },
    },
  ]
}

/**
 * Collapsible Department Admin mock edge-case simulator strictly gated behind USE_MOCK === true.
 */
export function AdminMockScenarioPanel({ onRefresh }) {
  const { showToast } = useToast()

  // Why: Hide mock simulators completely when USE_MOCK is false against the live FastAPI backend.
  if (!USE_MOCK) return null

  const actions = buildAdminSimActions(showToast, onRefresh)

  const handleReset = () => {
    resetMockState()
    showToast('Mock demo state reset to seed defaults.', 'success')
    void onRefresh()
  }

  return (
    <details className="rounded-lg border border-dashed border-light-border-strong bg-light-surface-subtle p-3 dark:border-dark-border-strong dark:bg-dark-surface-subtle">
      <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        <FlaskConical className="h-4 w-4 shrink-0 text-light-accent-warm-fg dark:text-dark-accent-warm-fg" strokeWidth={1.75} />
        Admin Edge-Case Simulator (USE_MOCK only)
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {actions.map((item) => (
          <button key={item.label} type="button" onClick={item.onClick} className={BTN_CLASS}>
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-light-accent-warm bg-light-accent-warm-subtle px-2.5 py-1.5 font-label text-label-sm font-semibold text-light-accent-warm-fg dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Reset Seed
        </button>
      </div>
    </details>
  )
}
