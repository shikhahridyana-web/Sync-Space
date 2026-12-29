import { useNavigate } from 'react-router-dom'
import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { ActiveMeetingBar } from '../../components/professor/ActiveMeetingBar.jsx'
import { AddWalkInForm } from '../../components/professor/AddWalkInForm.jsx'

/**
 * Screen P4 — Dedicated Add Walk-In Guest route (/professor/walk-in).
 */
export function AddWalkInPage() {
  const navigate = useNavigate()

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <SubPageHeader title="Add Walk-In Guest" fallbackPath="/professor/queue" />
      <ActiveMeetingBar stickyTopClass="top-[52px]" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-10">
        <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
          <AddWalkInForm
            onSuccess={() => navigate('/professor/queue')}
            onCancel={() => navigate('/professor/queue')}
          />
        </section>
      </main>
      <ToastViewport />
    </div>
  )
}
