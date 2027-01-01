import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { ActiveMeetingBar } from '../../components/professor/ActiveMeetingBar.jsx'
import { OverrideForm } from '../../components/professor/OverrideForm.jsx'
import { useNavigate } from 'react-router-dom'

/**
 * Screen P2 — Dedicated Manual Status Override route (/professor/override).
 */
export function ManualOverridePage() {
  const navigate = useNavigate()

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <SubPageHeader title="Manual Status Override" fallbackPath="/professor" />
      <ActiveMeetingBar stickyTopClass="top-[52px]" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-10">
        <section className="rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface">
          <OverrideForm onSuccess={() => navigate('/professor')} />
        </section>
      </main>
      <ToastViewport />
    </div>
  )
}
