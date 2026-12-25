# SyncSpace — State Machine, 28 Edge-Case Matrix & Seed Spec (`docs/APP_FLOW.md`)

> Every single edge case from `Edge.docx` and `Project_Overview.docx` is mapped below to its exact backend lock, HTTP response, frontend UI behavior, and live demo verification step. Zero edge cases are left ambiguous.

---

## 1. Strict Live Queue State Machine
```text
                  [Student Joins]
                        │
                        ▼
    ┌─────────────── WAITING ◄──────────┐
    │                   │               │ [Student Resumes]
    │ [Leave/Drain]     │ [Prof Calls]  │
    ▼                   ▼               │
CANCELLED            CALLED ────────► PAUSED (Auto-paused when student accepts another Prof)
                     │  │  │
     [Timeout /      │  │  └─► UNREACHABLE (No heartbeat / Prof skips)
      Decline /      │  └────► CANCELLED (Declined or Prof went Busy -> 410)
      Prof Busy]     │
                     │ [Student Accepts within 2m -> auto-pauses other queues]
                     ▼
                 ON_THE_WAY (4-min walk-over window)
                   │      │
 [Prof Marks       │      │ [Prof Taps Start Meeting]
  No-Show -> +1    ▼      ▼
  miss counter] NO_SHOW  IN_MEETING (Live elapsed timer + 25m zombie nudge + 5m class warning)
                            │
                            │ [Prof Ends Meeting / Auto-closed on next class / Admin Reset]
                            ▼
                        COMPLETED
```

---

## 2. Complete 28 Edge-Case Engineering Matrix

### Group 1: Booking & Queue Conflicts
| # | Edge Case | Exact Backend Guard (`/backend/services/`) | HTTP / Error | Exact Frontend Behavior (`/frontend/src/`) |
|---|---|---|---|---|
| 1 | **Double-booking same slot** | `slot_service.py`: `SELECT ... FOR UPDATE` on `weekly_slots` + DB `UNIQUE(prof_id, slot_date, start_time)` catching `IntegrityError` | `409 SLOT_TAKEN` | `S4` shows `"Slot just taken"` toast and immediately refreshes slot grid |
| 2 | **Double-tapping on slow Wi-Fi** | `queue_service.py`: checks existing active entry + partial unique index `uq_active_student_prof_queue`; returns existing ticket (`was_duplicate_ignored: true`) | `200` (idempotent) | `S3` disables Confirm button immediately while request is in flight (`isSubmitting`) |
| 3 | **Called by two professors at once** | `queue_service.py` (`accept_call`): inside same DB transaction, sets all OTHER `WAITING`/`CALLED` entries for `student_id` to `PAUSED` | `200` (`auto_paused_count`) | `S6` shows multi-queue pause notice; `S5` displays Paused Queue Card with Resume button |
| 4 | **Queue edited while student cancels** | `queue_service.py` (`reorder_queue`): acquires `SELECT ... FOR UPDATE` on professor's queue, intersects `ordered_entry_ids` with still-`WAITING` rows, skips cancelled IDs cleanly | `200` | `P3` refreshes clean contiguous numbering (`1..N`) without crashing |
| 5 | **Self-overlapping student bookings** | `slot_service.py`: checks `weekly_slots` for any `BOOKED` row where `booked_by_student_id == me` on same `slot_date` with overlapping time | `409 SLOT_OVERLAP` | `S4` marks conflicting slot badge (`Conflict`) and displays conflicting professor/time banner |

### Group 2: Real-World Timing & Physical Gaps
| # | Edge Case | Exact Backend Guard | HTTP / Error | Exact Frontend Behavior |
|---|---|---|---|---|
| 6 | **Accepting from far away** | `queue_service.py`: enforces server-side `arrival_expires_at = now + arrival_window_sec` (default 4 mins) | `200` | `S3` shows physical Cabin Number BEFORE joining; `S7` shows 4-min walk-over countdown |
| 7 | **Accepted but never shows up** | `queue_service.py` (`mark_no_show`): transitions `ON_THE_WAY -> NO_SHOW`, increments `consecutive_misses` | `200` | `P3` shows prominent `Mark No-Show` button right on the On-the-Way card |
| 8 | **Phone clock mismatch on timers** | All endpoints return `server_time_utc`; `accept_call` checks `datetime.now(timezone.utc) <= entry.accept_expires_at` strictly on server | `410 TURN_EXPIRED` | Global Countdown component uses `serverOffsetMs`; expired tap shows `"Turn expired"` |
| 9 | **Professor goes busy mid-countdown** | `status_service.py` (`apply_manual_override`): cancels any `CALLED` entry immediately & inserts `CALL_CANCELLED` notification; `accept_call` verifies status | `410 PROFESSOR_WENT_BUSY` | `S6` modal auto-closes on next poll / tap and displays professor's override reason |
| 10 | **Group visits inflating queue** | `queue_entries` stores 1 row with `group_size` (1–8) & `teammates_json` | `201` | `S3` Teammate Group Tagger creates 1 shared ticket (`Group of 3`) instead of 3 spots |

### Group 3: Professor Habits & Schedule Chaos
| # | Edge Case | Exact Backend Guard | HTTP / Error | Exact Frontend Behavior |
|---|---|---|---|---|
| 11 | **Forgotten End Meeting (Zombie session)** | `housekeeping_service.py`: flags `zombie_nudge_active = true` after `zombie_nudge_mins` (25m); auto-closes `IN_MEETING -> COMPLETED` when next `LECTURE`/`LAB` starts or past campus hours | `200` | `P5` shows Zombie-Session Check-In banner; `AD1` also allows Admin force-reset |
| 12 | **Stale Free status after leaving** | `status_service.py`: auto-flips to `OFFLINE` outside `campus_hours_start..end`; `cabin_flags` logs student `"Cabin Empty?"` flags | `201` | `S5` provides `"Cabin Empty?"` flag button; `P1` shows Cabin Presence Check-In (`I'm Here` / `Set Away`) |
| 13 | **Manual override left on forever** | `status_overrides.expires_at` is `NOT NULL` with mandatory `expiry_rule`; `status_service.py` ignores rows where `expires_at <= now_utc` | `200` | `P2` disables Apply button until an expiry rule (`15m`, `30m`, `1h`, `Next Class`, `EOD`) is picked |
| 14 | **Meeting running into class time** | `queue_service.py`: detects next `LECTURE`/`LAB` starting within 5 mins, returns `class_collision_warning`, auto-sets queue to `CLOSING_SOON` | `200` | `P5` displays Class Collision Warning banner + `"Notify Queue of Delay"` button |
| 15 | **Finishing current line before closing** | `users.queue_mode = 'CLOSING_SOON'` blocks `POST /api/queues/join` (`409 QUEUE_CLOSED`) while keeping existing `WAITING` rows active | `409 QUEUE_CLOSED` | `P1`/`P3` 3-way switch (`Open` / `Closing Soon` / `Closed`) lets professor finish existing line |
| 16 | **Sudden leave or cancelled blocks** | `admin_service.py` & `status_service.py`: cancelling block or marking `ON_LEAVE` cancels future slots, drains queue, creates `LEAVE_ALERT` / `SLOT_CANCELLED` notifications | `200` | `S5` highlights cancelled bookings clearly; bell feed shows instant leave alert |

### Group 4: Student Misuse, Spam & Fairness
| # | Edge Case | Exact Backend Guard | HTTP / Error | Exact Frontend Behavior |
|---|---|---|---|---|
| 17 | **Queue hoarding (Squatting)** | `queue_service.py`: counts student's rows in `('WAITING','CALLED','ON_THE_WAY','IN_MEETING')`; blocks if `>= max_active_queues_per_student` (2) | `409 QUEUE_CAP_EXCEEDED` | `S1` & `S5` show live cap badge (`1/2 Queues`); `S3` blocks 3rd join with clear notice |
| 18 | **Repeatedly letting timers expire** | `housekeeping_service.py` & `mark_no_show`: increments `consecutive_misses`; at `>= 2` sets `cooldown_until = now + 15m` | `429 COOLDOWN_ACTIVE` | `S3` & `S5` display live server-synced cooldown countdown timer |
| 19 | **Join-and-cancel notification spam** | `queue_action_logs`: counts `JOIN`/`LEAVE` for `(student_id, prof_id)` in last 5 mins; blocks if `>= 6` | `429 RATE_LIMITED` | Toast warns student they are temporarily rate-limited for this professor |
| 20 | **Fake professor accounts** | `auth_service.py`: `role == 'PROFESSOR'` defaults to `approval_status = 'PENDING'`; `require_professor` blocks unapproved tokens | `403 FACULTY_PENDING_APPROVAL` | `A3` holds applicant on Verification Pending screen until Admin approves in `AD1` |
| 21 | **Unexplained queue drops** | `reorder_queue` & `add_walkin(NEXT)` save `priority_note` on displaced entries and insert `QUEUE_REORDERED` notification | `200` | `S5` Active Queue Card displays transparent notice (`"Order updated by faculty"` / `"Walk-in added"`) |
| 22 | **Unknown visit purpose** | Pydantic schema enforces mandatory `purpose` enum (`SIGNATURE`, `DOUBT`, `PROJECT_REVIEW`, `GRADE_QUERY`, `OTHER`) | `422` if missing | `S3` & `P4` require selecting a purpose tag; `P3` lets professor filter by quick tasks (e.g., Signatures) |

### Group 5: Partial Adoption, Privacy & Reliability
| # | Edge Case | Exact Backend Guard | HTTP / Error | Exact Frontend Behavior |
|---|---|---|---|---|
| 23 | **Walk-in students without app** | `POST /api/queues/professor/me/walk-in` inserts `queue_entries` with `is_walkin = true`, `student_id = NULL` (name + purpose only) | `201` | `P4` logs walk-ins in 3 taps; `P3` shows Walk-In badge; online `waiting_count` includes walk-ins |
| 24 | **Zero-install cabin checking** | Unauthenticated `GET /api/public/cabin/{prof_id}` returns safe public status + wait count | `200` | `S10` (`/cabin/:profId`) loads instantly in any browser without sign-in; `P7` prints QR |
| 25 | **Silently dropped notifications** | `POST /api/notifications/heartbeat` tracks `last_heartbeat_at`; if stale >45s during `CALLED`, flags `is_student_reachable: false` | `200` | `P3` shows Unreachable Student Card (`Skip & Call Next`); `S9` shows Alert Delivery Health + backup toggle |
| 26 | **Corridor Wi-Fi dead zones** | Stateless REST + `server_time_utc` guarantees clean state reconstruction on reconnect | `200` | Global Connection Banner detects `navigator.onLine` drops (`Offline / Syncing`) and fires immediate re-fetch on `window` `online` event |
| 27 | **Faculty privacy & tracking risk** | `status_service.py` enforces `OFFLINE` outside `campus_hours_start..end`; public QR strips student identities & private details | `200` | `S10` shows after-hours privacy notice; `P7` exposes working-hours & visibility controls |
| 28 | **No admin backup when stuck** | `routes/admin.py` (`require_admin`): `/leave`, `/reset-queue`, `/ban`, `/unban` with full `admin_logs` audit | `200` | `AD1` & `AD2` give Dept. Admin 1-tap recovery for lost phones, sick leave, and spam bans |

---

## 3. Deterministic Demo Seed Data (`backend/seed.py`)
**CRITICAL RULE:** Use 100% fictional sample accounts—never real student identities. Running `python seed.py` MUST be idempotent (safe to run multiple times without duplicating rows).

| Demo Role Button (`A1`) | Fictional Name | Email | Password | ID / Cabin | Initial Demo State |
|---|---|---|---|---|---|
| **Demo Student** | Aarav Mehta | `student@syncspace.demo` | `demo1234` | `25CS1042` | Approved Student, 1 active queue spot with Dr. Vikram Rao, 1 booked slot with Prof. Ananya Sen |
| *(Extra Student 2)* | Riya Singh | `riya@syncspace.demo` | `demo1234` | `25CS1088` | Approved Student, waiting #1 in Dr. Vikram Rao's queue |
| *(Restricted Student)* | Kabir Verma | `restricted@syncspace.demo` | `demo1234` | `25CS1099` | Active 24-hour ban (`A4` demo) + visible in Admin Moderation (`AD2`) |
| **Demo Professor** | Dr. Vikram Rao | `prof@syncspace.demo` | `demo1234` | `AB1-312` | Approved Prof, `FREE` (Office Hours active right now for demo!), 2 waiting students + 1 Walk-In Guest |
| *(Professor 2)* | Prof. Ananya Sen | `sen@syncspace.demo` | `demo1234` | `AB1-208` | Approved Prof, `IN_CLASS` or `FREE`, 4 open Weekly Slots for double-booking demo |
| *(Professor 3)* | Dr. Rajesh Iyer | `iyer@syncspace.demo` | `demo1234` | `AB2-105` | Approved Prof, `CLOSING_SOON` mode with 1 waiting student |
| *(Professor 4)* | Prof. Meera Nair | `nair@syncspace.demo` | `demo1234` | `AB1-410` | Approved Prof, `BUSY` (30-min timed override active) |
| *(Pending Faculty)* | Dr. Arjun Kapoor | `pending.prof@syncspace.demo` | `demo1234` | `AB2-304` | `approval_status = PENDING` (visible in `A3` and Admin `AD1` Approval Queue) |
| **Demo Dept. Admin** | Sunita Kulkarni | `admin@syncspace.demo` | `demo1234` | `ADM-CSE-01` | Dept. Admin for Computer Science & Engineering (`AD1–AD3`) |

*Tip for Live Demos:* Seed Dr. Vikram Rao's office hours across a wide daytime window (e.g., `08:30–18:00` on the current weekday, plus a lecture block) so judges testing at ANY hour of the day immediately see live joinable queues and open weekly slots for the next 7 days.
