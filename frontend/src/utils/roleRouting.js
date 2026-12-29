/**
 * Role-based routing, labels, and Stitch bottom-nav configs for SyncSpace.
 * Labels, counts, and wave colors match docs/DESIGN.md Section 4 verbatim.
 */

export const ROLE_NAV_CONFIG = {
  STUDENT: {
    label: 'Student',
    headerSubtitle: 'Student Portal',
    homePath: '/student',
    gradientId: 'studentWaveGrad',
    waveTop: '#1A968E',
    waveBottom: '#0F666C',
    activeCircleClass: 'bg-[#0F666C] text-white ring-2 ring-white dark:ring-dark-surface-chrome',
    activeLabelClass: 'text-[#0F666C] dark:text-[#2FD0C2] font-semibold',
    focusRingClass: 'focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary',
    tabs: [
      { key: 'dashboard', label: 'Dashboard', path: '/student', icon: 'dashboard', end: true },
      { key: 'directory', label: 'Directory', path: '/student/directory', icon: 'users' },
      { key: 'queues', label: 'Queues', path: '/student/queues', icon: 'ticket' },
      { key: 'settings', label: 'Settings', path: '/student/settings', icon: 'settings' },
    ],
  },
  PROFESSOR: {
    label: 'Professor',
    headerSubtitle: 'Faculty Console',
    homePath: '/professor',
    gradientId: 'profWaveGrad',
    waveTop: '#2A71C4',
    waveBottom: '#155E75',
    activeCircleClass: 'bg-[#155E75] text-white ring-2 ring-white dark:ring-dark-surface-chrome',
    activeLabelClass: 'text-[#155E75] dark:text-[#93C5FD] font-semibold',
    focusRingClass: 'focus-visible:ring-professor-marine dark:focus-visible:ring-dark-status-in-class-fg',
    tabs: [
      { key: 'dashboard', label: 'Dashboard', path: '/professor', icon: 'dashboard', end: true },
      { key: 'queue', label: 'Queue', path: '/professor/queue', icon: 'users' },
      { key: 'timetable', label: 'Timetable', path: '/professor/timetable', icon: 'calendar' },
      { key: 'settings', label: 'Settings', path: '/professor/settings', icon: 'settings' },
    ],
  },
  ADMIN: {
    label: 'Dept. Admin',
    headerSubtitle: 'Dept. Admin',
    homePath: '/admin',
    gradientId: 'adminWaveGrad',
    waveTop: '#E86B43',
    waveBottom: '#B83D1A',
    activeCircleClass: 'bg-[#D45530] text-white ring-2 ring-white dark:ring-dark-surface-chrome',
    activeLabelClass: 'text-[#A83B1C] dark:text-[#FF9F82] font-semibold',
    focusRingClass: 'focus-visible:ring-light-accent-warm dark:focus-visible:ring-dark-accent-warm',
    tabs: [
      { key: 'overrides', label: 'Overrides', path: '/admin', icon: 'shield', end: true },
      { key: 'timetables', label: 'Timetables', path: '/admin/moderation', icon: 'calendar' },
      { key: 'settings', label: 'Settings', path: '/admin/settings', icon: 'settings' },
    ],
  },
}

export function getRoleConfig(role) {
  return ROLE_NAV_CONFIG[role] || ROLE_NAV_CONFIG.STUDENT
}

export function getRoleLabel(role) {
  return getRoleConfig(role).label
}

export function getHomeRouteForUser(user) {
  if (!user) return '/login'
  // Why: Hold unapproved faculty on /pending-approval so fake accounts never reach live controls.
  if (user.role === 'PROFESSOR' && user.approval_status !== 'APPROVED') {
    return '/pending-approval'
  }
  return getRoleConfig(user.role).homePath
}

export function isUserRestricted(user) {
  return Boolean(user?.banned_until && Date.parse(user.banned_until) > Date.now())
}
