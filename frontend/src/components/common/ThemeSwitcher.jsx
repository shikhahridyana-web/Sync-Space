import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext.jsx'

const ACTIVE_CLASS =
  'bg-light-primary text-light-on-primary border-[1.5px] border-transparent dark:bg-dark-primary dark:text-dark-on-primary'
const INACTIVE_CLASS =
  'bg-light-accent-warm-subtle text-light-accent-warm-fg border-[1.5px] border-light-accent-warm font-semibold dark:bg-dark-accent-warm-subtle dark:text-dark-accent-warm-fg dark:border-dark-accent-warm'

function ThemeChoiceButton({ label, active, icon: Icon, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 font-label text-label-lg transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
        active ? ACTIVE_CLASS : INACTIVE_CLASS
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      {label}
    </button>
  )
}

/**
 * Reusable dual-option Light/Dark toggle enforcing docs/DESIGN.md high-contrast rules.
 */
export function ThemeSwitcher() {
  const { isDark, setTheme } = useTheme()

  return (
    <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Theme mode">
      <ThemeChoiceButton label="Light" active={!isDark} icon={Sun} onClick={() => setTheme('light')} />
      <ThemeChoiceButton label="Dark" active={isDark} icon={Moon} onClick={() => setTheme('dark')} />
    </div>
  )
}
