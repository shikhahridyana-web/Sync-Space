import { createContext, useContext, useEffect, useState } from 'react'

const THEME_STORAGE_KEY = 'syncspace_theme'
const LIGHT_THEME_COLOR = '#0F666C'
const DARK_THEME_COLOR = '#0C1719'

const ThemeContext = createContext(null)

function readInitialTheme() {
  // Default safely to Light mode when storage access is blocked (e.g., strict private browsing).
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function applyThemeToDocument(theme) {
  const root = document.documentElement
  // Keep <html>.dark aligned with index.html's pre-paint script to avoid theme flicker on hydration.
  root.classList.toggle('dark', theme === 'dark')

  const themeMeta = document.querySelector('meta[name="theme-color"]')
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR)
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme)

  useEffect(() => {
    applyThemeToDocument(theme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore private-browsing storage errors so theme toggling still works in memory.
    }
  }, [theme])

  const setTheme = (nextTheme) => {
    setThemeState(nextTheme === 'dark' ? 'dark' : 'light')
  }

  const toggleTheme = () => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }

  return (
    <ThemeContext.Provider value={{ theme, isDark: theme === 'dark', setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}
