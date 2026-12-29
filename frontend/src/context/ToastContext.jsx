import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { subscribeApiEvents } from '../services/api.js'

const TOAST_AUTO_DISMISS_MS = 5000
const ToastContext = createContext(null)

function mapHttpStatusToVariant(status) {
  // Why: Map 409 conflicts and 429 cooldown/rate limits to warning; 410 expiry and auth/server errors to destructive.
  if (status === 409 || status === 429) {
    return 'warning'
  }
  if (status === 410 || status === 401 || status === 403 || status === 0 || status >= 500) {
    return 'destructive'
  }
  return 'info'
}

function buildToastEntry(message, variant, meta = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    message,
    variant,
    status: meta.status || null,
    code: meta.code || null,
  }
}

function clearTimerMap(timerMap) {
  // Why: Clear every pending auto-dismiss timeout on manual clear or unmount to avoid leaked timers.
  timerMap.forEach((timerId) => {
    window.clearTimeout(timerId)
  })
  timerMap.clear()
}

function useApiToastSubscription(showToast, setWakingServer, timersRef) {
  useEffect(() => {
    const unsubscribe = subscribeApiEvents((event) => {
      if (event.type === 'waking_server') {
        setWakingServer(Boolean(event.waking))
        return
      }
      if (event.type === 'api_error' && !event.suppressToast) {
        const variant = mapHttpStatusToVariant(event.status)
        showToast(event.message, variant, { status: event.status, code: event.code })
      }
    })
    const timers = timersRef.current
    return () => {
      unsubscribe()
      clearTimerMap(timers)
    }
  }, [showToast, setWakingServer, timersRef])
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const [wakingServer, setWakingServer] = useState(false)
  const timersRef = useRef(new Map())

  const dismissToast = useCallback((id) => {
    const timerId = timersRef.current.get(id)
    if (timerId) {
      window.clearTimeout(timerId)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback(
    (message, variant = 'info', meta = {}) => {
      const entry = buildToastEntry(message, variant, meta)
      setToasts((prev) => [...prev.slice(-2), entry])
      const timerId = window.setTimeout(() => dismissToast(entry.id), TOAST_AUTO_DISMISS_MS)
      timersRef.current.set(entry.id, timerId)
      return entry.id
    },
    [dismissToast],
  )

  const clearToasts = useCallback(() => {
    clearTimerMap(timersRef.current)
    setToasts([])
  }, [])

  useApiToastSubscription(showToast, setWakingServer, timersRef)

  const value = { toasts, wakingServer, showToast, dismissToast, clearToasts, setWakingServer }
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}
