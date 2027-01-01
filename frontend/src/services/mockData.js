/**
 * SyncSpace stateful offline mock database and dispatcher (Step A4).
 *
 * Follows docs/API_SPEC.md & docs/SCHEMA.sql verbatim (strict snake_case, ISO-8601 UTC ending in 'Z')
 * and docs/APP_FLOW.md Section 3 deterministic fictional demo accounts. Zero real student data.
 */

const MAX_ACTIVE_QUEUES = 2
const ACCEPT_WINDOW_SEC = 120
const ARRIVAL_WINDOW_SEC = 240
const COOLDOWN_MINUTES = 15
const RATE_LIMIT_MAX_ACTIONS = 6
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000
const ACTIVE_STATUSES = new Set(['WAITING', 'CALLED', 'ON_THE_WAY', 'IN_MEETING'])
// Why: Mirror SCHEMA.sql uq_active_student_prof_queue so PAUSED rows also prevent duplicate joins.
const NON_TERMINAL_QUEUE_STATUSES = new Set([
  'WAITING',
  'CALLED',
  'ON_THE_WAY',
  'IN_MEETING',
  'PAUSED',
])
const UNAVAILABLE_STATUSES = new Set(['IN_CLASS', 'BUSY', 'ON_LEAVE', 'OFFLINE'])
const VALID_PURPOSES = new Set(['SIGNATURE', 'DOUBT', 'PROJECT_REVIEW', 'GRADE_QUERY', 'OTHER'])
const DEPT_ALIAS_MAP = {
  cse: 'computer science',
  ece: 'electronics',
  ee: 'electrical',
  me: 'mechanical',
}

function toUtcIso(timestampMs = Date.now()) {
  // Why: Trim milliseconds so mock timestamps match docs/API_SPEC.md ISO-8601 UTC format verbatim.
  return new Date(timestampMs).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function addMinutesIso(minutes) {
  return toUtcIso(Date.now() + minutes * 60 * 1000)
}

function formatUtcDate(daysOffset = 0) {
  return new Date(Date.now() + daysOffset * 86400000).toISOString().slice(0, 10)
}

function getMondayDayOfWeek(date = new Date()) {
  // Why: Convert JS getUTCDay() (0=Sun..6=Sat) to SCHEMA.sql / Python weekday() (0=Mon..6=Sun).
  return (date.getUTCDay() + 6) % 7
}

function cloneJson(value) {
  // Why: Deep-cloning prevents React components from mutating in-memory mock state by reference.
  return JSON.parse(JSON.stringify(value))
}

function okResponse(status, payload) {
  return { ok: true, status, body: cloneJson({ ...payload, server_time_utc: toUtcIso() }) }
}

function errorResponse(status, code, message, details = {}) {
  return {
    ok: false,
    status,
    body: cloneJson({ code, message, details, server_time_utc: toUtcIso() }),
  }
}

function makeUser(overrides) {
  return {
    id: 0,
    full_name: '',
    email: '',
    role: 'STUDENT',
    department: 'Computer Science & Engineering',
    roll_or_faculty_id: null,
    academic_year: null,
    designation: null,
    cabin_number: null,
    avatar_initials: 'SS',
    profile_completed: true,
    approval_status: 'APPROVED',
    consecutive_misses: 0,
    cooldown_until: null,
    banned_until: null,
    ban_reason: null,
    queue_mode: 'OPEN',
    campus_hours_start: '08:30:00',
    campus_hours_end: '18:00:00',
    campus_only_visibility: true,
    door_qr_detail_level: 'STANDARD',
    push_enabled: true,
    backup_alerts_enabled: true,
    theme_preference: 'light',
    accept_window_sec: ACCEPT_WINDOW_SEC,
    arrival_window_sec: ARRIVAL_WINDOW_SEC,
    zombie_nudge_mins: 25,
    ...overrides,
  }
}

const SEED_USER_SPECS = [
  {
    id: 1,
    full_name: 'Aarav Mehta',
    email: 'student@syncspace.demo',
    role: 'STUDENT',
    roll_or_faculty_id: '25CS1042',
    academic_year: '2nd Year',
    avatar_initials: 'AM',
  },
  {
    id: 2,
    full_name: 'Riya Singh',
    email: 'riya@syncspace.demo',
    role: 'STUDENT',
    roll_or_faculty_id: '25CS1088',
    academic_year: '2nd Year',
    avatar_initials: 'RS',
  },
  {
    id: 3,
    full_name: 'Kabir Verma',
    email: 'restricted@syncspace.demo',
    role: 'STUDENT',
    roll_or_faculty_id: '25CS1099',
    academic_year: '3rd Year',
    avatar_initials: 'KV',
    consecutive_misses: 3,
    banned_offset_mins: 24 * 60,
    ban_reason: 'Repeated join/cancel queue spam',
  },
  {
    id: 4,
    full_name: 'Dr. Vikram Rao',
    email: 'prof@syncspace.demo',
    role: 'PROFESSOR',
    designation: 'Associate Professor',
    cabin_number: 'AB1-312',
    avatar_initials: 'VR',
    queue_mode: 'OPEN',
  },
  {
    id: 5,
    full_name: 'Prof. Ananya Sen',
    email: 'sen@syncspace.demo',
    role: 'PROFESSOR',
    designation: 'Assistant Professor',
    cabin_number: 'AB1-208',
    avatar_initials: 'AS',
    queue_mode: 'CLOSED',
  },
  {
    id: 6,
    full_name: 'Dr. Rajesh Iyer',
    email: 'iyer@syncspace.demo',
    role: 'PROFESSOR',
    designation: 'Professor',
    cabin_number: 'AB2-105',
    avatar_initials: 'RI',
    queue_mode: 'CLOSING_SOON',
  },
  {
    id: 7,
    full_name: 'Prof. Meera Nair',
    email: 'nair@syncspace.demo',
    role: 'PROFESSOR',
    designation: 'Assistant Professor',
    cabin_number: 'AB1-410',
    avatar_initials: 'MN',
    queue_mode: 'CLOSED',
  },
  {
    id: 8,
    full_name: 'Dr. Arjun Kapoor',
    email: 'pending.prof@syncspace.demo',
    role: 'PROFESSOR',
    designation: 'Assistant Professor',
    cabin_number: 'AB2-304',
    avatar_initials: 'AK',
    approval_status: 'PENDING',
    queue_mode: 'CLOSED',
  },
  {
    id: 9,
    full_name: 'Sunita Kulkarni',
    email: 'admin@syncspace.demo',
    role: 'ADMIN',
    roll_or_faculty_id: 'ADM-CSE-01',
    designation: 'Department Administrator',
    avatar_initials: 'SK',
  },
]

const SEED_FACULTY_META_SPECS = {
  4: {
    live_status: 'FREE',
    status_source: 'AUTO_TIMETABLE',
    status_subtitle: 'Office Hours until 06:00 PM',
    next_free_estimate: 'Available Now',
    next_class: {
      title: 'Design & Analysis of Algorithms',
      start_time: '14:00:00',
      room: 'Room 402',
    },
  },
  5: {
    live_status: 'IN_CLASS',
    status_source: 'AUTO_TIMETABLE',
    status_subtitle: 'In Lecture · Free at 04:00 PM',
    next_free_estimate: '04:00 PM',
    next_class: {
      title: 'Operating Systems (CSE2012)',
      start_time: '14:00:00',
      room: 'Room 204',
    },
  },
  6: {
    live_status: 'CLOSING_SOON',
    status_source: 'AUTO_TIMETABLE',
    status_subtitle: 'Draining current line before class',
    next_free_estimate: 'Tomorrow 10:00 AM',
    next_class: {
      title: 'Database Systems (CSE3001)',
      start_time: '16:00:00',
      room: 'Hall 101',
    },
  },
  7: {
    live_status: 'BUSY',
    status_source: 'MANUAL_OVERRIDE',
    status_subtitle: 'Urgent department phone call',
    override_offset_mins: 30,
    override_reason: 'Urgent department phone call',
    next_free_estimate: 'In ~30 mins',
    next_class: {
      title: 'Computer Networks (CSE3010)',
      start_time: '17:00:00',
      room: 'Room 305',
    },
  },
  8: {
    live_status: 'OFFLINE',
    status_source: 'AUTO_TIMETABLE',
    status_subtitle: 'Pending department verification',
    next_free_estimate: 'Pending Approval',
    next_class: null,
  },
}

const SEED_TIMETABLE_SPECS = [
  {
    id: 101,
    prof_id: 4,
    day_offset: 0,
    start_time: '08:30:00',
    end_time: '18:00:00',
    block_type: 'OFFICE_HOURS',
    title: 'Algorithms & Project Office Hours',
    room: 'AB1-312',
    live_state: 'ACTIVE',
  },
  {
    id: 102,
    prof_id: 4,
    day_offset: 1,
    start_time: '10:00:00',
    end_time: '11:00:00',
    block_type: 'LECTURE',
    title: 'Design & Analysis of Algorithms (CSE2004)',
    room: 'Room 402',
    live_state: 'UPCOMING',
  },
  {
    id: 103,
    prof_id: 5,
    day_offset: 0,
    start_time: '14:00:00',
    end_time: '15:30:00',
    block_type: 'LECTURE',
    title: 'Operating Systems (CSE2012)',
    room: 'Room 204',
    live_state: 'ACTIVE',
    booked_slots_count: 1,
  },
  {
    id: 104,
    prof_id: 6,
    day_offset: 0,
    start_time: '16:00:00',
    end_time: '17:00:00',
    block_type: 'LECTURE',
    title: 'Database Systems (CSE3001)',
    room: 'Hall 101',
    live_state: 'UPCOMING',
  },
  {
    id: 105,
    prof_id: 7,
    day_offset: 0,
    start_time: '17:00:00',
    end_time: '18:00:00',
    block_type: 'LAB',
    title: 'Networks Lab (CSE3010L)',
    room: 'Lab 2',
    live_state: 'UPCOMING',
  },
]

const SEED_SLOT_SPECS = [
  { id: 301, prof_id: 4, day_offset: 1, start_time: '10:30:00', end_time: '11:00:00' },
  { id: 302, prof_id: 4, day_offset: 2, start_time: '15:00:00', end_time: '15:30:00' },
  {
    id: 303,
    prof_id: 5,
    day_offset: 1,
    start_time: '11:00:00',
    end_time: '11:30:00',
    status: 'BOOKED',
    booked_by_student_id: 1,
    purpose: 'DOUBT',
    purpose_note: 'Process scheduling numericals',
  },
  { id: 304, prof_id: 5, day_offset: 1, start_time: '14:00:00', end_time: '14:30:00' },
  { id: 305, prof_id: 5, day_offset: 2, start_time: '15:00:00', end_time: '15:30:00' },
  { id: 306, prof_id: 5, day_offset: 3, start_time: '11:00:00', end_time: '11:30:00' },
  { id: 307, prof_id: 5, day_offset: 4, start_time: '16:00:00', end_time: '16:30:00' },
  { id: 308, prof_id: 6, day_offset: 2, start_time: '11:00:00', end_time: '11:30:00' },
  { id: 309, prof_id: 6, day_offset: 1, start_time: '11:00:00', end_time: '11:30:00' },
  {
    id: 310,
    prof_id: 7,
    day_offset: -1,
    start_time: '16:00:00',
    end_time: '16:30:00',
    status: 'CANCELLED_BY_FACULTY',
    booked_by_student_id: 1,
    purpose: 'PROJECT_REVIEW',
    purpose_note: 'Lab evaluation review',
    cancel_reason: 'Cancelled — Prof. On Leave',
  },
]

const SEED_QUEUE_SPECS = [
  {
    id: 54,
    prof_id: 4,
    student_id: 2,
    purpose: 'DOUBT',
    purpose_note: 'Dynamic programming memoization check',
    position: 1,
    created_offset_mins: -18,
  },
  {
    id: 55,
    prof_id: 4,
    student_id: 1,
    purpose: 'PROJECT_REVIEW',
    purpose_note: 'Sprint 2 API contract review',
    group_size: 2,
    teammates: ['Riya Singh (25CS1088)'],
    position: 2,
    created_offset_mins: -12,
  },
  {
    id: 56,
    prof_id: 4,
    student_id: null,
    walkin_name: 'Rohan Verma',
    walkin_roll: '25CS1102',
    is_walkin: true,
    purpose: 'SIGNATURE',
    purpose_note: 'Scholarship bonafide form',
    position: 3,
    created_offset_mins: -5,
  },
  {
    id: 57,
    prof_id: 6,
    student_id: null,
    walkin_name: 'Neha Joshi',
    walkin_roll: '25CS1076',
    is_walkin: true,
    purpose: 'GRADE_QUERY',
    purpose_note: 'Mid-sem SQL rubric clarification',
    position: 1,
    created_offset_mins: -8,
  },
]

function buildSeedUsers() {
  return SEED_USER_SPECS.map(({ banned_offset_mins, ...rest }) =>
    makeUser({
      ...rest,
      banned_until: banned_offset_mins ? addMinutesIso(banned_offset_mins) : null,
    }),
  )
}

function buildSeedFacultyMeta() {
  const result = {}
  Object.entries(SEED_FACULTY_META_SPECS).forEach(([profId, spec]) => {
    const { override_offset_mins, ...rest } = spec
    result[profId] = {
      override_expires_at: override_offset_mins ? addMinutesIso(override_offset_mins) : null,
      override_reason: null,
      unresolved_empty_flags: 0,
      is_after_hours: false,
      ...rest,
    }
  })
  return result
}

function buildSeedTimetables() {
  const todayDow = getMondayDayOfWeek()
  return SEED_TIMETABLE_SPECS.map(({ day_offset, ...rest }) => ({
    day_of_week: (todayDow + day_offset) % 7,
    is_cancelled: false,
    cancel_reason: null,
    booked_slots_count: 0,
    ...rest,
  }))
}

function buildSeedSlots() {
  return SEED_SLOT_SPECS.map(({ day_offset, ...rest }) => ({
    slot_date: formatUtcDate(day_offset),
    status: 'OPEN',
    booked_by_student_id: null,
    purpose: null,
    purpose_note: null,
    group_size: 1,
    teammates: [],
    cancel_reason: null,
    ...rest,
  }))
}

function buildSeedQueueEntries() {
  return SEED_QUEUE_SPECS.map(({ created_offset_mins, ...rest }) => ({
    walkin_name: null,
    walkin_roll: null,
    is_walkin: false,
    group_size: 1,
    teammates: [],
    status: 'WAITING',
    priority_note: null,
    is_student_reachable: true,
    created_at: addMinutesIso(created_offset_mins),
    called_at: null,
    accept_expires_at: null,
    accepted_at: null,
    arrival_expires_at: null,
    meeting_started_at: null,
    completed_at: null,
    ...rest,
  }))
}

// Why: Mirror backend DepartmentSettingsResponse field names at the top level verbatim.
const SEED_DEPARTMENT_SETTINGS = {
  department: 'Computer Science & Engineering',
  default_hours_start: '08:30:00',
  default_hours_end: '18:00:00',
  max_active_queues_per_student: MAX_ACTIVE_QUEUES,
  missed_turn_cooldown_mins: COOLDOWN_MINUTES,
  spam_window_mins: 5,
  spam_max_actions: RATE_LIMIT_MAX_ACTIONS,
  override_audit_alerts: true,
}

function buildSeedNotifications() {
  return [
    {
      id: 1,
      user_id: 1,
      type: 'QUEUE_JOINED',
      title: 'Joined Dr. Vikram Rao queue',
      message: 'You are #2 in line at AB1-312.',
      is_read: false,
      created_at: addMinutesIso(-12),
    },
    {
      id: 2,
      user_id: 1,
      type: 'SLOT_BOOKED',
      title: 'Weekly slot confirmed',
      message: 'Prof. Ananya Sen · Tomorrow 11:00 AM – 11:30 AM.',
      is_read: false,
      created_at: addMinutesIso(-45),
    },
  ]
}

function createInitialState() {
  return {
    users: buildSeedUsers(),
    facultyMeta: buildSeedFacultyMeta(),
    timetables: buildSeedTimetables(),
    slots: buildSeedSlots(),
    queueEntries: buildSeedQueueEntries(),
    actionLogs: [],
    notifications: buildSeedNotifications(),
    adminLogs: [
      {
        id: 1,
        admin_id: 9,
        admin_name: 'Sunita Kulkarni',
        action_type: 'STUDENT_BANNED',
        target_user_id: 3,
        target_user_name: 'Kabir Verma (25CS1099)',
        details: 'Repeated join/cancel queue spam',
        created_at: addMinutesIso(-120),
      },
    ],
    settings: { ...SEED_DEPARTMENT_SETTINGS, updated_at: toUtcIso() },
    nextId: 500,
  }
}

let state = createInitialState()

export function resetMockState() {
  state = createInitialState()
}

function takeNextId() {
  state.nextId += 1
  return state.nextId
}

function findUserById(userId) {
  return state.users.find((user) => user.id === Number(userId)) || null
}

function findProfessorById(profId) {
  const user = findUserById(profId)
  return user && user.role === 'PROFESSOR' ? user : null
}

function parseMockToken(authToken) {
  if (!authToken || !authToken.startsWith('mock.')) {
    return null
  }
  const userId = Number(authToken.split('.')[2])
  return Number.isFinite(userId) ? findUserById(userId) : null
}

function makeMockToken(user) {
  return `mock.${user.role}.${user.id}`
}

function pushNotification(userId, type, title, message) {
  if (!userId) {
    return
  }
  state.notifications.unshift({
    id: takeNextId(),
    user_id: userId,
    type,
    title,
    message,
    is_read: false,
    created_at: toUtcIso(),
  })
}

function repackProfessorQueue(profId) {
  const waiting = state.queueEntries
    .filter((entry) => entry.prof_id === profId && entry.status === 'WAITING')
    .sort((a, b) => a.position - b.position || a.id - b.id)
  waiting.forEach((entry, index) => {
    entry.position = index + 1
  })
}

function countActiveQueuesForStudent(studentId) {
  return state.queueEntries.filter(
    (entry) => entry.student_id === studentId && ACTIVE_STATUSES.has(entry.status),
  ).length
}

function getFacultyQueueStats(profId, viewerUser) {
  const waiting = state.queueEntries.filter(
    (entry) => entry.prof_id === profId && entry.status === 'WAITING',
  )
  const myActive = viewerUser
    ? state.queueEntries.find(
        (entry) =>
          entry.prof_id === profId &&
          entry.student_id === viewerUser.id &&
          ACTIVE_STATUSES.has(entry.status),
      )
    : null
  return {
    waitingCount: waiting.length,
    walkinCount: waiting.filter((entry) => entry.is_walkin).length,
    openSlotsCount: state.slots.filter((slot) => slot.prof_id === profId && slot.status === 'OPEN').length,
    myActiveId: myActive ? myActive.id : null,
  }
}

function serializeFacultyCard(prof, viewerUser = null) {
  const meta = state.facultyMeta[prof.id]
  const stats = getFacultyQueueStats(prof.id, viewerUser)
  return {
    id: prof.id,
    full_name: prof.full_name,
    designation: prof.designation,
    department: prof.department,
    cabin_number: prof.cabin_number,
    avatar_initials: prof.avatar_initials,
    live_status: meta.live_status,
    status_source: meta.status_source,
    status_subtitle: meta.status_subtitle,
    override_expires_at: meta.override_expires_at,
    override_reason: meta.override_reason,
    queue_mode: prof.queue_mode,
    waiting_count: stats.waitingCount,
    walkin_count: stats.walkinCount,
    estimated_wait_mins: stats.waitingCount * 6,
    next_free_estimate: meta.next_free_estimate,
    next_class: meta.next_class,
    open_slots_count: stats.openSlotsCount,
    current_student_joined: Boolean(stats.myActiveId),
    current_student_entry_id: stats.myActiveId,
    unresolved_empty_flags: meta.unresolved_empty_flags,
  }
}

function serializeQueueEntry(entry) {
  const prof = findProfessorById(entry.prof_id)
  const student = entry.student_id ? findUserById(entry.student_id) : null
  const totalWaiting = state.queueEntries.filter(
    (row) => row.prof_id === entry.prof_id && row.status === 'WAITING',
  ).length
  const waitMins = entry.status === 'WAITING' ? Math.max(0, entry.position - 1) * 6 : 0
  return {
    id: entry.id,
    prof_id: entry.prof_id,
    professor_name: prof ? prof.full_name : 'Faculty',
    professor_cabin: prof ? prof.cabin_number : null,
    professor_status: prof ? state.facultyMeta[prof.id].live_status : 'OFFLINE',
    student_id: entry.student_id,
    student_name: entry.is_walkin ? entry.walkin_name : student?.full_name || 'Student',
    student_roll: entry.is_walkin ? entry.walkin_roll : student?.roll_or_faculty_id || null,
    is_walkin: entry.is_walkin,
    purpose: entry.purpose,
    purpose_note: entry.purpose_note,
    group_size: entry.group_size,
    teammates: entry.teammates,
    status: entry.status,
    position: entry.status === 'WAITING' ? entry.position : null,
    total_waiting: totalWaiting,
    estimated_wait_mins: waitMins,
    priority_note: entry.priority_note,
    is_student_reachable: entry.is_student_reachable,
    created_at: entry.created_at,
    called_at: entry.called_at,
    accept_expires_at: entry.accept_expires_at,
    accepted_at: entry.accepted_at,
    arrival_expires_at: entry.arrival_expires_at,
    meeting_started_at: entry.meeting_started_at,
    completed_at: entry.completed_at,
  }
}

function findOverlappingSlot(studentId, targetSlot) {
  return state.slots.find(
    (slot) =>
      slot.id !== targetSlot.id &&
      slot.status === 'BOOKED' &&
      slot.booked_by_student_id === studentId &&
      slot.slot_date === targetSlot.slot_date &&
      slot.start_time < targetSlot.end_time &&
      slot.end_time > targetSlot.start_time,
  )
}

// Why: Match backend WeeklySlotResponse.conflict_details plain-string format verbatim.
function formatConflictDetails(conflict) {
  if (!conflict) {
    return null
  }
  const conflictProf = findProfessorById(conflict.prof_id)
  let profName = 'another booking'
  if (conflictProf) {
    profName = conflictProf.full_name
  }
  const startHm = String(conflict.start_time || '').slice(0, 5)
  const endHm = String(conflict.end_time || '').slice(0, 5)
  return `Conflicts with ${profName} (${startHm}–${endHm})`
}

function serializeSlot(slot, viewerUser = null) {
  const prof = findProfessorById(slot.prof_id)
  const bookedBy = slot.booked_by_student_id ? findUserById(slot.booked_by_student_id) : null
  const conflict =
    viewerUser && viewerUser.role === 'STUDENT' && slot.status === 'OPEN'
      ? findOverlappingSlot(viewerUser.id, slot)
      : null
  return {
    id: slot.id,
    prof_id: slot.prof_id,
    professor_name: prof ? prof.full_name : 'Faculty',
    professor_cabin: prof ? prof.cabin_number : null,
    slot_date: slot.slot_date,
    start_time: slot.start_time,
    end_time: slot.end_time,
    status: slot.status,
    is_booked_by_me: Boolean(viewerUser && slot.booked_by_student_id === viewerUser.id),
    has_my_conflict: Boolean(conflict),
    conflict_details: formatConflictDetails(conflict),
    booked_student_name: bookedBy ? bookedBy.full_name : null,
    purpose: slot.purpose,
    group_size: slot.group_size,
    cancel_reason: slot.cancel_reason,
  }
}

function requireAuth(authToken) {
  const user = parseMockToken(authToken)
  if (!user) {
    return { error: errorResponse(401, 'UNAUTHORIZED', 'Please sign in to continue.') }
  }
  return { user }
}

function requireApprovedProfessor(authToken) {
  const auth = requireAuth(authToken)
  if (auth.error) return auth
  if (auth.user.role !== 'PROFESSOR') {
    return { error: errorResponse(403, 'ROLE_FORBIDDEN', 'Faculty access required.') }
  }
  if (auth.user.approval_status !== 'APPROVED') {
    return {
      error: errorResponse(
        403,
        'FACULTY_PENDING_APPROVAL',
        'Your faculty account is awaiting department approval.',
      ),
    }
  }
  return auth
}

function requireAdmin(authToken) {
  const auth = requireAuth(authToken)
  if (auth.error) return auth
  if (auth.user.role !== 'ADMIN') {
    return { error: errorResponse(403, 'ROLE_FORBIDDEN', 'Department admin access required.') }
  }
  return auth
}

function requireActiveStudent(authToken, checkRestriction = false) {
  const auth = requireAuth(authToken)
  if (auth.error) return auth
  if (auth.user.role !== 'STUDENT') {
    return { error: errorResponse(403, 'ROLE_FORBIDDEN', 'Student access required.') }
  }
  // Why: Block restricted students from queue joins and slot bookings until their ban timestamp expires.
  if (checkRestriction && auth.user.banned_until && Date.parse(auth.user.banned_until) > Date.now()) {
    return {
      error: errorResponse(
        403,
        'ACCOUNT_RESTRICTED',
        'Your account is temporarily restricted from joining queues or booking slots.',
        { banned_until: auth.user.banned_until, ban_reason: auth.user.ban_reason },
      ),
    }
  }
  return auth
}

function isRateLimited(studentId, profId) {
  const cutoffMs = Date.now() - RATE_LIMIT_WINDOW_MS
  const recentCount = state.actionLogs.filter(
    (log) =>
      log.student_id === studentId &&
      log.prof_id === profId &&
      log.timestamp_ms >= cutoffMs,
  ).length
  return recentCount >= RATE_LIMIT_MAX_ACTIONS
}

const VALID_OVERRIDE_STATUSES = new Set(['FREE', 'BUSY', 'AWAY', 'ON_LEAVE'])
const VALID_EXPIRY_RULES = new Set([
  '15_MINS',
  '30_MINS',
  '1_HOUR',
  'UNTIL_NEXT_CLASS',
  'END_OF_DAY',
  'CUSTOM',
])

function resolveTimeTodayUtcIso(timeStr, fallbackMins) {
  const [rawH, rawM] = String(timeStr || '').split(':')
  const hours = Number(rawH)
  const minutes = Number(rawM || 0)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return addMinutesIso(fallbackMins)
  }
  const candidate = new Date()
  candidate.setHours(hours, minutes, 0, 0)
  // Why: Keep demo countdowns positive even if judges test outside scheduled class or campus hours.
  if (candidate.getTime() <= Date.now() + 60 * 1000) {
    return addMinutesIso(fallbackMins)
  }
  return toUtcIso(candidate.getTime())
}

function computeOverrideExpiry(expiryRule, customExpiresAt, prof = null, meta = null) {
  const ruleMinutes = { '15_MINS': 15, '30_MINS': 30, '1_HOUR': 60 }
  if (ruleMinutes[expiryRule]) return addMinutesIso(ruleMinutes[expiryRule])
  if (expiryRule === 'UNTIL_NEXT_CLASS') {
    return resolveTimeTodayUtcIso(meta?.next_class?.start_time, 90)
  }
  if (expiryRule === 'END_OF_DAY') {
    return resolveTimeTodayUtcIso(prof?.campus_hours_end || '18:00:00', 180)
  }
  if (expiryRule === 'CUSTOM' && customExpiresAt) {
    const parsedMs = Date.parse(customExpiresAt)
    return Number.isFinite(parsedMs) && parsedMs > Date.now() ? toUtcIso(parsedMs) : null
  }
  return null
}

function cancelActiveCallsForProfessor(profId, reason) {
  let cancelledCount = 0
  state.queueEntries.forEach((entry) => {
    if (entry.prof_id === profId && entry.status === 'CALLED') {
      entry.status = 'CANCELLED'
      entry.priority_note = reason || 'Professor switched to unavailable'
      cancelledCount += 1
      pushNotification(
        entry.student_id,
        'CALL_CANCELLED',
        'Call-in cancelled',
        reason || 'Professor became unavailable during countdown.',
      )
    }
  })
  return cancelledCount
}

function handleAuthLogin(body) {
  const email = String(body?.email || '').toLowerCase()
  const user = state.users.find((candidate) => candidate.email.toLowerCase() === email)
  if (!user) {
    return errorResponse(401, 'UNAUTHORIZED', 'Invalid demo email or password.')
  }
  return okResponse(200, { access_token: makeMockToken(user), token_type: 'bearer', user })
}

function handleDemoLogin(body) {
  // Why: Seeded demo IDs match backend/seed.py order (students 1-3, faculty 4-8, admin 9).
  const roleMap = {
    STUDENT: 1,
    PROFESSOR: 4,
    ADMIN: 9,
    PENDING_PROFESSOR: 8,
    RESTRICTED_STUDENT: 3,
  }
  const user = roleMap[body?.role] ? findUserById(roleMap[body.role]) : null
  if (!user) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Unsupported demo role.')
  }
  return okResponse(200, { access_token: makeMockToken(user), token_type: 'bearer', user })
}

function registerFacultyMeta(profId) {
  state.facultyMeta[profId] = {
    live_status: 'OFFLINE',
    status_source: 'AUTO_TIMETABLE',
    status_subtitle: 'Pending department verification',
    override_expires_at: null,
    override_reason: null,
    next_free_estimate: 'Pending Approval',
    next_class: null,
    unresolved_empty_flags: 0,
    is_after_hours: false,
  }
}

function handleRegister(body) {
  if (!body?.email || !body?.full_name) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Full name and email are required.')
  }
  const role = body.role === 'PROFESSOR' ? 'PROFESSOR' : 'STUDENT'
  const initials = body.full_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('')
  const newUser = makeUser({
    id: takeNextId(),
    full_name: body.full_name,
    email: body.email,
    role,
    department: body.department || 'Computer Science & Engineering',
    roll_or_faculty_id: body.roll_or_faculty_id || null,
    academic_year: body.academic_year || null,
    designation: body.designation || null,
    cabin_number: body.cabin_number || null,
    avatar_initials: initials || 'SS',
    // Why: Mirror docs/API_SPEC.md anti-impersonation guard so new faculty start PENDING.
    approval_status: role === 'PROFESSOR' ? 'PENDING' : 'APPROVED',
  })
  state.users.push(newUser)
  if (role === 'PROFESSOR') registerFacultyMeta(newUser.id)
  return okResponse(201, { access_token: makeMockToken(newUser), token_type: 'bearer', user: newUser })
}

function handleAuthRoute(method, path, body, authToken) {
  if (method === 'POST' && path === '/api/auth/register') return handleRegister(body)
  if (method === 'POST' && path === '/api/auth/login') return handleAuthLogin(body)
  if (method === 'POST' && path === '/api/auth/demo-login') return handleDemoLogin(body)

  const auth = requireAuth(authToken)
  if (method === 'GET' && path === '/api/auth/me') {
    if (auth.error) return auth.error
    const unread = state.notifications.filter((item) => item.user_id === auth.user.id && !item.is_read).length
    return okResponse(200, { user: auth.user, unread_notifications: unread })
  }
  if (method === 'PATCH' && (path === '/api/auth/profile' || path === '/api/auth/preferences')) {
    if (auth.error) return auth.error
    Object.assign(auth.user, body || {})
    return okResponse(200, { user: auth.user })
  }
  return null
}

function filterFacultyList(query, viewerUser) {
  let list = state.users
    .filter((user) => user.role === 'PROFESSOR' && user.approval_status === 'APPROVED')
    .map((prof) => serializeFacultyCard(prof, viewerUser))

  if (query?.search) {
    const rawNeedle = String(query.search).toLowerCase().trim()
    const expandedNeedle = DEPT_ALIAS_MAP[rawNeedle] || rawNeedle
    list = list.filter((item) => {
      const dept = item.department.toLowerCase()
      return (
        item.full_name.toLowerCase().includes(rawNeedle) ||
        String(item.cabin_number || '').toLowerCase().includes(rawNeedle) ||
        dept.includes(rawNeedle) ||
        dept.includes(expandedNeedle)
      )
    })
  }
  if (query?.department) {
    const rawDept = String(query.department).toLowerCase().trim()
    const expandedDept = DEPT_ALIAS_MAP[rawDept] || rawDept
    list = list.filter((item) => item.department.toLowerCase().includes(expandedDept))
  }
  if (query?.status) list = list.filter((item) => item.live_status === query.status)
  if (query?.queue_open === 'true' || query?.queue_open === true) {
    list = list.filter((item) => item.queue_mode === 'OPEN')
  }
  if (query?.sort === 'wait') list.sort((a, b) => a.estimated_wait_mins - b.estimated_wait_mins)
  return list
}

function handleFacultyOverride(method, body, authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const meta = state.facultyMeta[auth.user.id]

  if (method === 'DELETE') {
    meta.status_source = 'AUTO_TIMETABLE'
    meta.live_status = 'FREE'
    meta.override_expires_at = null
    meta.override_reason = null
    meta.status_subtitle = 'Office Hours active'
    meta.next_free_estimate = 'Available Now'
    auth.user.queue_mode = 'OPEN'
    return okResponse(200, { professor: serializeFacultyCard(auth.user, auth.user) })
  }
  const nextStatus = body?.status
  const expiryRule = body?.expiry_rule
  if (!VALID_OVERRIDE_STATUSES.has(nextStatus)) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Choose a valid override status.')
  }
  if (!VALID_EXPIRY_RULES.has(expiryRule)) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Select an auto-reset expiry rule.')
  }
  const expiresAt = computeOverrideExpiry(expiryRule, body?.custom_expires_at, auth.user, meta)
  if (!expiresAt) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Custom expiry must be a valid future time.')
  }
  meta.live_status = nextStatus === 'AWAY' ? 'BUSY' : nextStatus
  meta.status_source = 'MANUAL_OVERRIDE'
  meta.override_expires_at = expiresAt
  const defaultReason = nextStatus === 'AWAY' ? 'Temporarily away from cabin' : `Manual ${nextStatus.replace('_', ' ')} override`
  meta.override_reason = body?.reason?.trim() || defaultReason
  meta.status_subtitle = meta.override_reason
  const cancelledCallCount = ['BUSY', 'AWAY', 'ON_LEAVE'].includes(nextStatus)
    ? cancelActiveCallsForProfessor(auth.user.id, meta.override_reason)
    : 0
  return okResponse(200, {
    professor: serializeFacultyCard(auth.user, auth.user),
    cancelled_call_count: cancelledCallCount,
  })
}

function handlePresenceCheckIn(body, authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const meta = state.facultyMeta[auth.user.id]
  const resolvedFlags = meta.unresolved_empty_flags
  meta.unresolved_empty_flags = 0
  if (body?.action === 'SET_AWAY') {
    // Why: Mark status_source as MANUAL_OVERRIDE and mirror status_subtitle so P1 renders the countdown and Clear button.
    meta.live_status = 'BUSY'
    meta.status_source = 'MANUAL_OVERRIDE'
    meta.override_expires_at = addMinutesIso(30)
    meta.override_reason = 'Temporarily away from cabin'
    meta.status_subtitle = meta.override_reason
  }
  return okResponse(200, {
    professor: serializeFacultyCard(auth.user, auth.user),
    resolved_flags: resolvedFlags,
  })
}

function handleAddTimetable(body, authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const block = {
    id: takeNextId(),
    prof_id: auth.user.id,
    day_of_week: body?.day_of_week ?? getMondayDayOfWeek(),
    start_time: body?.start_time || '15:00:00',
    end_time: body?.end_time || '16:00:00',
    block_type: body?.block_type || 'OFFICE_HOURS',
    title: body?.title || 'Office Hours',
    room: body?.room || auth.user.cabin_number,
    is_cancelled: false,
    cancel_reason: null,
    live_state: 'UPCOMING',
    booked_slots_count: 0,
  }
  state.timetables.push(block)
  return okResponse(201, { block, slots_created: body?.generate_weekly_slots ? 2 : 0 })
}

function handleCancelTimetable(blockId, body, authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const block = state.timetables.find((row) => row.id === Number(blockId))
  if (!block) return errorResponse(404, 'NOT_FOUND', 'Timetable block not found.')
  block.is_cancelled = true
  block.cancel_reason = body?.cancel_reason || 'Cancelled by faculty'
  return okResponse(200, { block, notified_students: block.booked_slots_count })
}

function handleFlagCabinEmpty(profId, authToken) {
  const auth = requireActiveStudent(authToken)
  if (auth.error) return auth.error
  const prof = findProfessorById(profId)
  if (!prof) return errorResponse(404, 'NOT_FOUND', 'Professor not found.')
  state.facultyMeta[prof.id].unresolved_empty_flags += 1
  return okResponse(201, {
    flagged: true,
    unresolved_empty_flags: state.facultyMeta[prof.id].unresolved_empty_flags,
  })
}

function handleGetSchedule(profId, authToken) {
  const auth = requireAuth(authToken)
  if (auth.error) return auth.error
  const numericId = Number(profId)
  if (!findProfessorById(numericId)) return errorResponse(404, 'NOT_FOUND', 'Professor not found.')
  return okResponse(200, {
    prof_id: numericId,
    today_day_of_week: getMondayDayOfWeek(),
    blocks: state.timetables.filter((row) => row.prof_id === numericId),
  })
}

function handleFacultyRoute(method, path, query, body, authToken) {
  if (method === 'GET' && path === '/api/faculty') {
    const auth = requireAuth(authToken)
    return auth.error ? auth.error : okResponse(200, { faculty: filterFacultyList(query, auth.user) })
  }
  if (method === 'POST' && path === '/api/faculty/me/override') return handleFacultyOverride('POST', body, authToken)
  if (method === 'DELETE' && path === '/api/faculty/me/override') return handleFacultyOverride('DELETE', body, authToken)
  if (method === 'PATCH' && path === '/api/faculty/me/queue-mode') {
    const auth = requireApprovedProfessor(authToken)
    if (auth.error) return auth.error
    auth.user.queue_mode = body?.queue_mode || 'OPEN'
    return okResponse(200, { professor: serializeFacultyCard(auth.user, auth.user) })
  }
  if (method === 'POST' && path === '/api/faculty/me/presence-checkin') return handlePresenceCheckIn(body, authToken)
  if (method === 'POST' && path === '/api/faculty/me/timetable') return handleAddTimetable(body, authToken)

  const cancelMatch = path.match(/^\/api\/faculty\/me\/timetable\/(\d+)\/cancel$/)
  if (method === 'PATCH' && cancelMatch) return handleCancelTimetable(cancelMatch[1], body, authToken)
  const flagMatch = path.match(/^\/api\/faculty\/(\d+)\/flag-empty$/)
  if (method === 'POST' && flagMatch) return handleFlagCabinEmpty(flagMatch[1], authToken)
  const scheduleMatch = path.match(/^\/api\/faculty\/(\d+)\/schedule$/)
  if (method === 'GET' && scheduleMatch) return handleGetSchedule(scheduleMatch[1], authToken)
  const detailMatch = path.match(/^\/api\/faculty\/(\d+)$/)
  if (method === 'GET' && detailMatch) {
    const auth = requireAuth(authToken)
    if (auth.error) return auth.error
    const prof = findProfessorById(detailMatch[1])
    return prof ? okResponse(200, { professor: serializeFacultyCard(prof, auth.user) }) : errorResponse(404, 'NOT_FOUND', 'Professor not found.')
  }
  return null
}

function validateQueueJoin(student, prof) {
  // Why: Enforce missed-turn cooldown timer before permitting another queue entry.
  if (student.cooldown_until && Date.parse(student.cooldown_until) > Date.now()) {
    return errorResponse(429, 'COOLDOWN_ACTIVE', 'Missed-turn cooldown is active. Wait before rejoining.', {
      cooldown_until: student.cooldown_until,
    })
  }
  // Why: Block repeated join/cancel spam against the same professor within 5 minutes.
  if (isRateLimited(student.id, prof.id)) {
    return errorResponse(429, 'RATE_LIMITED', 'Too many join/cancel actions for this professor. Try shortly.')
  }
  // Why: Check faculty availability before queue_mode so BUSY/IN_CLASS/ON_LEAVE report FACULTY_UNAVAILABLE.
  if (UNAVAILABLE_STATUSES.has(state.facultyMeta[prof.id].live_status)) {
    return errorResponse(409, 'FACULTY_UNAVAILABLE', 'Faculty is currently unavailable. Book a weekly slot instead.')
  }
  if (prof.queue_mode === 'CLOSING_SOON' || prof.queue_mode === 'CLOSED') {
    return errorResponse(409, 'QUEUE_CLOSED', 'Queue is closing or closed. Book a weekly slot instead.')
  }
  // Why: Cap simultaneous active queues at 2 per student to prevent queue squatting across cabins.
  if (countActiveQueuesForStudent(student.id) >= state.settings.max_active_queues_per_student) {
    return errorResponse(409, 'QUEUE_CAP_EXCEEDED', 'You can hold at most 2 active queues at the same time.')
  }
  return null
}

function buildNewQueueEntry(profId, studentId, body, position) {
  return {
    id: takeNextId(),
    prof_id: profId,
    student_id: studentId,
    walkin_name: null,
    walkin_roll: null,
    is_walkin: false,
    purpose: body?.purpose || 'DOUBT',
    purpose_note: body?.purpose_note || '',
    group_size: Number(body?.group_size || 1),
    teammates: Array.isArray(body?.teammates) ? body.teammates : [],
    status: 'WAITING',
    position,
    priority_note: null,
    is_student_reachable: true,
    created_at: toUtcIso(),
    called_at: null,
    accept_expires_at: null,
    accepted_at: null,
    arrival_expires_at: null,
    meeting_started_at: null,
    completed_at: null,
  }
}

function handleQueueJoin(body, authToken) {
  const auth = requireActiveStudent(authToken, true)
  if (auth.error) return auth.error
  if (!body?.purpose || !VALID_PURPOSES.has(body.purpose)) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Select a valid visit purpose before joining.')
  }
  const groupSize = Number(body?.group_size ?? 1)
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 8) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Group size must be between 1 and 8.')
  }
  const prof = findProfessorById(body?.prof_id)
  if (!prof) return errorResponse(404, 'NOT_FOUND', 'Professor not found.')

  // Why: Return existing non-terminal ticket (including PAUSED per uq_active_student_prof_queue) idempotently on double-tap.
  const existing = state.queueEntries.find(
    (entry) =>
      entry.prof_id === prof.id &&
      entry.student_id === auth.user.id &&
      NON_TERMINAL_QUEUE_STATUSES.has(entry.status),
  )
  if (existing) {
    return okResponse(200, { entry: serializeQueueEntry(existing), was_duplicate_ignored: true })
  }
  const guardError = validateQueueJoin(auth.user, prof)
  if (guardError) return guardError

  const waitingCount = state.queueEntries.filter((e) => e.prof_id === prof.id && e.status === 'WAITING').length
  const newEntry = buildNewQueueEntry(prof.id, auth.user.id, body, waitingCount + 1)
  state.queueEntries.push(newEntry)
  state.actionLogs.push({ student_id: auth.user.id, prof_id: prof.id, action: 'JOIN', timestamp_ms: Date.now() })
  return okResponse(201, { entry: serializeQueueEntry(newEntry), was_duplicate_ignored: false })
}

function acceptStudentCall(entry, student) {
  // Why: Accept validates server UTC deadline and faculty status so late taps return 410.
  if (entry.status !== 'CALLED') {
    return errorResponse(410, 'TURN_EXPIRED', 'This call-in turn is no longer active.')
  }
  if (entry.accept_expires_at && Date.parse(entry.accept_expires_at) < Date.now()) {
    entry.status = 'NO_SHOW'
    return errorResponse(410, 'TURN_EXPIRED', 'Turn expired before acceptance.')
  }
  const profMeta = state.facultyMeta[entry.prof_id]
  if (['BUSY', 'ON_LEAVE', 'OFFLINE'].includes(profMeta.live_status)) {
    entry.status = 'CANCELLED'
    return errorResponse(410, 'PROFESSOR_WENT_BUSY', profMeta.override_reason || 'Professor went busy.')
  }
  entry.status = 'ON_THE_WAY'
  entry.accepted_at = toUtcIso()
  entry.arrival_expires_at = toUtcIso(Date.now() + ARRIVAL_WINDOW_SEC * 1000)
  student.consecutive_misses = 0
  // Why: Auto-pause other WAITING queues when a student accepts one professor to avoid double call-ins.
  let autoPausedCount = 0
  state.queueEntries.forEach((other) => {
    if (other.id !== entry.id && other.student_id === student.id && other.status === 'WAITING') {
      other.status = 'PAUSED'
      autoPausedCount += 1
      repackProfessorQueue(other.prof_id)
    }
  })
  return okResponse(200, { entry: serializeQueueEntry(entry), auto_paused_count: autoPausedCount })
}

function handleStudentQueueAction(entry, action, authToken) {
  const auth = requireActiveStudent(authToken)
  if (auth.error) return auth.error

  if (action === 'leave') {
    entry.status = 'CANCELLED'
    state.actionLogs.push({ student_id: auth.user.id, prof_id: entry.prof_id, action: 'LEAVE', timestamp_ms: Date.now() })
    repackProfessorQueue(entry.prof_id)
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  if (action === 'pause') {
    entry.status = 'PAUSED'
    repackProfessorQueue(entry.prof_id)
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  if (action === 'resume') {
    // Why: Enforce 2-queue active cap before moving a PAUSED ticket back into WAITING.
    if (countActiveQueuesForStudent(auth.user.id) >= state.settings.max_active_queues_per_student) {
      return errorResponse(409, 'QUEUE_CAP_EXCEEDED', 'Leave another queue before resuming this one.')
    }
    entry.status = 'WAITING'
    entry.position = 999
    repackProfessorQueue(entry.prof_id)
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  if (action === 'decline') {
    entry.status = 'CANCELLED'
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  return acceptStudentCall(entry, auth.user)
}

function callNextWaitingStudent(profId) {
  const next = state.queueEntries
    .filter((row) => row.prof_id === profId && row.status === 'WAITING')
    .sort((a, b) => a.position - b.position)[0]
  if (!next) return null
  next.status = 'CALLED'
  next.called_at = toUtcIso()
  next.accept_expires_at = toUtcIso(Date.now() + ACCEPT_WINDOW_SEC * 1000)
  repackProfessorQueue(profId)
  return serializeQueueEntry(next)
}

function handleNoShowAction(entry) {
  entry.status = 'NO_SHOW'
  const student = entry.student_id ? findUserById(entry.student_id) : null
  // Why: Trigger a 15-minute cooldown after 2 consecutive missed turns to deter queue squatting.
  if (student) {
    student.consecutive_misses += 1
    if (student.consecutive_misses >= 2) {
      student.cooldown_until = addMinutesIso(COOLDOWN_MINUTES)
    }
  }
  return okResponse(200, { entry: serializeQueueEntry(entry) })
}

function handleProfessorQueueAction(entry, action, body, authToken) {
  const profAuth = requireApprovedProfessor(authToken)
  if (profAuth.error) return profAuth.error

  if (action === 'call') {
    entry.status = 'CALLED'
    entry.called_at = toUtcIso()
    entry.accept_expires_at = toUtcIso(Date.now() + ACCEPT_WINDOW_SEC * 1000)
    repackProfessorQueue(entry.prof_id)
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  if (action === 'start-meeting') {
    entry.status = 'IN_MEETING'
    entry.meeting_started_at = toUtcIso()
    state.facultyMeta[entry.prof_id].live_status = 'IN_MEETING'
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  if (action === 'end-meeting') {
    entry.status = 'COMPLETED'
    entry.completed_at = toUtcIso()
    state.facultyMeta[entry.prof_id].live_status = 'FREE'
    const nextCalled = body?.call_next ? callNextWaitingStudent(entry.prof_id) : null
    return okResponse(200, { completed_entry: serializeQueueEntry(entry), next_called_entry: nextCalled })
  }
  if (action === 'no-show') return handleNoShowAction(entry)
  if (action === 'mark-unreachable') {
    entry.status = 'UNREACHABLE'
    return okResponse(200, { entry: serializeQueueEntry(entry) })
  }
  return null
}

function handleMyQueues(authToken) {
  const auth = requireActiveStudent(authToken)
  if (auth.error) return auth.error
  const mine = state.queueEntries.filter((entry) => entry.student_id === auth.user.id)
  const active = mine.filter((entry) => ACTIVE_STATUSES.has(entry.status)).map(serializeQueueEntry)
  return okResponse(200, {
    active_entries: active,
    paused_entries: mine.filter((entry) => entry.status === 'PAUSED').map(serializeQueueEntry),
    active_count: active.length,
    max_active_queues: state.settings.max_active_queues_per_student,
    urgent_call: active.find((entry) => entry.status === 'CALLED') || null,
    active_session: active.find((entry) => ['ON_THE_WAY', 'IN_MEETING'].includes(entry.status)) || null,
    cooldown_until: auth.user.cooldown_until,
  })
}

function handleProfessorQueueGet(authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const meta = state.facultyMeta[auth.user.id]
  const rows = state.queueEntries.filter((entry) => entry.prof_id === auth.user.id)
  const meetingRow = rows.find((row) => row.status === 'IN_MEETING')
  const callRow = rows.find((row) => ['CALLED', 'ON_THE_WAY'].includes(row.status))
  const nudgeThresholdMs = (auth.user.zombie_nudge_mins || 25) * 60 * 1000
  const zombieActive = Boolean(
    meetingRow?.meeting_started_at &&
      Date.now() - Date.parse(meetingRow.meeting_started_at) >= nudgeThresholdMs,
  )
  return okResponse(200, {
    professor: serializeFacultyCard(auth.user, auth.user),
    active_meeting: meetingRow ? serializeQueueEntry(meetingRow) : null,
    called_or_on_the_way: callRow ? serializeQueueEntry(callRow) : null,
    waiting_entries: rows
      .filter((row) => row.status === 'WAITING')
      .sort((a, b) => a.position - b.position)
      .map(serializeQueueEntry),
    paused_entries: rows.filter((row) => row.status === 'PAUSED').map(serializeQueueEntry),
    zombie_nudge_active: zombieActive,
    class_collision_warning: meta.mock_class_collision || null,
  })
}

function handleQueueReorder(body, authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const orderedIds = Array.isArray(body?.ordered_entry_ids) ? body.ordered_entry_ids : []
  orderedIds.forEach((id, index) => {
    const entry = state.queueEntries.find(
      (row) => row.id === Number(id) && row.prof_id === auth.user.id && row.status === 'WAITING',
    )
    // Why: Skip cancelled IDs cleanly and only tag entries whose queue position actually changed.
    if (entry) {
      const nextPos = index + 1
      if (entry.position !== nextPos) {
        entry.priority_note = body?.priority_note || 'Order updated by faculty'
      }
      entry.position = nextPos
    }
  })
  repackProfessorQueue(auth.user.id)
  const waiting = state.queueEntries
    .filter((row) => row.prof_id === auth.user.id && row.status === 'WAITING')
    .sort((a, b) => a.position - b.position)
    .map(serializeQueueEntry)
  return okResponse(200, { waiting_entries: waiting })
}

function handleWalkInCreate(body, authToken) {
  const auth = requireApprovedProfessor(authToken)
  if (auth.error) return auth.error
  const placement = body?.placement || 'END'
  const isStartNow = placement === 'START_NOW'
  const entry = {
    id: takeNextId(),
    prof_id: auth.user.id,
    student_id: null,
    walkin_name: body?.walkin_name || 'Walk-in Guest',
    walkin_roll: body?.walkin_roll || null,
    is_walkin: true,
    purpose: body?.purpose || 'SIGNATURE',
    purpose_note: 'Logged as cabin walk-in',
    group_size: Number(body?.group_size || 1),
    teammates: [],
    status: isStartNow ? 'IN_MEETING' : 'WAITING',
    position: placement === 'NEXT' ? 0 : 999,
    priority_note: placement === 'NEXT' ? 'Walk-in added next' : null,
    is_student_reachable: true,
    created_at: toUtcIso(),
    called_at: null,
    accept_expires_at: null,
    accepted_at: null,
    arrival_expires_at: null,
    meeting_started_at: isStartNow ? toUtcIso() : null,
    completed_at: null,
  }
  state.queueEntries.push(entry)
  if (isStartNow) {
    state.facultyMeta[auth.user.id].live_status = 'IN_MEETING'
    state.facultyMeta[auth.user.id].status_subtitle = 'In Meeting with walk-in guest'
  }
  repackProfessorQueue(auth.user.id)
  return okResponse(201, { entry: serializeQueueEntry(entry) })
}

function handleQueueRoute(method, path, body, authToken) {
  if (method === 'POST' && path === '/api/queues/join') return handleQueueJoin(body, authToken)
  if (method === 'GET' && path === '/api/queues/mine') return handleMyQueues(authToken)
  if (method === 'GET' && path === '/api/queues/professor/me') return handleProfessorQueueGet(authToken)
  if (method === 'PATCH' && path === '/api/queues/professor/me/reorder') return handleQueueReorder(body, authToken)
  if (method === 'POST' && path === '/api/queues/professor/me/walk-in') return handleWalkInCreate(body, authToken)

  const actionMatch = path.match(
    /^\/api\/queues\/(\d+)\/(leave|pause|resume|call|accept|decline|start-meeting|end-meeting|no-show|mark-unreachable)$/,
  )
  if (method === 'POST' && actionMatch) {
    const entry = state.queueEntries.find((row) => row.id === Number(actionMatch[1]))
    if (!entry) return errorResponse(404, 'NOT_FOUND', 'Queue entry not found.')
    const action = actionMatch[2]
    return ['leave', 'pause', 'resume', 'accept', 'decline'].includes(action)
      ? handleStudentQueueAction(entry, action, authToken)
      : handleProfessorQueueAction(entry, action, body, authToken)
  }
  return null
}

function handleBookSlot(slotId, body, authToken) {
  const auth = requireActiveStudent(authToken, true)
  if (auth.error) return auth.error
  const slot = state.slots.find((row) => row.id === Number(slotId))
  if (!slot) return errorResponse(404, 'NOT_FOUND', 'Slot not found.')
  // Why: Reject concurrent booking attempts cleanly when another student already claimed this slot.
  if (slot.status !== 'OPEN') {
    return errorResponse(409, 'SLOT_TAKEN', 'This slot was just booked by another student.')
  }
  // Why: Prevent a student from double-booking overlapping time slots across faculty cabins.
  const conflict = findOverlappingSlot(auth.user.id, slot)
  if (conflict) {
    return errorResponse(409, 'SLOT_OVERLAP', 'You already have a conflicting slot at this time.', {
      conflicting_slot_id: conflict.id,
      slot_date: conflict.slot_date,
      start_time: conflict.start_time,
    })
  }
  slot.status = 'BOOKED'
  slot.booked_by_student_id = auth.user.id
  slot.purpose = body?.purpose || 'DOUBT'
  slot.purpose_note = body?.purpose_note || ''
  slot.group_size = Number(body?.group_size || 1)
  slot.teammates = Array.isArray(body?.teammates) ? body.teammates : []
  return okResponse(200, { slot: serializeSlot(slot, auth.user) })
}

function handleCancelSlot(slotId, body, authToken) {
  const auth = requireAuth(authToken)
  if (auth.error) return auth.error
  const slot = state.slots.find((row) => row.id === Number(slotId))
  if (!slot) return errorResponse(404, 'NOT_FOUND', 'Slot not found.')
  if (auth.user.role === 'STUDENT' && slot.booked_by_student_id !== auth.user.id) {
    return errorResponse(403, 'ROLE_FORBIDDEN', 'You can only cancel your own booked slot.')
  }
  if (slot.status !== 'BOOKED') {
    return errorResponse(409, 'SLOT_NOT_BOOKED', 'This slot is no longer active.')
  }
  slot.status =
    auth.user.role === 'PROFESSOR' || auth.user.role === 'ADMIN'
      ? 'CANCELLED_BY_FACULTY'
      : 'CANCELLED_BY_STUDENT'
  slot.cancel_reason = body?.reason || 'Cancelled'
  return okResponse(200, { slot: serializeSlot(slot, auth.user) })
}

function handleSlotRoute(method, path, query, body, authToken) {
  const facultySlotsMatch = path.match(/^\/api\/slots\/faculty\/(\d+)$/)
  if (method === 'GET' && facultySlotsMatch) {
    const auth = requireAuth(authToken)
    if (auth.error) return auth.error
    const profId = Number(facultySlotsMatch[1])
    if (!findProfessorById(profId)) return errorResponse(404, 'NOT_FOUND', 'Professor not found.')
    let slots = state.slots.filter((slot) => slot.prof_id === profId)
    if (query?.from_date) slots = slots.filter((slot) => slot.slot_date >= String(query.from_date))
    return okResponse(200, { prof_id: profId, slots: slots.map((slot) => serializeSlot(slot, auth.user)) })
  }
  if (method === 'GET' && path === '/api/slots/mine') {
    const auth = requireActiveStudent(authToken)
    if (auth.error) return auth.error
    const bookings = state.slots.filter((s) => s.booked_by_student_id === auth.user.id).map((s) => serializeSlot(s, auth.user))
    return okResponse(200, { bookings })
  }
  const bookMatch = path.match(/^\/api\/slots\/(\d+)\/book$/)
  if (method === 'POST' && bookMatch) return handleBookSlot(bookMatch[1], body, authToken)
  const cancelMatch = path.match(/^\/api\/slots\/(\d+)\/cancel$/)
  if (method === 'POST' && cancelMatch) return handleCancelSlot(cancelMatch[1], body, authToken)
  return null
}

function handlePublicCabinRoute(method, path) {
  const cabinMatch = path.match(/^\/api\/public\/cabin\/(\d+)$/)
  if (method !== 'GET' || !cabinMatch) return null
  const prof = findProfessorById(cabinMatch[1])
  if (!prof || prof.approval_status !== 'APPROVED') return errorResponse(404, 'NOT_FOUND', 'Cabin page not found.')

  const meta = state.facultyMeta[prof.id]
  const waitingCount = meta.is_after_hours
    ? 0
    : state.queueEntries.filter((row) => row.prof_id === prof.id && row.status === 'WAITING').length
  // Why: Public QR endpoint strictly strips student names, roll numbers, emails, and off-hours presence.
  return okResponse(200, {
    prof_id: prof.id,
    full_name: prof.full_name,
    designation: prof.designation,
    department: prof.department,
    cabin_number: prof.cabin_number,
    live_status: meta.is_after_hours ? 'OFFLINE' : meta.live_status,
    status_subtitle: meta.is_after_hours ? 'Outside campus hours' : meta.status_subtitle,
    waiting_count: waitingCount,
    estimated_wait_mins: waitingCount * 6,
    next_free_estimate: meta.is_after_hours ? 'Next Working Day' : meta.next_free_estimate,
    campus_hours_label: '08:30 AM – 06:00 PM',
    is_after_hours: meta.is_after_hours,
    privacy_note: 'Live cabin status automatically hides outside campus hours.',
  })
}

function handleNotificationRoute(method, path, authToken) {
  if (!path.startsWith('/api/notifications')) return null
  const auth = requireAuth(authToken)
  if (auth.error) return auth.error

  if (method === 'GET' && path === '/api/notifications') {
    const notifications = state.notifications.filter((item) => item.user_id === auth.user.id)
    return okResponse(200, { notifications, unread_count: notifications.filter((i) => !i.is_read).length })
  }
  if (method === 'POST' && path === '/api/notifications/read-all') {
    state.notifications.filter((i) => i.user_id === auth.user.id).forEach((i) => { i.is_read = true })
    return okResponse(200, { unread_count: 0 })
  }
  if (method === 'POST' && path === '/api/notifications/heartbeat') return okResponse(200, { ok: true })
  const readMatch = path.match(/^\/api\/notifications\/(\d+)\/read$/)
  if (method === 'POST' && readMatch) {
    const notif = state.notifications.find((item) => item.id === Number(readMatch[1]))
    if (!notif) return errorResponse(404, 'NOT_FOUND', 'Notification not found.')
    notif.is_read = true
    return okResponse(200, { notification: notif })
  }
  return null
}

function drainProfessorOnLeave(prof, reason) {
  const meta = state.facultyMeta[prof.id]
  meta.live_status = 'ON_LEAVE'
  meta.status_source = 'MANUAL_OVERRIDE'
  meta.override_reason = reason
  meta.status_subtitle = reason
  meta.override_expires_at = addMinutesIso(480)
  prof.queue_mode = 'CLOSED'
  // Why: Emergency admin leave must drain active/paused queues and cancel today's booked slots with alerts.
  state.queueEntries.forEach((row) => {
    if (row.prof_id === prof.id && NON_TERMINAL_QUEUE_STATUSES.has(row.status)) {
      row.status = 'CANCELLED'
      row.priority_note = reason
      pushNotification(row.student_id, 'LEAVE_ALERT', `${prof.full_name} on leave`, reason)
    }
  })
  const todayStr = formatUtcDate(0)
  state.slots.forEach((slot) => {
    if (slot.prof_id === prof.id && slot.slot_date === todayStr && slot.status === 'BOOKED') {
      slot.status = 'CANCELLED_BY_FACULTY'
      slot.cancel_reason = reason
      pushNotification(slot.booked_by_student_id, 'SLOT_CANCELLED', 'Booked slot cancelled', reason)
    }
  })
}

function drainBannedStudentQueues(student, reason) {
  // Why: Banning a student immediately frees their active queue spots and re-packs affected lines.
  const affectedProfIds = new Set()
  state.queueEntries.forEach((row) => {
    if (row.student_id === student.id && NON_TERMINAL_QUEUE_STATUSES.has(row.status)) {
      row.status = 'CANCELLED'
      row.priority_note = reason
      affectedProfIds.add(row.prof_id)
    }
  })
  affectedProfIds.forEach((profId) => repackProfessorQueue(profId))
  pushNotification(student.id, 'ACCOUNT_RESTRICTION', 'Account restricted', reason)
}

function forceClearProfessorQueue(prof, reason) {
  const meta = state.facultyMeta[prof.id]
  // Why: Emergency queue reset clears zombie IN_MEETING/CALLED/ON_THE_WAY rows and notifies affected students.
  state.queueEntries.forEach((row) => {
    if (row.prof_id === prof.id && NON_TERMINAL_QUEUE_STATUSES.has(row.status)) {
      row.status = 'CANCELLED'
      row.priority_note = reason
      pushNotification(row.student_id, 'QUEUE_RESET', `${prof.full_name} queue reset`, reason)
    }
  })
  meta.live_status = 'FREE'
  meta.status_source = 'AUTO_TIMETABLE'
  meta.override_expires_at = null
  meta.override_reason = null
  meta.status_subtitle = 'Queue reset by Dept. Admin'
  meta.mock_class_collision = null
}

// Why: Match backend AdminFacultyItem verbatim including zombie warning metadata.
function serializeAdminProfessor(prof, adminUser) {
  const card = serializeFacultyCard(prof, adminUser)
  const activeMeeting = state.queueEntries.find(
    (row) => row.prof_id === prof.id && row.status === 'IN_MEETING',
  )
  let activeMeetingEntryId = null
  let activeMeetingDurationMins = null
  let isZombieWarning = false
  if (activeMeeting && activeMeeting.meeting_started_at) {
    activeMeetingEntryId = activeMeeting.id
    const elapsedMs = Date.now() - Date.parse(activeMeeting.meeting_started_at)
    activeMeetingDurationMins = Math.max(0, Math.floor(elapsedMs / 60000))
    isZombieWarning = activeMeetingDurationMins >= 25
  }
  return {
    ...card,
    email: prof.email,
    approval_status: prof.approval_status,
    active_meeting_entry_id: activeMeetingEntryId,
    active_meeting_duration_mins: activeMeetingDurationMins,
    is_zombie_warning: isZombieWarning,
  }
}

const VALID_BLOCK_TYPES = new Set(['LECTURE', 'LAB', 'OFFICE_HOURS'])

const ADMIN_FACULTY_ACTION_TYPES = {
  approve: 'FACULTY_APPROVED',
  reject: 'FACULTY_REJECTED',
  leave: 'EMERGENCY_LEAVE',
  'reset-queue': 'RESET_QUEUE',
}

function pushAdminLog(adminUser, actionType, targetUserId, targetUserName, details) {
  // Why: Mirror backend AdminLogItem fields verbatim across all 8 action_type enum values.
  state.adminLogs.unshift({
    id: takeNextId(),
    admin_id: adminUser.id,
    admin_name: adminUser.full_name,
    action_type: actionType,
    target_user_id: targetUserId,
    target_user_name: targetUserName,
    details,
    created_at: toUtcIso(),
  })
}

function normalizeTimeValue(raw) {
  const trimmed = String(raw || '').trim()
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed
  return ''
}

// Why: Match backend TimetableConflictItem object shape for POST /api/admin/timetables/bulk.
function buildConflictItem(block, index, reason, message) {
  const rawDow = block?.day_of_week
  let dayOfWeek = 0
  if (rawDow !== null && rawDow !== undefined && String(rawDow).trim() !== '' && Number.isInteger(Number(rawDow))) {
    dayOfWeek = Number(rawDow)
  }
  return {
    index,
    prof_email: String(block?.prof_email || '').trim(),
    day_of_week: dayOfWeek,
    start_time: normalizeTimeValue(block?.start_time) || String(block?.start_time || ''),
    end_time: normalizeTimeValue(block?.end_time) || String(block?.end_time || ''),
    room: String(block?.room || '').trim(),
    reason,
    message,
  }
}

function parseDayOfWeek(rawDow) {
  // Why: Reject null or blank day_of_week explicitly because Number(null) and Number('') coerce to 0 (Monday).
  if (rawDow === null || rawDow === undefined || String(rawDow).trim() === '') {
    return NaN
  }
  return Number(rawDow)
}

function validateBlockFields(block, index) {
  const issues = []
  const label = `Row ${index + 1}`
  const addIssue = (reason, msg) => issues.push(buildConflictItem(block, index, reason, `${label}: ${msg}`))
  const email = String(block?.prof_email || '').trim().toLowerCase()
  const prof = state.users.find((u) => u.role === 'PROFESSOR' && u.email.toLowerCase() === email)
  if (!prof) addIssue('UNKNOWN_FACULTY', `unknown faculty email "${block?.prof_email || ''}"`)
  const dow = parseDayOfWeek(block?.day_of_week)
  if (!Number.isInteger(dow) || dow < 0 || dow > 6) addIssue('INVALID_DAY', 'day_of_week must be 0–6')
  const start = normalizeTimeValue(block?.start_time)
  const end = normalizeTimeValue(block?.end_time)
  if (!start || !end || start >= end) addIssue('INVALID_TIME_RANGE', 'start_time must be before end_time')
  const blockType = String(block?.block_type || '').toUpperCase()
  if (!VALID_BLOCK_TYPES.has(blockType)) addIssue('INVALID_BLOCK_TYPE', `invalid block_type "${block?.block_type || ''}"`)
  const title = String(block?.title || '').trim()
  const room = String(block?.room || '').trim()
  if (!title) addIssue('MISSING_TITLE', 'title is required')
  if (!room) addIssue('MISSING_ROOM', 'room is required')
  return { issues, normalized: { prof, dow, start, end, blockType, title, room, rawBlock: block } }
}

function findTimetableOverlaps(entry, index, existingRows, batchRows) {
  const conflicts = []
  const label = `Row ${index + 1}`
  const roomKey = entry.room.toLowerCase()
  const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && aEnd > bStart

  // Why: Reject room or faculty double-booking against both saved schedules and earlier rows in the same batch.
  existingRows.forEach((row) => {
    if (row.is_cancelled || row.day_of_week !== entry.dow) return
    if (!overlaps(entry.start, entry.end, row.start_time, row.end_time)) return
    if (row.prof_id === entry.prof.id) {
      const msg = `${label}: ${entry.prof.full_name} already has "${row.title}" (${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)})`
      conflicts.push(buildConflictItem(entry.rawBlock, index, 'FACULTY_OVERLAP', msg))
    } else if (String(row.room || '').toLowerCase() === roomKey) {
      const msg = `${label}: room ${entry.room} is booked by "${row.title}" (${row.start_time.slice(0, 5)}–${row.end_time.slice(0, 5)})`
      conflicts.push(buildConflictItem(entry.rawBlock, index, 'ROOM_OVERLAP', msg))
    }
  })
  batchRows.forEach((prev, prevIdx) => {
    if (prev.dow !== entry.dow || !overlaps(entry.start, entry.end, prev.start, prev.end)) return
    if (prev.prof.id === entry.prof.id) {
      conflicts.push(buildConflictItem(entry.rawBlock, index, 'FACULTY_OVERLAP', `${label}: overlaps Row ${prevIdx + 1} for ${entry.prof.full_name}`))
    } else if (prev.room.toLowerCase() === roomKey) {
      conflicts.push(buildConflictItem(entry.rawBlock, index, 'ROOM_OVERLAP', `${label}: room ${entry.room} overlaps Row ${prevIdx + 1}`))
    }
  })
  return conflicts
}

function handleBulkTimetables(body, adminUser) {
  const rawBlocks = Array.isArray(body?.blocks) ? body.blocks : []
  if (rawBlocks.length === 0) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Add at least one timetable block to validate.')
  }
  const conflicts = []
  const validated = []
  rawBlocks.forEach((block, index) => {
    const { issues, normalized } = validateBlockFields(block, index)
    if (issues.length > 0) {
      conflicts.push(...issues)
      return
    }
    const rowConflicts = findTimetableOverlaps(normalized, index, state.timetables, validated)
    conflicts.push(...rowConflicts)
    validated.push(normalized)
  })
  if (conflicts.length > 0 || body?.validate_only) {
    return okResponse(200, { valid: conflicts.length === 0, conflicts, inserted_count: 0 })
  }
  validated.forEach((item) => {
    state.timetables.push({
      id: takeNextId(),
      prof_id: item.prof.id,
      day_of_week: item.dow,
      start_time: item.start,
      end_time: item.end,
      block_type: item.blockType,
      title: item.title,
      room: item.room,
      is_cancelled: false,
      cancel_reason: null,
      live_state: 'UPCOMING',
      booked_slots_count: 0,
    })
  })
  pushAdminLog(
    adminUser,
    'BULK_TIMETABLE_UPLOAD',
    null,
    `${validated.length} timetable block(s)`,
    'Published validated semester timetable batch',
  )
  return okResponse(200, { valid: true, conflicts: [], inserted_count: validated.length })
}

function handleAdminFacultyAction(profId, action, body, adminUser) {
  const prof = findProfessorById(profId)
  if (!prof) return errorResponse(404, 'NOT_FOUND', 'Faculty account not found.')
  const reason = body?.reason?.trim() || 'Department admin action'
  if (action === 'approve') {
    prof.approval_status = 'APPROVED'
    state.facultyMeta[prof.id].status_subtitle = 'Verified — ready for office hours'
    state.facultyMeta[prof.id].next_free_estimate = 'Not scheduled'
  } else if (action === 'reject') {
    prof.approval_status = 'REJECTED'
  } else if (action === 'leave') {
    drainProfessorOnLeave(prof, body?.reason?.trim() || 'Marked on leave by admin')
  } else if (action === 'reset-queue') {
    forceClearProfessorQueue(prof, body?.reason?.trim() || 'Force-cleared stuck queue by admin')
  }
  pushAdminLog(adminUser, ADMIN_FACULTY_ACTION_TYPES[action] || action, prof.id, prof.full_name, reason)
  return okResponse(200, { professor: serializeAdminProfessor(prof, adminUser) })
}

function handleAdminStudentAction(studentId, action, body, adminUser) {
  const student = findUserById(studentId)
  if (!student || student.role !== 'STUDENT') return errorResponse(404, 'NOT_FOUND', 'Student not found.')
  const reason = body?.reason?.trim() || 'Repeated queue misuse'
  let actionType = 'STUDENT_UNBANNED'
  let logDetails = body?.reason?.trim() || 'Restriction/cooldown lifted by admin'
  if (action === 'ban') {
    student.banned_until = addMinutesIso(Number(body?.duration_hours || 24) * 60)
    student.ban_reason = reason
    drainBannedStudentQueues(student, reason)
    actionType = 'STUDENT_BANNED'
    logDetails = reason
  } else {
    student.banned_until = null
    student.ban_reason = null
    student.cooldown_until = null
    student.consecutive_misses = 0
  }
  let targetLabel = student.full_name
  if (student.roll_or_faculty_id) {
    targetLabel = `${student.full_name} (${student.roll_or_faculty_id})`
  }
  pushAdminLog(adminUser, actionType, student.id, targetLabel, logDetails)
  return okResponse(200, { student: serializeFlaggedStudent(student), drained_queue_count: 0 })
}

function serializeFlaggedStudent(student) {
  // Why: Mirror backend FlaggedStudentItem fields including recent_spam_actions.
  const cutoffMs = Date.now() - RATE_LIMIT_WINDOW_MS
  const recentSpamActions = state.actionLogs.filter(
    (log) => log.student_id === student.id && log.timestamp_ms >= cutoffMs,
  ).length
  return {
    id: student.id,
    full_name: student.full_name,
    email: student.email,
    department: student.department,
    roll_or_faculty_id: student.roll_or_faculty_id,
    consecutive_misses: student.consecutive_misses,
    recent_spam_actions: recentSpamActions,
    cooldown_until: student.cooldown_until,
    banned_until: student.banned_until,
    ban_reason: student.ban_reason,
  }
}

function isStudentFlaggedOrCoolingDown(student) {
  if (student.role !== 'STUDENT') return false
  const hasActiveBan = Boolean(student.banned_until && Date.parse(student.banned_until) > Date.now())
  const hasActiveCooldown = Boolean(student.cooldown_until && Date.parse(student.cooldown_until) > Date.now())
  // Why: Exclude already-expired bans when consecutive_misses is 0 so cleared accounts drop off the flagged list.
  return student.consecutive_misses > 0 || hasActiveBan || hasActiveCooldown
}

function handleUpdateAdminSettings(body, adminUser) {
  const nextStart = body?.default_hours_start ?? state.settings.default_hours_start
  const nextEnd = body?.default_hours_end ?? state.settings.default_hours_end
  // Why: Enforce valid working-hours ordering so after-hours Door QR privacy cutoffs never invert.
  if (nextStart >= nextEnd) {
    return errorResponse(422, 'VALIDATION_ERROR', 'Campus start time must be earlier than end time.')
  }
  Object.assign(state.settings, body || {}, { updated_at: toUtcIso() })
  pushAdminLog(adminUser, 'SETTINGS_UPDATED', null, null, 'Updated department guardrails and hours')
  // Why: Return DepartmentSettingsResponse directly at top level with no .settings wrapper.
  return okResponse(200, { ...state.settings })
}

function handleAdminRoute(method, path, body, authToken) {
  if (!path.startsWith('/api/admin')) return null
  const auth = requireAdmin(authToken)
  if (auth.error) return auth.error

  if (method === 'GET' && path === '/api/admin/overview') {
    return okResponse(200, {
      pending_faculty: state.users.filter((u) => u.role === 'PROFESSOR' && u.approval_status === 'PENDING'),
      faculty: state.users
        .filter((u) => u.role === 'PROFESSOR' && u.approval_status === 'APPROVED')
        .map((p) => serializeAdminProfessor(p, auth.user)),
      recent_logs: state.adminLogs,
    })
  }
  if (method === 'POST' && path === '/api/admin/timetables/bulk') {
    return handleBulkTimetables(body, auth.user)
  }
  if (method === 'GET' && path === '/api/admin/flagged-students') {
    return okResponse(200, {
      students: state.users.filter(isStudentFlaggedOrCoolingDown).map(serializeFlaggedStudent),
    })
  }
  if (method === 'GET' && path === '/api/admin/settings') return okResponse(200, { ...state.settings })
  if (method === 'PATCH' && path === '/api/admin/settings') return handleUpdateAdminSettings(body, auth.user)
  const facultyMatch = path.match(/^\/api\/admin\/faculty\/(\d+)\/(approve|reject|leave|reset-queue)$/)
  if (method === 'POST' && facultyMatch) return handleAdminFacultyAction(facultyMatch[1], facultyMatch[2], body, auth.user)
  const studentMatch = path.match(/^\/api\/admin\/students\/(\d+)\/(ban|unban)$/)
  if (method === 'POST' && studentMatch) return handleAdminStudentAction(studentMatch[1], studentMatch[2], body, auth.user)
  return null
}

/**
 * Dispatches any docs/API_SPEC.md route against in-memory fictional state.
 * Mirrors fetch() semantics by returning { ok, status, body }.
 */
export function dispatchMockRequest({ method, path, query = {}, body = null, authToken = null }) {
  if (method === 'GET' && path === '/health') {
    return okResponse(200, { status: 'ok', database: 'mock-connected' })
  }
  const result =
    handlePublicCabinRoute(method, path) ||
    handleAuthRoute(method, path, body, authToken) ||
    handleFacultyRoute(method, path, query, body, authToken) ||
    handleQueueRoute(method, path, body, authToken) ||
    handleSlotRoute(method, path, query, body, authToken) ||
    handleNotificationRoute(method, path, authToken) ||
    handleAdminRoute(method, path, body, authToken)
  return result || errorResponse(404, 'NOT_FOUND', `Mock route not implemented: ${method} ${path}`)
}

/* ---------------- USE_MOCK-only Student Scenario Simulators ---------------- */
// Why: Kept separate from api.js routes so live production builds never ship or call simulator hooks.
export function mockTriggerUrgentCall(studentId = 1) {
  const target = state.queueEntries.find(
    (entry) => entry.student_id === Number(studentId) && entry.status === 'WAITING',
  )
  if (!target) return null
  target.status = 'CALLED'
  target.called_at = toUtcIso()
  target.accept_expires_at = toUtcIso(Date.now() + ACCEPT_WINDOW_SEC * 1000)
  repackProfessorQueue(target.prof_id)
  pushNotification(studentId, 'CALL_IN', 'Your turn now', 'Please accept within 2 minutes.')
  return serializeQueueEntry(target)
}

export function mockExpireActiveCall(studentId = 1) {
  const target = state.queueEntries.find(
    (entry) => entry.student_id === Number(studentId) && entry.status === 'CALLED',
  )
  if (!target) return null
  target.accept_expires_at = toUtcIso(Date.now() - 10 * 1000)
  return serializeQueueEntry(target)
}

export function mockSimulateProfBusyDuringCall(studentId = 1) {
  const target = state.queueEntries.find(
    (entry) => entry.student_id === Number(studentId) && entry.status === 'CALLED',
  )
  if (!target) return null
  const meta = state.facultyMeta[target.prof_id]
  meta.live_status = 'BUSY'
  meta.override_reason = 'Urgent department phone call'
  meta.status_subtitle = meta.override_reason
  return serializeQueueEntry(target)
}

export function mockSimulateSecondOpenQueue(studentId = 1) {
  const backupProf = findProfessorById(7)
  if (!backupProf) return null
  backupProf.queue_mode = 'OPEN'
  state.facultyMeta[7].live_status = 'FREE'
  state.facultyMeta[7].status_subtitle = 'Extra office hours (mock demo)'
  state.facultyMeta[7].override_expires_at = null
  state.facultyMeta[7].override_reason = null
  // Also make Prof. Ananya Sen open so user can test attempting a 3rd join (409 QUEUE_CAP_EXCEEDED).
  const thirdProf = findProfessorById(5)
  if (thirdProf) {
    thirdProf.queue_mode = 'OPEN'
    state.facultyMeta[5].live_status = 'FREE'
    state.facultyMeta[5].status_subtitle = 'Office hours open (mock demo)'
  }
  const existing = state.queueEntries.find(
    (entry) =>
      entry.student_id === Number(studentId) &&
      entry.prof_id === 7 &&
      NON_TERMINAL_QUEUE_STATUSES.has(entry.status),
  )
  if (existing) return serializeQueueEntry(existing)
  const waitingCount = state.queueEntries.filter((e) => e.prof_id === 7 && e.status === 'WAITING').length
  const entry = buildNewQueueEntry(
    7,
    Number(studentId),
    { purpose: 'SIGNATURE', purpose_note: 'Bonus lab form', group_size: 1, teammates: [] },
    waitingCount + 1,
  )
  state.queueEntries.push(entry)
  return serializeQueueEntry(entry)
}

export function mockSimulatePriorityReorder(studentId = 1) {
  const target = state.queueEntries.find(
    (entry) => entry.student_id === Number(studentId) && entry.status === 'WAITING',
  )
  if (!target) return null
  target.priority_note = 'Order updated by faculty — Walk-in added ahead'
  pushNotification(studentId, 'QUEUE_REORDERED', 'Queue updated', target.priority_note)
  return serializeQueueEntry(target)
}

export function mockSimulateSlotTaken(slotId) {
  const slot = state.slots.find((row) => row.id === Number(slotId))
  if (!slot || slot.status !== 'OPEN') return null
  slot.status = 'BOOKED'
  slot.booked_by_student_id = 2
  slot.purpose = 'DOUBT'
  slot.purpose_note = 'Booked concurrently by another student'
  return serializeSlot(slot, findUserById(1))
}

export function mockSimulateCooldown(studentId = 1) {
  const student = findUserById(studentId)
  if (!student) return null
  student.consecutive_misses = 2
  student.cooldown_until = addMinutesIso(COOLDOWN_MINUTES)
  return student.cooldown_until
}

export function mockClearCooldown(studentId = 1) {
  const student = findUserById(studentId)
  if (!student) return null
  student.consecutive_misses = 0
  student.cooldown_until = null
  return true
}

/* ---------------- USE_MOCK-only Professor Scenario Simulators ---------------- */
export function mockSimulateZombieMeeting(profId = 4) {
  const id = Number(profId)
  let meeting = state.queueEntries.find((row) => row.prof_id === id && row.status === 'IN_MEETING')
  if (!meeting) {
    meeting = state.queueEntries.find((row) => row.prof_id === id && row.status === 'WAITING')
    if (!meeting) return null
    meeting.status = 'IN_MEETING'
    repackProfessorQueue(id)
  }
  meeting.meeting_started_at = addMinutesIso(-26)
  state.facultyMeta[id].live_status = 'IN_MEETING'
  return serializeQueueEntry(meeting)
}

export function mockSimulatePreClassWarning(profId = 4) {
  const id = Number(profId)
  const prof = findProfessorById(id)
  if (!prof) return null
  const nextClass = state.facultyMeta[id].next_class || {
    title: 'Design & Analysis of Algorithms',
    room: 'Room 402',
    start_time: '14:00:00',
  }
  // Why: Match backend ClassCollisionWarning fields verbatim.
  state.facultyMeta[id].mock_class_collision = {
    title: nextClass.title,
    start_time: nextClass.start_time,
    room: nextClass.room,
    minutes_until_start: 5,
  }
  prof.queue_mode = 'CLOSING_SOON'
  return state.facultyMeta[id].mock_class_collision
}

export function mockClearPreClassWarning(profId = 4) {
  const id = Number(profId)
  if (!state.facultyMeta[id]) return false
  state.facultyMeta[id].mock_class_collision = null
  return true
}

export function mockSimulateEmptyCabinFlag(profId = 4) {
  const id = Number(profId)
  if (!state.facultyMeta[id]) return 0
  state.facultyMeta[id].unresolved_empty_flags += 1
  return state.facultyMeta[id].unresolved_empty_flags
}

export function mockSimulateUnreachableCall(profId = 4) {
  const id = Number(profId)
  let target = state.queueEntries.find((row) => row.prof_id === id && row.status === 'CALLED')
  if (!target) {
    target = state.queueEntries
      .filter((row) => row.prof_id === id && row.status === 'WAITING')
      .sort((a, b) => a.position - b.position)[0]
    if (!target) return null
    target.status = 'CALLED'
    target.called_at = toUtcIso()
    target.accept_expires_at = toUtcIso(Date.now() + ACCEPT_WINDOW_SEC * 1000)
    repackProfessorQueue(id)
  }
  target.is_student_reachable = false
  return serializeQueueEntry(target)
}

/* ---------------- USE_MOCK-only Admin & Public QR Scenario Simulators ---------------- */
// Why: Strictly isolated behind USE_MOCK === true callers; never shipped against the live backend.
export function mockToggleCabinAfterHours(profId = 4) {
  const meta = state.facultyMeta[Number(profId)]
  if (!meta) return null
  meta.is_after_hours = !meta.is_after_hours
  return meta.is_after_hours
}

export function mockSimulateStuckMeeting(profId = 7, minsAgo = 52) {
  const id = Number(profId)
  const prof = findProfessorById(id)
  if (!prof) return null
  let meeting = state.queueEntries.find((row) => row.prof_id === id && row.status === 'IN_MEETING')
  if (!meeting) {
    meeting = {
      id: takeNextId(),
      prof_id: id,
      student_id: 2,
      walkin_name: null,
      walkin_roll: null,
      is_walkin: false,
      purpose: 'PROJECT_REVIEW',
      purpose_note: 'Simulated stuck zombie session',
      group_size: 1,
      teammates: [],
      status: 'IN_MEETING',
      position: null,
      priority_note: null,
      is_student_reachable: true,
      created_at: addMinutesIso(-minsAgo - 4),
      called_at: addMinutesIso(-minsAgo - 2),
      accept_expires_at: null,
      accepted_at: addMinutesIso(-minsAgo - 1),
      arrival_expires_at: null,
      meeting_started_at: addMinutesIso(-minsAgo),
      completed_at: null,
    }
    state.queueEntries.push(meeting)
  } else {
    meeting.meeting_started_at = addMinutesIso(-minsAgo)
  }
  state.facultyMeta[id].live_status = 'IN_MEETING'
  state.facultyMeta[id].status_subtitle = 'Active meeting (unclosed session)'
  return serializeAdminProfessor(prof, findUserById(9))
}

export function mockFlagStudentCooldown(studentId = 2) {
  const student = findUserById(studentId)
  if (!student || student.role !== 'STUDENT') return null
  student.consecutive_misses = Math.max(2, student.consecutive_misses)
  student.cooldown_until = addMinutesIso(COOLDOWN_MINUTES)
  return student.cooldown_until
}
