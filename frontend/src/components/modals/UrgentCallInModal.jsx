import { ArrowRight, Check, Loader2, MapPin } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { USE_MOCK, acceptCall, declineCall } from '../../services/api.js'
import { mockExpireActiveCall, mockSimulateProfBusyDuringCall } from '../../services/mockData.js'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'
import { PurposeGroupTag } from '../common/PurposeGroupTag.jsx'
import { ServerCountdown } from '../common/ServerCountdown.jsx'

function CallInEyebrow({ isStepTwo }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="inline-flex min-w-0 items-center gap-2">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            isStepTwo
              ? 'bg-light-primary dark:bg-dark-primary'
              : 'bg-light-accent-warm dark:bg-dark-accent-warm'
          }`}
          style={!isStepTwo ? { animation: 'urgentPulse 1.5s ease-in-out infinite' } : undefined}
          aria-hidden="true"
        />
        <span className="font-mono text-mono-code truncate font-semibold tracking-wider text-light-accent-warm-fg uppercase dark:text-dark-accent-warm-fg">
          {isStepTwo ? 'STEP 2 · ON THE WAY' : 'YOUR TURN NOW'}
        </span>
      </div>
      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-light-status-free-bg px-2.5 py-1 font-label text-label-sm text-light-status-free-fg dark:bg-dark-status-free-bg dark:text-dark-status-free-fg">
        <span className="h-2 w-2 rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
        Server Clock
      </span>
    </div>
  )
}

function CallInDestinationCard({ entry }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-light-border-subtle bg-light-surface-subtle p-3 dark:border-dark-border-subtle dark:bg-dark-surface-subtle">
      <div className="flex min-w-0 items-center gap-2">
        <MapPin className="h-4 w-4 shrink-0 text-light-primary dark:text-dark-primary" strokeWidth={2} />
        <span className="font-mono text-mono-code truncate font-semibold text-light-text-primary dark:text-dark-text-primary">
          Cabin {entry.professor_cabin || 'TBD'}
        </span>
      </div>
      <div>
        <PurposeGroupTag purpose={entry.purpose} groupSize={entry.group_size} />
      </div>
    </div>
  )
}

function CallInStepOneActions({ isSubmitting, onAccept, onDecline }) {
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={isSubmitting}
        onClick={onAccept}
        className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary font-label text-label-lg text-light-on-primary transition-transform hover:bg-light-primary-hover active:scale-[0.97] disabled:cursor-wait disabled:opacity-80 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        {isSubmitting ? (
          <Loader2 className="h-4 w-4" style={{ animation: 'spinLinear 900ms linear infinite' }} />
        ) : (
          <Check className="h-5 w-5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
        )}
        Accept Turn &amp; Walk Over
      </button>
      <button
        type="button"
        disabled={isSubmitting}
        onClick={onDecline}
        className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-md border-[1.5px] border-light-accent-warm bg-light-accent-warm-subtle font-label text-label-lg font-semibold text-light-accent-warm-fg active:scale-[0.97] disabled:opacity-75 dark:border-dark-accent-warm dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg"
      >
        Decline Turn
      </button>
    </div>
  )
}

function CallInMockControls({ entry, onRefresh }) {
  // Why: Hide mock call-expiry simulation buttons when USE_MOCK is false against the live backend.
  if (!USE_MOCK) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 border-t border-dashed border-light-border-strong pt-2.5 dark:border-dark-border-strong">
      <button
        type="button"
        onClick={() => { mockExpireActiveCall(entry.student_id || 1); onRefresh() }}
        className="min-h-[32px] rounded-sm border border-light-border-strong bg-light-surface-subtle px-2 font-mono text-[11px] text-light-text-secondary dark:border-dark-border-strong dark:bg-dark-surface-subtle dark:text-dark-text-secondary"
      >
        Mock: Expire (410)
      </button>
      <button
        type="button"
        onClick={() => { mockSimulateProfBusyDuringCall(entry.student_id || 1); onRefresh() }}
        className="min-h-[32px] rounded-sm border border-light-border-strong bg-light-surface-subtle px-2 font-mono text-[11px] text-light-text-secondary dark:border-dark-border-strong dark:bg-dark-surface-subtle dark:text-dark-text-secondary"
      >
        Mock: Prof Busy (410)
      </button>
    </div>
  )
}

function CallInStepOneBody({ entry, otherWaitingCount, isSubmitting, onAccept, onDecline, onRefresh }) {
  return (
    <>
      <h2 id="call-in-modal-title" className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">
        {entry.professor_name} is ready for you
      </h2>
      <CallInDestinationCard entry={entry} />
      <ServerCountdown
        targetIso={entry.accept_expires_at}
        totalDurationSec={120}
        label="Time remaining to accept"
        tone="warm"
      />
      {/* Why: Warn student before accepting when another WAITING queue will auto-pause. */}
      {otherWaitingCount > 0 && (
        <GuardrailNotice tone="info">
          Accepting will automatically pause your {otherWaitingCount} other active queue
          {otherWaitingCount > 1 ? 's' : ''}.
        </GuardrailNotice>
      )}
      <CallInStepOneActions isSubmitting={isSubmitting} onAccept={onAccept} onDecline={onDecline} />
      <p className="font-body text-body-sm text-center text-light-text-secondary dark:text-dark-text-secondary">
        If professor switches to Busy or timer hits 00:00, this call cancels automatically.
      </p>
      <CallInMockControls entry={entry} onRefresh={onRefresh} />
    </>
  )
}

function CallInStepTwoBody({ entry, autoPausedCount, onOpenSession, onClose }) {
  return (
    <>
      <h2 id="call-in-modal-title" className="font-headline text-headline-md text-light-text-primary dark:text-dark-text-primary">
        Head to Cabin {entry.professor_cabin || 'TBD'} now
      </h2>
      <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
        {entry.professor_name} is holding your spot during the walk-over grace window.
      </p>
      <ServerCountdown
        targetIso={entry.arrival_expires_at}
        totalDurationSec={240}
        label="Reach the cabin before No-Show can be marked"
        tone="primary"
      />
      {autoPausedCount > 0 && (
        <GuardrailNotice tone="warning" title="Other Queue Auto-Paused">
          {autoPausedCount} other active queue{autoPausedCount > 1 ? 's were' : ' was'} paused automatically so the line keeps moving.
        </GuardrailNotice>
      )}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onOpenSession}
          className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary font-label text-label-lg text-light-on-primary hover:bg-light-primary-hover dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
        >
          Open Live Session
          <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface font-label text-label-sm text-light-text-primary dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary"
        >
          Stay on Current Screen
        </button>
      </div>
    </>
  )
}

async function acceptCallWithFeedback({ entryId, showToast, onAccepted, onCleared, onRefresh }) {
  try {
    const res = await acceptCall(entryId, { suppressToast: true })
    showToast('Turn accepted. Walk over to the cabin.', 'success')
    onAccepted(res.entry, Number(res.auto_paused_count || 0))
    void onRefresh()
  } catch (err) {
    if (err?.status === 410) {
      showToast(
        err.code === 'PROFESSOR_WENT_BUSY'
          ? err.message || 'Professor became unavailable.'
          : 'Turn expired before acceptance.',
        'destructive',
        { status: 410, code: err.code },
      )
    } else {
      showToast(err?.message || 'Unable to accept turn.', 'destructive')
    }
    onCleared()
    void onRefresh()
  }
}

async function declineCallWithFeedback({ entryId, showToast, onCleared, onRefresh }) {
  try {
    await declineCall(entryId)
    showToast('Turn declined. Professor freed immediately.', 'info')
  } catch {
    // Error toast emitted by ToastContext.
  } finally {
    onCleared()
    void onRefresh()
  }
}

function CallInModalFrame({ isStepTwo, children }) {
  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex max-w-md items-center justify-center bg-[#0C1719]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="call-in-modal-title"
    >
      <section
        className={`flex max-h-[85dvh] w-full flex-col gap-4 overflow-y-auto rounded-lg border-t-4 bg-light-surface p-5 dark:bg-dark-surface ${
          isStepTwo ? 'border-t-light-primary dark:border-t-dark-primary' : 'border-t-light-accent-warm dark:border-t-dark-accent-warm'
        }`}
        style={{ boxShadow: '0 20px 44px -12px rgba(16, 43, 47, 0.34), 0 4px 12px rgba(16, 43, 47, 0.14)' }}
      >
        <CallInEyebrow isStepTwo={isStepTwo} />
        {children}
      </section>
    </div>
  )
}

/**
 * Global two-step Urgent Call-In Modal (S6 -> S7 transition) synced strictly to server UTC.
 */
export function UrgentCallInModal({
  urgentCall,
  stepTwoState,
  otherWaitingCount = 0,
  onAccepted,
  onCleared,
  onRefresh,
}) {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { isSubmitting, runWithLock } = useSubmitLock()

  const activeEntry = stepTwoState?.entry || urgentCall
  if (!activeEntry) return null
  const isStepTwo = Boolean(stepTwoState?.entry)

  // Why: Lock Accept against double-taps and clear modal cleanly on 410 expired/busy responses.
  const handleAccept = () =>
    runWithLock(`call-accept-${activeEntry.id}`, () =>
      acceptCallWithFeedback({ entryId: activeEntry.id, showToast, onAccepted, onCleared, onRefresh }),
    )

  const handleDecline = () =>
    runWithLock(`call-decline-${activeEntry.id}`, () =>
      declineCallWithFeedback({ entryId: activeEntry.id, showToast, onCleared, onRefresh }),
    )

  const handleOpenSession = () => {
    const entryId = activeEntry.id
    onCleared()
    navigate(`/student/session/${entryId}`)
  }

  return (
    <CallInModalFrame isStepTwo={isStepTwo}>
      {isStepTwo ? (
        <CallInStepTwoBody
          entry={activeEntry}
          autoPausedCount={stepTwoState.autoPausedCount}
          onOpenSession={handleOpenSession}
          onClose={onCleared}
        />
      ) : (
        <CallInStepOneBody
          entry={activeEntry}
          otherWaitingCount={otherWaitingCount}
          isSubmitting={isSubmitting}
          onAccept={handleAccept}
          onDecline={handleDecline}
          onRefresh={onRefresh}
        />
      )}
    </CallInModalFrame>
  )
}
