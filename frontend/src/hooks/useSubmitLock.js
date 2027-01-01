import { useCallback, useRef, useState } from 'react'

// Module-level Set blocks duplicate requests even across sibling buttons sharing an action key.
const inFlightActionKeys = new Set()

/**
 * Reusable idempotent double-tap guard for Join, Book, Call, and Submit actions.
 *
 * Why: React state updates are asynchronous, so two taps 15ms apart on slow corridor Wi-Fi
 * could both pass a plain `if (isSubmitting) return` check. Checking a synchronous ref and
 * module-level key Set blocks the second tap in the exact same frame before state re-renders.
 */
export function useSubmitLock() {
  const activeCountRef = useRef(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pendingKey, setPendingKey] = useState(null)

  const runWithLock = useCallback(async (actionKey, asyncTask) => {
    const lockKey = actionKey || 'default'
    // Reject duplicate taps synchronously while an identical action is already in flight.
    if (inFlightActionKeys.has(lockKey)) {
      return { skipped: true, result: undefined }
    }
    inFlightActionKeys.add(lockKey)
    activeCountRef.current += 1
    setIsSubmitting(true)
    setPendingKey(lockKey)
    try {
      return { skipped: false, result: await asyncTask() }
    } finally {
      inFlightActionKeys.delete(lockKey)
      activeCountRef.current = Math.max(0, activeCountRef.current - 1)
      setIsSubmitting(activeCountRef.current > 0)
      setPendingKey((current) => (current === lockKey ? null : current))
    }
  }, [])

  const isActionPending = useCallback(
    (actionKey) => inFlightActionKeys.has(actionKey) || pendingKey === actionKey,
    [pendingKey],
  )

  return { isSubmitting, pendingKey, isActionPending, runWithLock }
}
