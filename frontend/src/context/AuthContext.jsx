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

export function AuthProvider({ children }) {
  const { showToast } = useToast()
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(() => getStoredToken())
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredToken()))
  const userRef = useRef(user)
  // Why: Distinguishes an intentional Sign Out from an unauthenticated deep link so RequireRole
  // redirects silently to /login instead of stacking a second "Please sign in" toast.
  const manualLogoutRef = useRef(false)
  userRef.current = user

  const handleSessionExpired = useCallback(() => {
    manualLogoutRef.current = false
    clearLocalSession(setUser, setToken, setUnreadNotifications)
    showToast('Session expired. Please sign in again.', 'warning', { code: 'UNAUTHORIZED' })
  }, [showToast])

  useSessionHydration({ setUser, setToken, setUnreadNotifications, setIsLoading, showToast })
  useUnauthorizedListener(userRef, handleSessionExpired)

  const login = useCallback(async (credentials) => {
    manualLogoutRef.current = false
    const data = await loginRequest(credentials)
    return persistSession(data, setUser, setToken)
  }, [])

  const register = useCallback(async (payload) => {
    manualLogoutRef.current = false
    const data = await registerRequest(payload)
    return persistSession(data, setUser, setToken)
  }, [])

  const demoLogin = useCallback(async (role) => {
    manualLogoutRef.current = false
    const data = await demoLoginRequest(role)
    return persistSession(data, setUser, setToken)
  }, [])

  const refreshUser = useCallback(async () => {
    const data = await getMe({ suppressToast: true })
    setUser(data.user)
    setUnreadNotifications(Number(data.unread_notifications || 0))
    return data.user
  }, [])

  const logout = useCallback(() => {
    manualLogoutRef.current = true
    clearLocalSession(setUser, setToken, setUnreadNotifications)
    showToast('Signed out of SyncSpace.', 'info')
  }, [showToast])

  const isManualLogout = useCallback(() => manualLogoutRef.current, [])
  const clearManualLogout = useCallback(() => {
    manualLogoutRef.current = false
  }, [])

  const value = {
    user,
    token,
    unreadNotifications,
    isAuthenticated: Boolean(user && token),
    isLoading,
    login,
    register,
    demoLogin,
    refreshUser,
    logout,
    isManualLogout,
    clearManualLogout,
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
