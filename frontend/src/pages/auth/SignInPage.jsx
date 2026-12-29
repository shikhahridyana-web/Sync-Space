import { ChevronRight, Loader2, Moon, QrCode, Sun } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BrandMark } from '../../components/common/BrandMark.jsx'
import { ColdStartBanner } from '../../components/common/ColdStartBanner.jsx'
import { ToastViewport } from '../../components/common/ToastViewport.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { useSubmitLock } from '../../hooks/useSubmitLock.js'
import { getHomeRouteForUser } from '../../utils/roleRouting.js'
import { AuthFormFields } from './AuthFormFields.jsx'
import { DemoLoginPanel } from './DemoLoginPanel.jsx'

const INITIAL_FORM = {
  full_name: '',
  email: '',
  password: '',
  role: 'STUDENT',
  department: 'Computer Science & Engineering',
  roll_or_faculty_id: '',
  academic_year: '2nd Year',
  designation: '',
  cabin_number: '',
}

const MODE_ACTIVE =
  'bg-light-primary text-light-on-primary border-[1.5px] border-transparent dark:bg-dark-primary dark:text-dark-on-primary'
const MODE_INACTIVE =
  'bg-light-accent-warm-subtle border-[1.5px] border-light-accent-warm text-light-accent-warm-fg font-semibold dark:bg-dark-accent-warm-subtle dark:border-dark-accent-warm dark:text-dark-accent-warm-fg'

function buildRegisterPayload(form) {
  const isProf = form.role === 'PROFESSOR'
  return {
    full_name: form.full_name.trim(),
    email: form.email.trim(),
    password: form.password,
    role: form.role,
    department: form.department.trim(),
    roll_or_faculty_id: form.roll_or_faculty_id.trim() || null,
    academic_year: isProf ? null : form.academic_year.trim() || null,
    designation: isProf ? form.designation.trim() || null : null,
    cabin_number: isProf ? form.cabin_number.trim() || null : null,
  }
}

function AuthTopBar() {
  const { isDark, toggleTheme } = useTheme()

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="inline-flex min-h-9 min-w-0 items-center gap-2 rounded-full border border-light-border-subtle bg-light-status-free-bg px-3 py-1 dark:border-dark-border-subtle dark:bg-dark-status-free-bg">
        <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          <span className="animate-radar-pulse absolute inline-flex h-full w-full rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-light-status-free-dot dark:bg-dark-status-free-dot" />
        </span>
        <span className="font-label text-label-sm truncate text-light-status-free-fg dark:text-dark-status-free-fg">
          Campus Directory Synced
        </span>
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-light-border-subtle bg-light-surface text-light-text-primary transition-colors hover:bg-light-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle dark:focus-visible:ring-dark-primary"
      >
        {isDark ? (
          <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>
    </div>
  )
}

function AuthModeSwitch({ mode, onChange }) {
  return (
    <div role="tablist" aria-label="Authentication mode" className="grid grid-cols-2 gap-2">
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'login'}
        onClick={() => onChange('login')}
        className={`min-h-[44px] whitespace-nowrap rounded-md px-3 font-label text-label-lg transition-transform duration-150 active:scale-[0.97] ${
          mode === 'login' ? MODE_ACTIVE : MODE_INACTIVE
        }`}
      >
        Sign In
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'register'}
        onClick={() => onChange('register')}
        className={`min-h-[44px] whitespace-nowrap rounded-md px-3 font-label text-label-lg transition-transform duration-150 active:scale-[0.97] ${
          mode === 'register' ? MODE_ACTIVE : MODE_INACTIVE
        }`}
      >
        Register
      </button>
    </div>
  )
}

function DoorQrLinkCard() {
  return (
    <Link
      to="/cabin/10"
      className="group flex items-center justify-between gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 transition-transform duration-150 hover:bg-light-surface-subtle active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:border-dark-border-subtle dark:bg-dark-surface dark:hover:bg-dark-surface-subtle dark:focus-visible:ring-dark-primary"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-light-primary-subtle text-light-primary dark:bg-dark-primary-subtle dark:text-dark-primary">
          <QrCode className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="font-body text-body-sm truncate text-light-text-secondary dark:text-dark-text-secondary">
            Passing a faculty cabin?
          </p>
          <p className="font-title text-title-sm truncate text-light-primary dark:text-dark-primary">
            Open Public Cabin Door QR
          </p>
        </div>
      </div>
      <ChevronRight
        className="h-4 w-4 shrink-0 text-light-text-secondary transition-transform duration-150 group-hover:translate-x-0.5 dark:text-dark-text-secondary"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </Link>
  )
}

function useAuthSubmission() {
  const { login, register, demoLogin } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { isSubmitting, runWithLock } = useSubmitLock()
  const [activeAction, setActiveAction] = useState(null)

  const completeAuth = (user, message) => {
    showToast(message, 'success')
    navigate(getHomeRouteForUser(user), { replace: true })
  }

  const submitForm = (mode, form) =>
    // Why: Shared 'auth-request' lock prevents double-taps across Submit and all Demo Login buttons.
    runWithLock('auth-request', async () => {
      setActiveAction('form')
      try {
        const user =
          mode === 'login'
            ? await login({ email: form.email.trim(), password: form.password })
            : await register(buildRegisterPayload(form))
        const msg =
          mode === 'login'
            ? `Welcome back, ${user.full_name}.`
            : user.approval_status === 'PENDING'
              ? 'Account created. Awaiting Dept. Admin verification.'
              : `Welcome to SyncSpace, ${user.full_name}.`
        completeAuth(user, msg)
      } catch {
        // Error toast is emitted centrally by ToastContext via api.js error events.
      } finally {
        setActiveAction(null)
      }
    })

  const submitDemo = (role) =>
    runWithLock('auth-request', async () => {
      setActiveAction(role)
      try {
        const user = await demoLogin(role)
        completeAuth(user, `Signed in as ${user.full_name}.`)
      } catch {
        // Error toast is emitted centrally by ToastContext via api.js error events.
      } finally {
        setActiveAction(null)
      }
    })

  return { isSubmitting, activeAction, submitForm, submitDemo }
}

/**
 * Flow 1 — Campus Sign-In, Register, and One-Tap Judge Demo Logins (Screen A1).
 */
export function SignInPage() {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(INITIAL_FORM)
  const { isSubmitting, activeAction, submitForm, submitDemo } = useAuthSubmission()

  const updateField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))
  const handleSubmit = (event) => {
    event.preventDefault()
    submitForm(mode, form)
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col overflow-x-clip bg-light-canvas text-light-text-primary dark:bg-dark-canvas dark:text-dark-text-primary">
      <ColdStartBanner stickyTopClass="top-0" />
      <main className="flex flex-1 flex-col gap-4 px-4 py-4 pb-10">
        <AuthTopBar />

        <section className="flex flex-col items-center gap-2 pt-1 text-center">
          <BrandMark size="lg" />
          <h1 className="font-display text-display-lg-mobile tracking-tight">
            <span className="text-light-text-primary dark:text-dark-text-primary">Sync</span>
            <span className="text-light-primary dark:text-dark-primary">Space</span>
          </h1>
          <p className="font-body text-body-sm max-w-[290px] text-light-text-secondary dark:text-dark-text-secondary">
            Real-time faculty availability, smart cabin queues, and office-hour slots.
          </p>
        </section>

        <section
          aria-label="Campus Sign-In"
          className="flex flex-col gap-3.5 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
        >
          <AuthModeSwitch mode={mode} onChange={setMode} />
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <AuthFormFields mode={mode} form={form} updateField={updateField} />
            <button
              type="submit"
              disabled={isSubmitting}
              className="cta-sheen inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-light-primary px-4 font-label text-label-lg text-light-on-primary transition-transform duration-150 hover:bg-light-primary-hover active:scale-[0.98] disabled:cursor-wait disabled:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover dark:focus-visible:ring-dark-primary"
            >
              {activeAction === 'form' && (
                <Loader2
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  style={{ animation: 'spinLinear 900ms linear infinite' }}
                  aria-hidden="true"
                />
              )}
              {activeAction === 'form'
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Campus Account'}
            </button>
          </form>
          {mode === 'login' && (
            <p className="font-mono text-mono-code text-center text-light-text-muted dark:text-dark-text-muted">
              Mock emails: student@ · prof@ · admin@syncspace.demo
            </p>
          )}
        </section>

        <DemoLoginPanel
          isSubmitting={isSubmitting}
          activeDemoRole={activeAction !== 'form' ? activeAction : null}
          onDemoLogin={submitDemo}
        />

        <DoorQrLinkCard />
      </main>
      <ToastViewport />
    </div>
  )
}
