import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { subscribeApiEvents } from '../services/api.js'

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

function normalizeToastVariant(variant) {
  // Why: Accept both 'error' and 'destructive' callers while keeping DESIGN.md severity tokens canonical.
  return variant === 'error' ? 'destructive' : variant
}

function buildToastEntry(message, variant, meta = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    message,
    variant: normalizeToastVariant(variant),
    status: meta.status || null,
    code: meta.code || null,
  }
}

function useApiToastSubscription(showToast, setWakingServer) {
  useEffect(() => {
    return subscribeApiEvents((event) => {
      if (event.type === 'waking_server') {
        setWakingServer(Boolean(event.waking))
        return
      }
      if (event.type === 'api_error' && !event.suppressToast) {
        const variant = mapHttpStatusToVariant(event.status)
        showToast(event.message, variant, { status: event.status, code: event.code })
      }
    })
  }, [showToast, setWakingServer])
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const [wakingServer, setWakingServer] = useState(false)

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback((message, variant = 'info', meta = {}) => {
    const entry = buildToastEntry(message, variant, meta)
    // Auto-dismiss timers live inside ToastBanner so React StrictMode effect replays never orphan them.
    setToasts((prev) => [...prev.slice(-2), entry])
    return entry.id
  }, [])

  const clearToasts = useCallback(() => {
    setToasts([])
  }, [])

  useApiToastSubscription(showToast, setWakingServer)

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
