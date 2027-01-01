import { useEffect, useState } from 'react'
import { getServerNowMs } from '../services/api.js'
import { formatMmSs } from '../utils/studentFormatters.js'

function computeRemainingSec(targetIso) {
  if (!targetIso) return 0
  const targetMs = Date.parse(targetIso)
  if (!Number.isFinite(targetMs)) return 0
  // Why: Compare against server UTC offset (not raw client Date.now()) so lagging phone clocks never skew expiry.
  return Math.max(0, Math.ceil((targetMs - getServerNowMs()) / 1000))
}

function computeElapsedSec(startIso) {
  if (!startIso) return 0
  const startMs = Date.parse(startIso)
  if (!Number.isFinite(startMs)) return 0
  // Why: Compare meeting_started_at against server UTC offset so device clock drift never skews meeting length.
  return Math.max(0, Math.floor((getServerNowMs() - startMs) / 1000))
}

/**
 * Tracks a server-UTC countdown (accept_expires_at, arrival_expires_at, cooldown_until).
 */
export function useServerCountdown(targetIso, totalDurationSec = 120) {
  const [remainingSec, setRemainingSec] = useState(() => computeRemainingSec(targetIso))

  useEffect(() => {
    setRemainingSec(computeRemainingSec(targetIso))
    if (!targetIso) return undefined

    const intervalId = window.setInterval(() => {
      setRemainingSec(computeRemainingSec(targetIso))
    }, 1000)
    // Why: Clear interval on unmount or deadline change to avoid leaked timers on mobile views.
    return () => window.clearInterval(intervalId)
  }, [targetIso])

  const safeTotal = Math.max(1, Number(totalDurationSec) || 1)
  const progressPct = Math.min(100, Math.max(0, (remainingSec / safeTotal) * 100))

  return {
    remainingSec,
    formatted: formatMmSs(remainingSec),
    progressPct,
    isExpired: Boolean(targetIso) && remainingSec <= 0,
    isUrgent: Boolean(targetIso) && remainingSec > 0 && remainingSec <= 30,
  }
}

/**
 * Tracks elapsed meeting duration strictly from server UTC meeting_started_at.
 */
export function useServerElapsed(startIso) {
  const [elapsedSec, setElapsedSec] = useState(() => computeElapsedSec(startIso))

  useEffect(() => {
    setElapsedSec(computeElapsedSec(startIso))
    if (!startIso) return undefined

    const intervalId = window.setInterval(() => {
      setElapsedSec(computeElapsedSec(startIso))
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [startIso])

  return { elapsedSec, formatted: formatMmSs(elapsedSec) }
}
