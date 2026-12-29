import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  clearStoredToken,
  demoLogin as demoLoginRequest,
  getMe,
  getStoredToken,
  login as loginRequest,
  register as registerRequest,
  setStoredToken,
  subscribeApiEvents,
} from '../services/api.js'
import { useToast } from './ToastContext.jsx'

const AuthContext = createContext(null)

function persistSession(payload, setUser, setToken) {
  setStoredToken(payload.access_token)
  setToken(payload.access_token)
  setUser(payload.user)
  return payload.user
}

function clearLocalSession(setUser, setToken, setUnreadNotifications) {
  clearStoredToken()
  setToken(null)
  setUser(null)
  setUnreadNotifications(0)
}

async function syncUnreadCountForSession(expectedToken, setUnreadNotifications) {
  try {
    const data = await getMe({ suppressToast: true })
    // Why: Ignore stale unread counts if the user signed out or switched accounts mid-flight.
    if (getStoredToken() === expectedToken) {
      setUnreadNotifications(Number(data.unread_notifications || 0))
    }
  } catch {
    // Keep existing badge count if background unread-count hydration fails.
  }
}

function useSessionHydration({ setUser, setToken, setUnreadNotifications, setIsLoading, showToast }) {
  useEffect(() => {
    const existingToken = getStoredToken()
    if (!existingToken) {
      setIsLoading(false)
      return undefined
    }

    let isMounted = true
    // Why: Hydrate the user profile from GET /api/auth/me before route guards evaluate so refreshes
    // never flash /login and stale tokens are safely cleared without crashing the app shell.
    getMe({ suppressToast: true })
      .then((data) => {
        if (!isMounted) return
        setToken(existingToken)
        setUser(data.user)
        setUnreadNotifications(Number(data.unread_notifications || 0))
      })
      .catch(() => {
        if (!isMounted) return
        clearLocalSession(setUser, setToken, setUnreadNotifications)
        showToast('Your session expired. Please sign in again.', 'warning', { code: 'UNAUTHORIZED' })
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [setUser, setToken, setUnreadNotifications, setIsLoading, showToast])
}

function useUnauthorizedListener(userRef, onExpire) {
  useEffect(() => {
    // Why: Clear session immediately when any authenticated API call returns 401 while keeping
    // mount-time hydration failures from triggering a duplicate toast.
    return subscribeApiEvents((event) => {
      if (event.type === 'unauthorized' && userRef.current) {
        onExpire()
      }
    })
  }, [userRef, onExpire])
}

function useAuthActions({ setUser, setToken, setUnreadNotifications, showToast, manualLogoutRef }) {
  const establishSession = useCallback(
    async (requestPromise) => {
      manualLogoutRef.current = false
      const data = await requestPromise
      const nextUser = persistSession(data, setUser, setToken)
      // Why: Login/register/demo-login payloads omit unread_notifications, so sync via /api/auth/me immediately.
      void syncUnreadCountForSession(data.access_token, setUnreadNotifications)
      return nextUser
    },
    [setUser, setToken, setUnreadNotifications, manualLogoutRef],
  )

  const login = useCallback((credentials) => establishSession(loginRequest(credentials)), [establishSession])
  const register = useCallback((payload) => establishSession(registerRequest(payload)), [establishSession])
  const demoLogin = useCallback((role) => establishSession(demoLoginRequest(role)), [establishSession])

  const refreshUser = useCallback(async () => {
    const data = await getMe({ suppressToast: true })
    setUser(data.user)
    setUnreadNotifications(Number(data.unread_notifications || 0))
    return data.user
  }, [setUser, setUnreadNotifications])

  const logout = useCallback(() => {
    manualLogoutRef.current = true
    clearLocalSession(setUser, setToken, setUnreadNotifications)
    showToast('Signed out of SyncSpace.', 'info')
  }, [setUser, setToken, setUnreadNotifications, showToast, manualLogoutRef])

  return { login, register, demoLogin, refreshUser, logout }
}

export function AuthProvider({ children }) {
  const { showToast } = useToast()
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(() => getStoredToken())
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredToken()))
  const userRef = useRef(user)
  // Why: Distinguishes intentional Sign Out from unauthenticated deep links to avoid stacked toasts.
  const manualLogoutRef = useRef(false)
  userRef.current = user

  const handleSessionExpired = useCallback(() => {
    manualLogoutRef.current = false
    clearLocalSession(setUser, setToken, setUnreadNotifications)
    showToast('Session expired. Please sign in again.', 'warning', { code: 'UNAUTHORIZED' })
  }, [showToast])

  useSessionHydration({ setUser, setToken, setUnreadNotifications, setIsLoading, showToast })
  useUnauthorizedListener(userRef, handleSessionExpired)

  const actions = useAuthActions({ setUser, setToken, setUnreadNotifications, showToast, manualLogoutRef })
  const isManualLogout = useCallback(() => manualLogoutRef.current, [])
  const clearManualLogout = useCallback(() => { manualLogoutRef.current = false }, [])
  const updateUserLocal = useCallback((nextUser) => {
    if (nextUser) setUser(nextUser)
  }, [])

  const value = {
    user, token, unreadNotifications, setUnreadNotifications, updateUserLocal, isLoading,
    isAuthenticated: Boolean(user && token),
    ...actions, isManualLogout, clearManualLogout,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
