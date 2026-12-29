import { createContext, useCallback, useContext, useState } from 'react'

const ToastContext = createContext(null)

// Minimal Step A3 toast stub — 409/410/429 mapping and cold-start UI banners arrive in Step A4.
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const [wakingServer, setWakingServer] = useState(false)

  const showToast = useCallback((message, variant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev, { id, message, variant }])
    return id
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const value = {
    toasts,
    wakingServer,
    showToast,
    dismissToast,
    setWakingServer,
  }

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}
