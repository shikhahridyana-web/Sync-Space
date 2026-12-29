import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

const INPUT_CLASS =
  'w-full min-h-[44px] rounded-md border border-light-border-subtle bg-light-surface-subtle px-3.5 py-2 font-body text-body-md text-light-text-primary placeholder:text-light-text-muted focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary-subtle dark:border-dark-border-subtle dark:bg-dark-surface-subtle dark:text-dark-text-primary dark:placeholder:text-dark-text-muted dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle'

const ROLE_ACTIVE_CLASS =
  'bg-light-primary text-light-on-primary border-[1.5px] border-transparent dark:bg-dark-primary dark:text-dark-on-primary'
const ROLE_INACTIVE_CLASS =
  'bg-light-accent-warm-subtle border-[1.5px] border-light-accent-warm text-light-accent-warm-fg font-semibold dark:bg-dark-accent-warm-subtle dark:border-dark-accent-warm dark:text-dark-accent-warm-fg'

function TextField({ id, label, type = 'text', value, onChange, placeholder, autoComplete, required = true }) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1">
      <span className="font-label text-label-sm text-light-text-primary dark:text-dark-text-primary">
        {label}
      </span>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        className={INPUT_CLASS}
      />
    </label>
  )
}

function PasswordField({ id, label, value, onChange, placeholder, autoComplete }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className="font-label text-label-sm text-light-text-primary dark:text-dark-text-primary"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
          className={`${INPUT_CLASS} pr-11`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-0 inline-flex h-11 w-11 items-center justify-center rounded-md text-light-text-secondary hover:text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:text-dark-text-secondary dark:hover:text-dark-primary dark:focus-visible:ring-dark-primary"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  )
}

function RegisterRoleSwitch({ role, onChange }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div role="tablist" aria-label="Account role" className="grid grid-cols-2 gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={role === 'STUDENT'}
          onClick={() => onChange('STUDENT')}
          className={`min-h-[44px] whitespace-nowrap rounded-md px-3 font-label text-label-lg transition-transform duration-150 active:scale-[0.97] ${
            role === 'STUDENT' ? ROLE_ACTIVE_CLASS : ROLE_INACTIVE_CLASS
          }`}
        >
          Student
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === 'PROFESSOR'}
          onClick={() => onChange('PROFESSOR')}
          className={`min-h-[44px] whitespace-nowrap rounded-md px-3 font-label text-label-lg transition-transform duration-150 active:scale-[0.97] ${
            role === 'PROFESSOR' ? ROLE_ACTIVE_CLASS : ROLE_INACTIVE_CLASS
          }`}
        >
          Faculty
        </button>
      </div>
      {role === 'PROFESSOR' && (
        <p className="font-mono text-mono-code text-center text-light-text-secondary dark:text-dark-text-secondary">
          Faculty accounts require Dept. Admin approval
        </p>
      )}
    </div>
  )
}

function FacultyExtraFields({ form, updateField }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <TextField
        id="auth-designation"
        label="Designation"
        value={form.designation}
        onChange={(val) => updateField('designation', val)}
        placeholder="Assistant Prof."
        autoComplete="organization-title"
        required={false}
      />
      <TextField
        id="auth-cabin"
        label="Cabin Code"
        value={form.cabin_number}
        onChange={(val) => updateField('cabin_number', val)}
        placeholder="AB1-312"
        autoComplete="off"
        required={false}
      />
    </div>
  )
}

function RegisterExtraFields({ form, updateField }) {
  const isProf = form.role === 'PROFESSOR'
  return (
    <>
      <TextField
        id="auth-department"
        label="Department"
        value={form.department}
        onChange={(val) => updateField('department', val)}
        placeholder="Computer Science & Engineering"
        autoComplete="organization"
      />
      <TextField
        id="auth-roll-faculty-id"
        label={isProf ? 'Faculty ID' : 'Roll Number'}
        value={form.roll_or_faculty_id}
        onChange={(val) => updateField('roll_or_faculty_id', val)}
        placeholder={isProf ? 'FAC-CSE-104' : '25CS1042'}
        autoComplete="off"
      />
      {isProf ? (
        <FacultyExtraFields form={form} updateField={updateField} />
      ) : (
        <TextField
          id="auth-academic-year"
          label="Academic Year"
          value={form.academic_year}
          onChange={(val) => updateField('academic_year', val)}
          placeholder="2nd Year"
          autoComplete="off"
          required={false}
        />
      )}
    </>
  )
}

/**
 * Controlled Sign-In and Register fields matching docs/API_SPEC.md snake_case keys verbatim.
 */
export function AuthFormFields({ mode, form, updateField }) {
  const isRegister = mode === 'register'
  const emailPlaceholder = isRegister && form.role === 'PROFESSOR' ? 'prof@syncspace.demo' : 'student@syncspace.demo'

  return (
    <div className="flex flex-col gap-3">
      {isRegister && (
        <>
          <RegisterRoleSwitch role={form.role} onChange={(next) => updateField('role', next)} />
          <TextField
            id="auth-full-name"
            label="Full Name"
            value={form.full_name}
            onChange={(val) => updateField('full_name', val)}
            placeholder={form.role === 'PROFESSOR' ? 'Dr. Maya Rao' : 'Aarav Mehta'}
            autoComplete="name"
          />
        </>
      )}
      <TextField
        id="auth-email"
        label="Campus Email"
        type="email"
        value={form.email}
        onChange={(val) => updateField('email', val)}
        placeholder={emailPlaceholder}
        autoComplete="email"
      />
      <PasswordField
        id="auth-password"
        label="Password"
        value={form.password}
        onChange={(val) => updateField('password', val)}
        placeholder={isRegister ? 'Create a password' : 'Enter password'}
        autoComplete={isRegister ? 'new-password' : 'current-password'}
      />
      {isRegister && <RegisterExtraFields form={form} updateField={updateField} />}
    </div>
  )
}
