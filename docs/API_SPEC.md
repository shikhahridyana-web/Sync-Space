# SyncSpace — Locked REST API Specification (`docs/API_SPEC.md`)

> **ZERO-DRIFT CONTRACT:** Both Person A (`/frontend/src/services/api.js`) and Person B (`/backend/routes/` & `/backend/schemas/`) MUST follow every URL, HTTP method, `snake_case` field name, enum value, and error code below **verbatim**.

---

## 1. Global Conventions
- **Base URL:**
  - Local: `http://localhost:8000`
  - Production: `https://<your-render-service>.onrender.com` (stored in Vercel `VITE_API_URL`, no trailing slash)
- **Authentication Header:** `Authorization: Bearer <jwt_token>` (omitted ONLY on `/health`, `/api/auth/login`, `/api/auth/register`, `/api/auth/demo-login`, and `/api/public/cabin/{prof_id}`).
- **Timestamps:** Strict ISO-8601 UTC (`"2026-12-29T09:15:00Z"`). Live state endpoints always include `"server_time_utc"` so clients compute accurate countdowns even when phone clocks lag.
- **Standard Error JSON Format:**
  ```json
  {
    "code": "SLOT_TAKEN",
    "message": "This slot was just booked by another student. Refreshing open slots.",
    "details": {}
  }
  ```

### Standard Error Code Dictionary
| HTTP | `code` | When Returned | Frontend Toast / UX Action |
|---|---|---|---|
| `401` | `UNAUTHORIZED` | Missing/expired JWT | Clear token, redirect to `/login` (`A1`) |
| `403` | `ROLE_FORBIDDEN` | Student hitting `/professor` or `/admin` endpoint | Redirect to user's own home |
| `403` | `FACULTY_PENDING_APPROVAL` | Unapproved faculty trying to access dashboard | Route to `/pending-approval` (`A3`) |
| `403` | `ACCOUNT_RESTRICTED` | Banned student trying to join/book | Route to `/restricted` (`A4`) with `banned_until` |
| `404` | `NOT_FOUND` | Unknown `prof_id`, `entry_id`, or `slot_id` | Show friendly not-found notice |
| `409` | `SLOT_TAKEN` | Simultaneous double-booking race (`IntegrityError` or locked row already booked) | Toast alert + immediately reload slot grid |
| `409` | `SLOT_OVERLAP` | Student already booked another slot at same date & overlapping time | Show conflicting professor/time banner (`S4`) |
| `409` | `QUEUE_CAP_EXCEEDED` | Student already in `max_active_queues_per_student` (default 2) active queues | Toast alert explaining 2-queue limit |
| `409` | `QUEUE_CLOSED` | Professor mode is `CLOSING_SOON` or `CLOSED` | Disable join & suggest Weekly Slot (`S4`) |
| `409` | `FACULTY_UNAVAILABLE` | Professor is `ON_LEAVE`, `OFFLINE`, or `IN_CLASS` | Suggest booking a Weekly Slot |
| `410` | `TURN_EXPIRED` | Student tapped Accept after `accept_expires_at` on server clock | Close modal + show `"Turn expired"` toast |
| `410` | `PROFESSOR_WENT_BUSY` | Professor switched to Busy/On Leave mid-countdown | Close modal + show professor's reason |
| `429` | `COOLDOWN_ACTIVE` | 2 consecutive missed turns triggered 15-min cooldown (`details.cooldown_until`) | Show countdown notice before rejoining |
| `429` | `RATE_LIMITED` | Rapid join/cancel spam on same professor within 5 mins | Show rate-limit toast |

---

## 2. Health Check
### `GET /health` (Public)
**Response `200`:**
```json
{
  "status": "ok",
  "database": "connected",
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```

---

## 3. Auth, Demo Logins & Profile (`A1–A4`, `S9`, `P7`, `AD3`)

### `POST /api/auth/register` (Public)
**Request:**
```json
{
  "full_name": "Aarav Mehta",
  "email": "aarav.mehta@campus.edu",
  "password": "password123",
  "role": "STUDENT",
  "department": "Computer Science & Engineering",
  "roll_or_faculty_id": "25CS1042",
  "academic_year": "2nd Year",
  "designation": null,
  "cabin_number": null
}
```
*Note: Registering with `role: "PROFESSOR"` sets `approval_status = "PENDING"` automatically so fake professor accounts cannot go live.*

**Response `201`:** Same shape as `/api/auth/login`.

### `POST /api/auth/login` (Public)
**Request:** `{ "email": "aarav.mehta@campus.edu", "password": "password123" }`
**Response `200`:**
```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "bearer",
  "user": {
    "id": 1,
    "full_name": "Aarav Mehta",
    "email": "aarav.mehta@campus.edu",
    "role": "STUDENT",
    "department": "Computer Science & Engineering",
    "roll_or_faculty_id": "25CS1042",
    "academic_year": "2nd Year",
    "designation": null,
    "cabin_number": null,
    "avatar_initials": "AM",
    "profile_completed": true,
    "approval_status": "APPROVED",
    "consecutive_misses": 0,
    "cooldown_until": null,
    "banned_until": null,
    "ban_reason": null,
    "queue_mode": "OPEN",
    "campus_hours_start": "08:30:00",
    "campus_hours_end": "18:00:00",
    "campus_only_visibility": true,
    "door_qr_detail_level": "STANDARD",
    "push_enabled": true,
    "backup_alerts_enabled": true,
    "theme_preference": "light"
  },
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```

### `POST /api/auth/demo-login` (Public — One-Tap Judge Login)
**Request:** `{ "role": "STUDENT" }` *(values: `"STUDENT"` | `"PROFESSOR"` | `"ADMIN"` | `"PENDING_PROFESSOR"` | `"RESTRICTED_STUDENT"`)*
**Response `200`:** Same shape as `/api/auth/login`.

### `GET /api/auth/me` (Auth: Any)
**Response `200`:** `{ "user": { ... }, "unread_notifications": 2, "server_time_utc": "..." }`

### `PATCH /api/auth/profile` (Auth: Any — Screen `A2`)
**Request:** `{ "full_name": "...", "roll_or_faculty_id": "...", "department": "...", "academic_year": "...", "designation": "...", "cabin_number": "...", "push_enabled": true }`
**Response `200`:** `{ "user": { ... }, "server_time_utc": "..." }`

### `PATCH /api/auth/preferences` (Auth: Any — Screens `S9`, `P7`, `AD3`)
**Request (all fields optional):**
```json
{
  "theme_preference": "dark",
  "push_enabled": true,
  "backup_alerts_enabled": true,
  "campus_hours_start": "09:00:00",
  "campus_hours_end": "17:30:00",
  "campus_only_visibility": true,
  "door_qr_detail_level": "STANDARD",
  "accept_window_sec": 120,
  "arrival_window_sec": 240,
  "zombie_nudge_mins": 25
}
```
**Response `200`:** `{ "user": { ... }, "server_time_utc": "..." }`

---

## 4. Faculty Directory, Live Status & Timetable (`S1`, `S2`, `P1`, `P2`, `P6`, `P8`)

### Live Status Enum (7 States — Global Component #5)
`"FREE"` | `"IN_CLASS"` | `"IN_MEETING"` | `"CLOSING_SOON"` | `"BUSY"` | `"ON_LEAVE"` | `"OFFLINE"`

### `GET /api/faculty` (Auth: Any)
**Query Params (optional):** `?search=rao&department=CSE&status=FREE&queue_open=true&sort=wait`
**Response `200`:**
```json
{
  "faculty": [
    {
      "id": 10,
      "full_name": "Dr. Vikram Rao",
      "designation": "Associate Professor",
      "department": "Computer Science & Engineering",
      "cabin_number": "AB1-312",
      "avatar_initials": "VR",
      "live_status": "FREE",
      "status_source": "AUTO_TIMETABLE",
      "status_subtitle": "Office Hours until 12:00 PM",
      "override_expires_at": null,
      "override_reason": null,
      "queue_mode": "OPEN",
      "waiting_count": 3,
      "walkin_count": 1,
      "estimated_wait_mins": 18,
      "next_free_estimate": "Available Now",
      "next_class": {
        "title": "Design & Analysis of Algorithms",
        "start_time": "14:00:00",
        "room": "Room 402"
      },
      "open_slots_count": 4,
      "current_student_joined": false,
      "current_student_entry_id": null,
      "unresolved_empty_flags": 0
    }
  ],
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```

### `GET /api/faculty/{prof_id}` (Auth: Any)
**Response `200`:** `{ "professor": { ...same faculty card object... }, "server_time_utc": "..." }`

### `GET /api/faculty/{prof_id}/schedule` (Auth: Any — Screen `P1`, `P6`)
**Response `200`:**
```json
{
  "prof_id": 10,
  "today_day_of_week": 1,
  "blocks": [
    {
      "id": 101,
      "day_of_week": 1,
      "start_time": "10:00:00",
      "end_time": "11:00:00",
      "block_type": "LECTURE",
      "title": "Algorithms (CSE2004)",
      "room": "Room 402",
      "is_cancelled": false,
      "cancel_reason": null,
      "live_state": "DONE",
      "booked_slots_count": 0
    }
  ],
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```

### `POST /api/faculty/me/override` (Auth: Approved Professor — Screen `P2`, `P8`)
**Request:**
```json
{
  "status": "BUSY",
  "expiry_rule": "30_MINS",
  "reason": "Urgent department phone call",
  "custom_expires_at": null
}
```
*Side effect: If status is `BUSY`, `AWAY`, or `ON_LEAVE` while a student is in `CALLED` countdown, immediately cancels that pending call-in and creates a `CALL_CANCELLED` notification with `reason`.*
**Response `200`:** `{ "professor": { ... }, "cancelled_call_count": 1, "server_time_utc": "..." }`

### `DELETE /api/faculty/me/override` (Auth: Approved Professor — Restore Auto Timetable)
**Response `200`:** `{ "professor": { ... }, "server_time_utc": "..." }`

### `PATCH /api/faculty/me/queue-mode` (Auth: Approved Professor — Screen `P1`, `P3`, `P8`)
**Request:** `{ "queue_mode": "CLOSING_SOON" }` *(values: `"OPEN"` | `"CLOSING_SOON"` | `"CLOSED"`)*
**Response `200`:** `{ "professor": { ... }, "server_time_utc": "..." }`

### `POST /api/faculty/me/presence-checkin` (Auth: Approved Professor — Screen `P1`)
**Request:** `{ "action": "CONFIRMED_HERE" }` *(or `"SET_AWAY"` which creates a 30-min AWAY override)*
**Response `200`:** `{ "professor": { ... }, "resolved_flags": 2, "server_time_utc": "..." }`

### `POST /api/faculty/me/timetable` (Auth: Approved Professor — Screen `P6`)
**Request:**
```json
{
  "day_of_week": 3,
  "start_time": "15:00:00",
  "end_time": "16:30:00",
  "block_type": "OFFICE_HOURS",
  "title": "Extra Project Review Hours",
  "room": "AB1-312",
  "generate_weekly_slots": true,
  "slot_duration_mins": 30
}
```
**Response `201`:** `{ "block": { ... }, "slots_created": 3, "server_time_utc": "..." }`

### `PATCH /api/faculty/me/timetable/{block_id}/cancel` (Auth: Approved Professor — Screen `P6`)
**Request:** `{ "cancel_reason": "Emergency faculty senate meeting" }`
*Side effect: Cancels matching open/booked slots for this block's upcoming occurrence and notifies affected students.*
**Response `200`:** `{ "block": { ... }, "notified_students": 2, "server_time_utc": "..." }`

---

## 5. Live Queue Engine (`S3`, `S5`, `S6`, `S7`, `P3`, `P4`, `P5`)

### Shared Queue Entry Object
```json
{
  "id": 55,
  "prof_id": 10,
  "professor_name": "Dr. Vikram Rao",
  "professor_cabin": "AB1-312",
  "professor_status": "FREE",
  "student_id": 1,
  "student_name": "Aarav Mehta",
  "student_roll": "25CS1042",
  "is_walkin": false,
  "purpose": "PROJECT_REVIEW",
  "purpose_note": "Sprint 2 backend review",
  "group_size": 3,
  "teammates": ["Riya Singh (25CS1088)", "Kabir Das (25CS1091)"],
  "status": "WAITING",
  "position": 2,
  "total_waiting": 5,
  "estimated_wait_mins": 12,
  "priority_note": null,
  "is_student_reachable": true,
  "created_at": "2026-12-29T08:45:00Z",
  "called_at": null,
  "accept_expires_at": null,
  "accepted_at": null,
  "arrival_expires_at": null,
  "meeting_started_at": null,
  "completed_at": null
}
```

### `POST /api/queues/join` (Auth: Student — Screen `S3`)
**Request:**
```json
{
  "prof_id": 10,
  "purpose": "PROJECT_REVIEW",
  "purpose_note": "Need feedback on schema",
  "group_size": 2,
  "teammates": ["Riya Singh (25CS1088)"]
}
```
**Response `201` (or `200` if idempotent double-tap):** `{ "entry": { ... }, "was_duplicate_ignored": false, "server_time_utc": "..." }`
**Possible Errors:** `403 ACCOUNT_RESTRICTED`, `409 QUEUE_CAP_EXCEEDED`, `409 QUEUE_CLOSED`, `409 FACULTY_UNAVAILABLE`, `429 COOLDOWN_ACTIVE`, `429 RATE_LIMITED`.

### `GET /api/queues/mine` (Auth: Student — Screen `S1`, `S5`, `S6`, `S7`)
**Response `200`:**
```json
{
  "active_entries": [ { "...queue entry..." } ],
  "paused_entries": [ { "...queue entry..." } ],
  "active_count": 1,
  "max_active_queues": 2,
  "urgent_call": null,
  "active_session": null,
  "cooldown_until": null,
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```
*Note: `urgent_call` is populated whenever any entry for this student has `status == "CALLED"`, triggering modal `S6` immediately. `active_session` is populated when any entry has `status` in `("ON_THE_WAY", "IN_MEETING")`, driving screen `S7`.*

### `GET /api/queues/professor/me` (Auth: Approved Professor — Screen `P3`, `P5`)
**Response `200`:**
```json
{
  "professor": { "...faculty card object..." },
  "active_meeting": null,
  "called_or_on_the_way": null,
  "waiting_entries": [ { "...queue entry..." } ],
  "paused_entries": [ { "...queue entry..." } ],
  "zombie_nudge_active": false,
  "class_collision_warning": null,
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```

### Queue Action Endpoints
- **`POST /api/queues/{entry_id}/leave`** (Student) -> Cancels entry, logs `LEAVE` for anti-spam, re-packs positions. Returns `200 { "entry": ..., "server_time_utc": ... }`.
- **`POST /api/queues/{entry_id}/pause`** (Student) -> Sets `WAITING -> PAUSED`. Returns `200`.
- **`POST /api/queues/{entry_id}/resume`** (Student) -> Sets `PAUSED -> WAITING` (checks max-2 active cap). Returns `200`.
- **`POST /api/queues/{entry_id}/call`** (Professor) -> Locks queue (`SELECT FOR UPDATE`), sets `WAITING -> CALLED`, sets `accept_expires_at = now + accept_window_sec`, creates `CALL_IN` notification. Returns `200`.
- **`POST /api/queues/{entry_id}/accept`** (Student — Screen `S6`) -> Validates `now_utc <= accept_expires_at` (else `410 TURN_EXPIRED`) and professor not Busy/On Leave (else `410 PROFESSOR_WENT_BUSY`). Sets `CALLED -> ON_THE_WAY`, sets `arrival_expires_at = now + arrival_window_sec`, **auto-pauses all other `WAITING` queues for this student**, resets `consecutive_misses = 0`. Returns `200 { "entry": ..., "auto_paused_count": 1, "server_time_utc": ... }`.
- **`POST /api/queues/{entry_id}/decline`** (Student — Screen `S6`) -> Sets `CALLED -> CANCELLED`, frees professor immediately. Returns `200`.
- **`POST /api/queues/{entry_id}/start-meeting`** (Professor — Screen `P3`, `P5`) -> Sets `ON_THE_WAY` (or walk-in `WAITING`) `-> IN_MEETING`, sets `meeting_started_at = now_utc`. Returns `200`.
- **`POST /api/queues/{entry_id}/end-meeting`** (Professor — Screen `P5`) -> Request `{ "call_next": false }`. Sets `IN_MEETING -> COMPLETED`, `completed_at = now_utc`. If `call_next == true`, atomically calls the next `WAITING` student. Returns `200 { "completed_entry": ..., "next_called_entry": ..., "server_time_utc": ... }`.
- **`POST /api/queues/{entry_id}/no-show`** (Professor — Screen `P3`) -> Sets `ON_THE_WAY` or `CALLED -> NO_SHOW`, increments student's `consecutive_misses`; if `>= 2`, sets `cooldown_until = now + 15 mins`. Returns `200`.
- **`POST /api/queues/{entry_id}/mark-unreachable`** (Professor — Screen `P3`) -> Sets `CALLED -> UNREACHABLE` and frees slot to call next immediately. Returns `200`.
- **`PATCH /api/queues/professor/me/reorder`** (Professor — Screen `P3`) -> Request `{ "ordered_entry_ids": [58, 55, 59], "priority_note": "Priority updated by faculty — quick signature" }`. Uses `SELECT FOR UPDATE`, skips any entry that was cancelled mid-edit (no crash!), re-numbers `1..N`, and notifies displaced students. Returns `200`.
- **`POST /api/queues/professor/me/walk-in`** (Professor — Screen `P4`) -> Request `{ "walkin_name": "Rohan Verma", "walkin_roll": "25CS1102", "purpose": "SIGNATURE", "group_size": 1, "placement": "END" }` (`placement`: `"END"` | `"NEXT"` | `"START_NOW"`). Inserts walk-in with `student_id = NULL`, `is_walkin = true`. Returns `201`.
- **`POST /api/faculty/{prof_id}/flag-empty`** (Student — Screen `S5`) -> Logs a `cabin_flags` row; if professor has `>= 1` unresolved flags, triggers `CABIN_CHECKIN` banner on `P1`. Returns `201`.

---

## 6. Weekly Slot Booking (`S4`, `S5`, `P6`)

### `GET /api/slots/faculty/{prof_id}` (Auth: Any)
**Query Params:** `?from_date=2026-12-29&days=7`
**Response `200`:**
```json
{
  "prof_id": 10,
  "slots": [
    {
      "id": 301,
      "prof_id": 10,
      "professor_name": "Dr. Vikram Rao",
      "professor_cabin": "AB1-312",
      "slot_date": "2026-12-30",
      "start_time": "15:00:00",
      "end_time": "15:30:00",
      "status": "OPEN",
      "is_booked_by_me": false,
      "has_my_conflict": false,
      "conflict_details": null,
      "booked_student_name": null,
      "purpose": null,
      "group_size": 1
    }
  ],
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```

### `GET /api/slots/mine` (Auth: Student — Screen `S5`)
**Response `200`:** `{ "bookings": [ { "...slot object with cancel_reason..." } ], "server_time_utc": "..." }`

### `POST /api/slots/{slot_id}/book` (Auth: Student — Screen `S4`)
**Request:** `{ "purpose": "DOUBT", "purpose_note": "Dynamic programming DP table", "group_size": 1, "teammates": [] }`
*Concurrency Guard:* Locks slot row via `SELECT ... FOR UPDATE`, checks `status == "OPEN"` (else `409 SLOT_TAKEN`), checks student has no other `BOOKED` slot at overlapping date/time (else `409 SLOT_OVERLAP` with conflicting slot in `details`), updates atomically.
**Response `200`:** `{ "slot": { ... }, "server_time_utc": "..." }`

### `POST /api/slots/{slot_id}/cancel` (Auth: Student or owning Professor)
**Request:** `{ "reason": "Schedule changed" }`
**Response `200`:** `{ "slot": { ... }, "server_time_utc": "..." }`

---

## 7. Zero-Install Public Cabin Door QR (`S10` — NO AUTH REQUIRED)

### `GET /api/public/cabin/{prof_id}` (Public — Zero Login)
**Response `200`:**
```json
{
  "prof_id": 10,
  "full_name": "Dr. Vikram Rao",
  "designation": "Associate Professor",
  "department": "Computer Science & Engineering",
  "cabin_number": "AB1-312",
  "live_status": "IN_MEETING",
  "status_subtitle": "In Meeting • 2 waiting",
  "waiting_count": 2,
  "estimated_wait_mins": 14,
  "next_free_estimate": "~11:20 AM",
  "campus_hours_label": "08:30 AM – 06:00 PM",
  "is_after_hours": false,
  "privacy_note": "Live cabin status automatically hides outside campus hours.",
  "server_time_utc": "2026-12-29T09:00:00Z"
}
```
*Privacy Guard:* Never returns student names, roll numbers, emails, or off-hours room presence (`is_after_hours: true` forces `live_status: "OFFLINE"`, `waiting_count: 0`).

---

## 8. Notifications & Reachability Heartbeat (`Top Header`, `S8`, `S9`)
- **`GET /api/notifications`** (Auth: Any) -> Returns `{ "notifications": [...], "unread_count": 2, "server_time_utc": "..." }`.
- **`POST /api/notifications/{notif_id}/read`** (Auth: Any) -> Marks one read.
- **`POST /api/notifications/read-all`** (Auth: Any) -> Marks all read.
- **`POST /api/notifications/heartbeat`** (Auth: Any) -> Updates `users.last_heartbeat_at = now_utc`. If a student in `CALLED` status has no heartbeat within 45s (closed tab / dropped push), Professor's `GET /api/queues/professor/me` returns `is_student_reachable: false` so the professor sees the **Unreachable Student Card** (`P3`) and can skip quickly.

---

## 9. Department Admin Panel (`AD1`, `AD2`, `AD3` — Auth: `ADMIN` Only)
- **`GET /api/admin/overview`** -> Returns pending faculty list, all department professors with live status + active meeting duration (to spot stuck sessions), and recent `admin_logs`.
- **`POST /api/admin/faculty/{prof_id}/approve`** -> Sets `approval_status = "APPROVED"`, logs in `admin_logs`.
- **`POST /api/admin/faculty/{prof_id}/reject`** -> Sets `approval_status = "REJECTED"`, logs in `admin_logs`.
- **`POST /api/admin/faculty/{prof_id}/leave`** -> Request `{ "reason": "Sick leave reported to department", "duration": "END_OF_DAY" }`. Creates `ON_LEAVE` override, cancels today's booked weekly slots, drains active queue, notifies all affected students, logs in `admin_logs`.
- **`POST /api/admin/faculty/{prof_id}/reset-queue`** -> Request `{ "reason": "Professor phone lost / frozen session" }`. Closes any stuck `IN_MEETING`/`CALLED`/`ON_THE_WAY` entries, resets queue cleanly, logs in `admin_logs`.
- **`POST /api/admin/timetables/bulk`** -> Request `{ "blocks": [ { "prof_email": "...", "day_of_week": 1, "start_time": "10:00:00", "end_time": "11:00:00", "block_type": "LECTURE", "title": "...", "room": "..." } ], "validate_only": false }`. Checks room & faculty time conflicts before inserting. Returns `{ "valid": true, "conflicts": [], "inserted_count": 12 }`.
- **`GET /api/admin/flagged-students`** -> Lists students with high `consecutive_misses`, spam logs, or active `banned_until`.
- **`POST /api/admin/students/{student_id}/ban`** -> Request `{ "duration_hours": 24, "reason": "Repeated join/cancel queue spam" }`. Sets `banned_until`, drains active queues, notifies student, logs action.
- **`POST /api/admin/students/{student_id}/unban`** -> Clears `banned_until`, `cooldown_until`, and `consecutive_misses = 0`, logs action.
- **`GET /api/admin/settings`** & **`PATCH /api/admin/settings`** -> Reads/updates `department_settings` (working hours, max queue cap, missed-turn cooldown, override audit alerts).
- **`POST /api/admin/reset-demo`** -> Clears all demo tables, resets primary-key sequences (preserving seeded IDs: Students `1–3`, Faculty `4–8`, Admin `9`), re-seeds default data via `seed_demo_data`, and writes a `DEMO_RESET` entry in `admin_logs`. Returns `200 { "status": "reset_complete", "message": "...", "counts": { "students": 3, "faculty": 5, "admins": 1, "queue_entries": 3, "weekly_slots": 12 }, "server_time_utc": "..." }`.
