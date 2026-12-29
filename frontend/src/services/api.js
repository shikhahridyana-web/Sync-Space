/**
 * SyncSpace API client stub (Step A3).
 *
 * All docs/API_SPEC.md snake_case request/response methods, server_time_utc offset sync,
 * and cold-start banner hooks will be implemented in Step A4. Do not invent endpoint fields here.
 */

export const USE_MOCK = true

// Strip any trailing slash so future endpoint joins never produce double-slash URLs.
export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(
  /\/+$/,
  '',
)
