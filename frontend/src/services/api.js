/**
 * SyncSpace central API client (Step A4).
 *
 * All 52 endpoints match docs/API_SPEC.md verbatim (routes, verbs, query params, snake_case).
 * USE_MOCK is false so the production frontend connects directly to the live FastAPI backend.
 */

import { dispatchMockRequest } from './mockData.js'

// Why: Connects directly to the live FastAPI backend via VITE_API_URL instead of local mock data.
export const USE_MOCK = false

// Strip any trailing slash so endpoint joins never produce double-slash URLs.
export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(
  /\/+$/,
  '',
)

const TOKEN_STORAGE_KEY = 'syncspace_token'
const COLD_START_DELAY_MS = 3000
const MOCK_LATENCY_MS = 80

const apiEventListeners = new Set()
let serverOffsetMs = 0
let slowRequestCount = 0

export class ApiError extends Error {
  constructor({ status, code, message, details = {}, server_time_utc = null }) {
    super(message || 'Request failed')
    this.name = 'ApiError'
    this.status = status
    this.code = code || 'REQUEST_FAILED'
    this.details = details
    this.server_time_utc = server_time_utc
  }
}

export function subscribeApiEvents(listener) {
  apiEventListeners.add(listener)
  return () => {
    apiEventListeners.delete(listener)
  }
}

function emitApiEvent(event) {
  apiEventListeners.forEach((listener) => {
    listener(event)
  })
}

export function getStoredToken() {
  // Why: Guard localStorage so restricted private browsing never crashes app startup.
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token) {
  // Why: Silently ignore storage write failures in restricted browsing so login state still works in memory.
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
}

export function clearStoredToken() {
  setStoredToken(null)
}

export function getServerOffsetMs() {
  return serverOffsetMs
}

export function getServerNowMs() {
  return Date.now() + serverOffsetMs
}

function syncServerClock(serverTimeUtc) {
  // Why: Drive countdowns from server UTC offset so lagging phone clocks never skew timers.
  const parsed = Date.parse(serverTimeUtc)
  if (Number.isFinite(parsed)) {
    serverOffsetMs = parsed - Date.now()
    emitApiEvent({ type: 'server_time_utc', server_time_utc: serverTimeUtc, offset_ms: serverOffsetMs })
  }
}

function buildQueryString(query = {}) {
  const params = new URLSearchParams()
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.append(key, String(value))
    }
  })
  const encoded = params.toString()
  return encoded ? `?${encoded}` : ''
}

function buildRequestHeaders(auth, hasBody) {
  const headers = { Accept: 'application/json' }
  if (hasBody) {
    headers['Content-Type'] = 'application/json'
  }
  // Why: Skip Authorization header on login/register/demo-login and public door QR endpoints.
  if (auth) {
    const token = getStoredToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }
  return headers
}

function startColdStartTimer() {
  let triggered = false
  // Why: Render free-tier cold starts take 30–50s; show banner only after >3s with ref counting
  // so overlapping requests never hide the banner prematurely.
  const timerId = window.setTimeout(() => {
    triggered = true
    slowRequestCount += 1
    if (slowRequestCount === 1) {
      emitApiEvent({ type: 'waking_server', waking: true })
    }
  }, COLD_START_DELAY_MS)

  return () => {
    window.clearTimeout(timerId)
    if (triggered) {
      slowRequestCount = Math.max(0, slowRequestCount - 1)
      if (slowRequestCount === 0) {
        emitApiEvent({ type: 'waking_server', waking: false })
      }
    }
  }
}

function normalizeErrorPayload(status, payload) {
  return {
    status,
    code: payload?.code || (status === 401 ? 'UNAUTHORIZED' : 'REQUEST_FAILED'),
    message: payload?.message || `Request failed with status ${status}.`,
    details: payload?.details || {},
    server_time_utc: payload?.server_time_utc || null,
  }
}

function handleErrorResponse(status, payload, suppressToast) {
  const apiError = new ApiError(normalizeErrorPayload(status, payload))
  // Why: Centralize 401/409/410/429 notifications via ToastContext without coupling api.js to React.
  emitApiEvent({
    type: 'api_error',
    status: apiError.status,
    code: apiError.code,
    message: apiError.message,
    details: apiError.details,
    suppressToast,
  })
  if (apiError.status === 401) {
    emitApiEvent({ type: 'unauthorized', code: apiError.code, message: apiError.message })
  }
  throw apiError
}

async function sleep(ms) {
  await new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

async function executeLiveFetch(method, path, { query, body, auth, signal }) {
  const stopColdStartTimer = startColdStartTimer()
  const hasBody = body !== undefined && body !== null
  const url = `${API_BASE_URL}${path}${buildQueryString(query)}`

  try {
    const response = await fetch(url, {
      method,
      headers: buildRequestHeaders(auth, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
      signal,
    })
    const payload = await response.json().catch(() => null)
    return { ok: response.ok, status: response.status, body: payload }
  } finally {
    stopColdStartTimer()
  }
}

async function executeTransport(method, path, { query, body, auth, signal }) {
  if (USE_MOCK) {
    // Why: Brief mock delay lets double-tap locks and loading spinners behave realistically offline.
    await sleep(MOCK_LATENCY_MS)
    // Why: Never pass an auth token to public routes even in mock mode to enforce the same contract.
    return dispatchMockRequest({
      method,
      path,
      query,
      body,
      authToken: auth ? getStoredToken() : null,
    })
  }
  return executeLiveFetch(method, path, { query, body, auth, signal })
}

async function request(method, path, options = {}) {
  const { query = {}, body = null, auth = true, suppressToast = false, signal } = options
  let result

  try {
    result = await executeTransport(method, path, { query, body, auth, signal })
  } catch (networkError) {
    if (networkError?.name === 'AbortError') {
      throw networkError
    }
    handleErrorResponse(
      0,
      {
        code: 'NETWORK_ERROR',
        message: 'Unable to reach server. Check your connection and try again.',
      },
      suppressToast,
    )
  }

  if (result.body?.server_time_utc) {
    syncServerClock(result.body.server_time_utc)
  }
  if (!result.ok) {
    handleErrorResponse(result.status, result.body, suppressToast)
  }
  return result.body
}

/* ---------------- Health (Public) ---------------- */
export const getHealth = (options) => request('GET', '/health', { ...options, auth: false })

/* ---------------- Auth, Demo Logins & Profile ---------------- */
export const register = (payload, options) =>
  request('POST', '/api/auth/register', { ...options, body: payload, auth: false })

export const login = (payload, options) =>
  request('POST', '/api/auth/login', { ...options, body: payload, auth: false })

export const demoLogin = (role, options) =>
  request('POST', '/api/auth/demo-login', { ...options, body: { role }, auth: false })

export const getMe = (options) => request('GET', '/api/auth/me', options)

export const updateProfile = (payload, options) =>
  request('PATCH', '/api/auth/profile', { ...options, body: payload })

export const updatePreferences = (payload, options) =>
  request('PATCH', '/api/auth/preferences', { ...options, body: payload })

/* ---------------- Faculty Directory, Status & Timetable ---------------- */
export const getFacultyList = (filters = {}, options) =>
  request('GET', '/api/faculty', { ...options, query: filters })

export const getProfessor = (profId, options) =>
  request('GET', `/api/faculty/${profId}`, options)

export const getProfessorSchedule = (profId, options) =>
  request('GET', `/api/faculty/${profId}/schedule`, options)

export const applyOverride = (payload, options) =>
  request('POST', '/api/faculty/me/override', { ...options, body: payload })

export const clearOverride = (options) => request('DELETE', '/api/faculty/me/override', options)

export const updateQueueMode = (queueMode, options) =>
  request('PATCH', '/api/faculty/me/queue-mode', { ...options, body: { queue_mode: queueMode } })

export const presenceCheckIn = (action, options) =>
  request('POST', '/api/faculty/me/presence-checkin', { ...options, body: { action } })

export const addTimetableBlock = (payload, options) =>
  request('POST', '/api/faculty/me/timetable', { ...options, body: payload })

export const cancelTimetableBlock = (blockId, cancelReason, options) =>
  request('PATCH', `/api/faculty/me/timetable/${blockId}/cancel`, {
    ...options,
    body: { cancel_reason: cancelReason },
  })

export const flagCabinEmpty = (profId, options) =>
  request('POST', `/api/faculty/${profId}/flag-empty`, options)

/* ---------------- Live Queue Engine ---------------- */
export const joinQueue = (payload, options) =>
  request('POST', '/api/queues/join', { ...options, body: payload })

export const getMyQueues = (options) => request('GET', '/api/queues/mine', options)

export const getProfessorQueue = (options) => request('GET', '/api/queues/professor/me', options)

export const leaveQueue = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/leave`, options)

export const pauseQueue = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/pause`, options)

export const resumeQueue = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/resume`, options)

export const callStudent = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/call`, options)

export const acceptCall = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/accept`, options)

export const declineCall = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/decline`, options)

export const startMeeting = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/start-meeting`, options)

export const endMeeting = (entryId, callNext = false, options) =>
  request('POST', `/api/queues/${entryId}/end-meeting`, {
    ...options,
    body: { call_next: callNext },
  })

export const markNoShow = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/no-show`, options)

export const markUnreachable = (entryId, options) =>
  request('POST', `/api/queues/${entryId}/mark-unreachable`, options)

export const reorderQueue = (payload, options) =>
  request('PATCH', '/api/queues/professor/me/reorder', { ...options, body: payload })

export const addWalkInGuest = (payload, options) =>
  request('POST', '/api/queues/professor/me/walk-in', { ...options, body: payload })

/* ---------------- Weekly Slot Booking ---------------- */
export const getFacultySlots = (profId, params = {}, options) =>
  request('GET', `/api/slots/faculty/${profId}`, { ...options, query: params })

export const getMySlots = (options) => request('GET', '/api/slots/mine', options)

export const bookSlot = (slotId, payload, options) =>
  request('POST', `/api/slots/${slotId}/book`, { ...options, body: payload })

export const cancelSlot = (slotId, reason, options) =>
  request('POST', `/api/slots/${slotId}/cancel`, { ...options, body: { reason } })

/* ---------------- Zero-Install Public Cabin Door QR ---------------- */
export const getPublicCabin = (profId, options) =>
  request('GET', `/api/public/cabin/${profId}`, { ...options, auth: false })

/* ---------------- Notifications & Reachability Heartbeat ---------------- */
export const getNotifications = (options) => request('GET', '/api/notifications', options)

export const markNotificationRead = (notifId, options) =>
  request('POST', `/api/notifications/${notifId}/read`, options)

export const markAllNotificationsRead = (options) =>
  request('POST', '/api/notifications/read-all', options)

export const sendHeartbeat = (options) =>
  request('POST', '/api/notifications/heartbeat', options)

/* ---------------- Department Admin Panel ---------------- */
export const getAdminOverview = (options) => request('GET', '/api/admin/overview', options)

export const approveFaculty = (profId, options) =>
  request('POST', `/api/admin/faculty/${profId}/approve`, options)

export const rejectFaculty = (profId, options) =>
  request('POST', `/api/admin/faculty/${profId}/reject`, options)

export const adminMarkLeave = (profId, payload, options) =>
  request('POST', `/api/admin/faculty/${profId}/leave`, { ...options, body: payload })

export const adminResetQueue = (profId, payload, options) =>
  request('POST', `/api/admin/faculty/${profId}/reset-queue`, { ...options, body: payload })

export const bulkUploadTimetables = (payload, options) =>
  request('POST', '/api/admin/timetables/bulk', { ...options, body: payload })

export const getFlaggedStudents = (options) =>
  request('GET', '/api/admin/flagged-students', options)

export const banStudent = (studentId, payload, options) =>
  request('POST', `/api/admin/students/${studentId}/ban`, { ...options, body: payload })

export const unbanStudent = (studentId, options) =>
  request('POST', `/api/admin/students/${studentId}/unban`, options)

export const getAdminSettings = (options) => request('GET', '/api/admin/settings', options)

export const updateAdminSettings = (payload, options) =>
  request('PATCH', '/api/admin/settings', { ...options, body: payload })

// Why: Sends authenticated POST so only Department Admins can trigger a full demo reset.
export const resetDemoData = (options) =>
  request('POST', '/api/admin/reset-demo', options)
