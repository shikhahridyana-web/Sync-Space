-- =============================================================================
-- SyncSpace — PostgreSQL 15+ Database Schema (Neon Managed PostgreSQL)
-- Source of Truth for /backend/models/ and seed.py
-- Convention: ALL identifiers use strict snake_case. ALL timestamps are UTC.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. USERS (Students, Professors, Department Admins)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                      SERIAL PRIMARY KEY,
    full_name               VARCHAR(120) NOT NULL,
    email                   VARCHAR(180) NOT NULL UNIQUE,
    password_hash           VARCHAR(255) NOT NULL,
    role                    VARCHAR(20)  NOT NULL CHECK (role IN ('STUDENT', 'PROFESSOR', 'ADMIN')),
    department              VARCHAR(80)  NOT NULL DEFAULT 'Computer Science & Engineering',
    roll_or_faculty_id      VARCHAR(50)  NOT NULL,
    academic_year           VARCHAR(30),                    -- Students only (e.g., '2nd Year')
    designation             VARCHAR(80),                    -- Professors/Admins (e.g., 'Associate Professor')
    cabin_number            VARCHAR(40),                    -- Professors only (e.g., 'AB1-312')
    avatar_initials         VARCHAR(4),
    profile_completed       BOOLEAN      NOT NULL DEFAULT TRUE,

    -- Anti-Impersonation: Faculty accounts stay PENDING until Dept. Admin approves
    approval_status         VARCHAR(20)  NOT NULL DEFAULT 'APPROVED'
                            CHECK (approval_status IN ('APPROVED', 'PENDING', 'REJECTED')),

    -- Abuse & Fairness Guardrails (Students)
    consecutive_misses      INTEGER      NOT NULL DEFAULT 0,
    cooldown_until          TIMESTAMPTZ,                    -- Auto 15-min cooldown after 2 consecutive misses
    banned_until            TIMESTAMPTZ,                    -- Admin temporary restriction
    ban_reason              TEXT,

    -- Faculty Live Controls & Privacy Settings (Professors)
    queue_mode              VARCHAR(20)  NOT NULL DEFAULT 'OPEN'
                            CHECK (queue_mode IN ('OPEN', 'CLOSING_SOON', 'CLOSED')),
    campus_hours_start      TIME         NOT NULL DEFAULT '08:30:00',
    campus_hours_end        TIME         NOT NULL DEFAULT '18:00:00',
    campus_only_visibility  BOOLEAN      NOT NULL DEFAULT TRUE,
    door_qr_detail_level    VARCHAR(20)  NOT NULL DEFAULT 'STANDARD'
                            CHECK (door_qr_detail_level IN ('MINIMAL', 'STANDARD')),
    accept_window_sec       INTEGER      NOT NULL DEFAULT 120,  -- 2 minutes to accept call-in
    arrival_window_sec      INTEGER      NOT NULL DEFAULT 240,  -- 4 minutes walk-over grace window
    zombie_nudge_mins       INTEGER      NOT NULL DEFAULT 25,   -- Prompt if meeting exceeds 25 mins

    -- User Preferences (All Roles)
    push_enabled            BOOLEAN      NOT NULL DEFAULT TRUE,
    backup_alerts_enabled   BOOLEAN      NOT NULL DEFAULT TRUE,
    theme_preference        VARCHAR(10)  NOT NULL DEFAULT 'light'
                            CHECK (theme_preference IN ('light', 'dark')),
    last_heartbeat_at       TIMESTAMPTZ,                    -- Used to detect unreachable/offline phones
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role_dept ON users (role, department);
CREATE INDEX IF NOT EXISTS idx_users_approval ON users (role, approval_status);

-- -----------------------------------------------------------------------------
-- 2. TIMETABLES (Weekly Recurring Lectures, Labs & Office Hours)
-- day_of_week: 0 = Monday ... 6 = Sunday (matches Python datetime.weekday())
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS timetables (
    id                      SERIAL PRIMARY KEY,
    prof_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week             SMALLINT     NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    start_time              TIME         NOT NULL,
    end_time                TIME         NOT NULL,
    block_type              VARCHAR(20)  NOT NULL CHECK (block_type IN ('LECTURE', 'LAB', 'OFFICE_HOURS')),
    title                   VARCHAR(120) NOT NULL,
    room                    VARCHAR(60)  NOT NULL,
    is_cancelled            BOOLEAN      NOT NULL DEFAULT FALSE,
    cancel_reason           TEXT,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_timetables_prof_day ON timetables (prof_id, day_of_week);

-- -----------------------------------------------------------------------------
-- 3. STATUS_OVERRIDES (Timed Faculty Overrides & Admin Emergency Leave)
-- Mandatory expires_at prevents manual statuses from getting stuck forever.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS status_overrides (
    id                      SERIAL PRIMARY KEY,
    prof_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status                  VARCHAR(20)  NOT NULL CHECK (status IN ('FREE', 'BUSY', 'AWAY', 'ON_LEAVE')),
    expiry_rule             VARCHAR(25)  NOT NULL CHECK (
                                expiry_rule IN ('15_MINS', '30_MINS', '1_HOUR', 'UNTIL_NEXT_CLASS', 'END_OF_DAY', 'CUSTOM')
                            ),
    reason                  TEXT,
    set_by_user_id          INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    set_by_role             VARCHAR(20)  NOT NULL CHECK (set_by_role IN ('PROFESSOR', 'ADMIN')),
    is_active               BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at              TIMESTAMPTZ  NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_status_overrides_active ON status_overrides (prof_id, is_active, expires_at);

-- -----------------------------------------------------------------------------
-- 4. QUEUE_ENTRIES (Live Digital Queue + Walk-In Guests)
-- Strict State Machine:
--   WAITING -> CALLED -> ON_THE_WAY -> IN_MEETING -> COMPLETED
--   Branch exits: PAUSED (auto-paused when accepted elsewhere), NO_SHOW,
--                 CANCELLED, UNREACHABLE
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS queue_entries (
    id                      SERIAL PRIMARY KEY,
    prof_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id              INTEGER      REFERENCES users(id) ON DELETE CASCADE, -- NULL for Walk-In Guests
    is_walkin               BOOLEAN      NOT NULL DEFAULT FALSE,
    walkin_name             VARCHAR(120),
    walkin_roll             VARCHAR(50),
    purpose                 VARCHAR(30)  NOT NULL CHECK (
                                purpose IN ('SIGNATURE', 'DOUBT', 'PROJECT_REVIEW', 'GRADE_QUERY', 'OTHER')
                            ),
    purpose_note            VARCHAR(240),
    group_size              SMALLINT     NOT NULL DEFAULT 1 CHECK (group_size BETWEEN 1 AND 8),
    teammates_json          TEXT         NOT NULL DEFAULT '[]', -- JSON array of teammate names/IDs
    status                  VARCHAR(20)  NOT NULL DEFAULT 'WAITING' CHECK (
                                status IN (
                                    'WAITING', 'CALLED', 'ON_THE_WAY', 'IN_MEETING',
                                    'PAUSED', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'UNREACHABLE'
                                )
                            ),
    position                INTEGER      NOT NULL DEFAULT 1,
    priority_note           VARCHAR(160),                       -- e.g., 'Priority updated by faculty' / 'Walk-in added'
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    called_at               TIMESTAMPTZ,
    accept_expires_at       TIMESTAMPTZ,
    accepted_at             TIMESTAMPTZ,
    arrival_expires_at      TIMESTAMPTZ,
    meeting_started_at      TIMESTAMPTZ,
    completed_at            TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_queue_prof_status_pos ON queue_entries (prof_id, status, position);
CREATE INDEX IF NOT EXISTS idx_queue_student_status  ON queue_entries (student_id, status);

-- Database-level idempotency lock: one student cannot hold two active spots in the same professor's queue
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_student_prof_queue
    ON queue_entries (prof_id, student_id)
    WHERE student_id IS NOT NULL
      AND status IN ('WAITING', 'CALLED', 'ON_THE_WAY', 'IN_MEETING', 'PAUSED');

-- -----------------------------------------------------------------------------
-- 5. WEEKLY_SLOTS (Scheduled Future Office-Hour Appointments)
-- UNIQUE(prof_id, slot_date, start_time) guarantees atomic zero double-booking.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weekly_slots (
    id                      SERIAL PRIMARY KEY,
    prof_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot_date               DATE         NOT NULL,
    start_time              TIME         NOT NULL,
    end_time                TIME         NOT NULL,
    status                  VARCHAR(30)  NOT NULL DEFAULT 'OPEN' CHECK (
                                status IN ('OPEN', 'BOOKED', 'CANCELLED_BY_FACULTY', 'CANCELLED_BY_STUDENT')
                            ),
    booked_by_student_id    INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    purpose                 VARCHAR(30)  CHECK (
                                purpose IS NULL OR purpose IN ('SIGNATURE', 'DOUBT', 'PROJECT_REVIEW', 'GRADE_QUERY', 'OTHER')
                            ),
    purpose_note            VARCHAR(240),
    group_size              SMALLINT     NOT NULL DEFAULT 1 CHECK (group_size BETWEEN 1 AND 8),
    teammates_json          TEXT         NOT NULL DEFAULT '[]',
    cancel_reason           TEXT,
    booked_at               TIMESTAMPTZ,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_weekly_slots_prof_time UNIQUE (prof_id, slot_date, start_time),
    CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_slots_prof_date ON weekly_slots (prof_id, slot_date);
CREATE INDEX IF NOT EXISTS idx_slots_student   ON weekly_slots (booked_by_student_id, slot_date);

-- -----------------------------------------------------------------------------
-- 6. CABIN_FLAGS ("Cabin Empty?" Presence Verification Reports)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cabin_flags (
    id                      SERIAL PRIMARY KEY,
    prof_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id              INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    resolved_at             TIMESTAMPTZ,
    resolution              VARCHAR(20)  CHECK (resolution IS NULL OR resolution IN ('CONFIRMED_HERE', 'SET_AWAY'))
);

CREATE INDEX IF NOT EXISTS idx_cabin_flags_prof_open ON cabin_flags (prof_id, resolved_at);

-- -----------------------------------------------------------------------------
-- 7. QUEUE_ACTION_LOGS (Join/Cancel Notification Spam Rate Limiter)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS queue_action_logs (
    id                      SERIAL PRIMARY KEY,
    student_id              INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prof_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action                  VARCHAR(15)  NOT NULL CHECK (action IN ('JOIN', 'LEAVE')),
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_queue_logs_rate ON queue_action_logs (student_id, prof_id, created_at);

-- -----------------------------------------------------------------------------
-- 8. NOTIFICATIONS (Bell Feed, Urgent Call-Ins, Sudden Leave, Unreachable Logs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
    id                      SERIAL PRIMARY KEY,
    user_id                 INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notif_type              VARCHAR(35)  NOT NULL CHECK (
                                notif_type IN (
                                    'CALL_IN', 'CALL_CANCELLED', 'QUEUE_REORDERED', 'QUEUE_DELAY',
                                    'SLOT_CANCELLED', 'LEAVE_ALERT', 'ZOMBIE_NUDGE', 'CLASS_COLLISION',
                                    'CABIN_CHECKIN', 'ACCOUNT_RESTRICTION', 'GENERAL'
                                )
                            ),
    title                   VARCHAR(140) NOT NULL,
    body                    TEXT         NOT NULL,
    payload_json            TEXT         NOT NULL DEFAULT '{}',
    is_read                 BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. DEPARTMENT_SETTINGS (Configurable Defaults for Admin AD3)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS department_settings (
    id                              SERIAL PRIMARY KEY,
    department                      VARCHAR(80) NOT NULL UNIQUE,
    default_hours_start             TIME        NOT NULL DEFAULT '08:30:00',
    default_hours_end               TIME        NOT NULL DEFAULT '18:00:00',
    max_active_queues_per_student   INTEGER     NOT NULL DEFAULT 2,
    missed_turn_cooldown_mins       INTEGER     NOT NULL DEFAULT 15,
    spam_window_mins                INTEGER     NOT NULL DEFAULT 5,
    spam_max_actions                INTEGER     NOT NULL DEFAULT 6,
    override_audit_alerts           BOOLEAN     NOT NULL DEFAULT TRUE,
    updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 10. ADMIN_LOGS (Audit Trail of Faculty Approvals, Leaves, Resets & Bans)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_logs (
    id                      SERIAL PRIMARY KEY,
    admin_id                INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    action_type             VARCHAR(40)  NOT NULL,
    target_user_id          INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    details                 TEXT         NOT NULL,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_logs (created_at DESC);
