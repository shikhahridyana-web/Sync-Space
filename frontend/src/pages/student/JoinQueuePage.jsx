import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ColdStartBanner } from '../../components/common/ColdStartBanner.jsx'
import { EmptyStateCard } from '../../components/common/EmptyStateCard.jsx'
import { SubPageHeader } from '../../components/common/SubPageHeader.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { JoinQueueForm } from '../../components/queue/JoinQueueForm.jsx'
import { useStudentSync } from '../../context/StudentSyncContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { getProfessor } from '../../services/api.js'

/**
 * Screen S3 deep-link route (/student/join/:profId) reusing JoinQueueForm.
 */
export function JoinQueuePage() {
  const { profId } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { refreshAll } = useStudentSync()
  const [professor, setProfessor] = useState(null)
  const [errorMsg, setErrorMsg] = useState(null)

  useEffect(() => {
    let active = true
    setErrorMsg(null)
    getProfessor(profId, { suppressToast: true })
      .then((res) => { if (active) setProfessor(res.professor) })
      .catch((err) => { if (active) setErrorMsg(err?.message || 'Professor not found.') })
    return () => { active = false }
  }, [profId])

  const handleJoined = (response) => {
    showToast(
      response?.was_duplicate_ignored
        ? 'You already hold a ticket in this queue.'
        : `Joined ${response?.entry?.professor_name || 'faculty'} queue.`,
      response?.was_duplicate_ignored ? 'info' : 'success',
    )
    void refreshAll()
    navigate('/student/queues', { replace: true })
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <SubPageHeader title="Join Live Queue" fallbackPath="/student/directory" />
      <ColdStartBanner stickyTopClass="top-[52px]" />
      <main className="flex flex-1 flex-col gap-3 px-4 py-4 pb-10">
        {errorMsg ? (
          <EmptyStateCard title="Unable to load faculty" message={errorMsg} actionLabel="Back to Directory" onAction={() => navigate('/student/directory')} />
        ) : !professor ? (
          <p className="font-body text-body-sm py-8 text-center text-light-text-secondary dark:text-dark-text-secondary">
            Loading cabin details...
          </p>
        ) : (
          <JoinQueueForm professor={professor} onJoined={handleJoined} />
        )}
      </main>
      <ToastViewport />
    </div>
  )
}
