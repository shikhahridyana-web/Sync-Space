import { createContext, useContext, useState } from 'react'

const AuthContext = createContext(null)

// Minimal Step A3 auth stub — JWT persistence and demoLogin wiring arrive in Steps A4–A5.
export function AuthProvider({ children }) {
  const [user] = useState(null)
  const [token] = useState(null)

  const value = {
    user,
    token,
    isAuthenticated: Boolean(user && token),
    isLoading: false,
    login: async () => {
      throw new Error('Auth API methods are implemented in Step A4.')
    },
    demoLogin: async () => {
      throw new Error('Demo login wiring is implemented in Step A4.')
    },
    logout: () => {},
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
