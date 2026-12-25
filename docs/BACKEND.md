# SyncSpace — Backend Engineering Blueprint (`docs/BACKEND.md`)

> **Owner:** Person B (`feat/backend-api`)  
> **Directory Lock:** Edit ONLY `/backend/**`. Never touch `/frontend/**`.

---

## 1. Exact `/backend` Directory Tree
Keep this textbook layered structure so every file has one clear job during Round 2 code walkthroughs:

```text
backend/
├── main.py                     # FastAPI app bootstrap, CORS middleware, global error handler, router mounting, /health
├── database.py                 # SQLAlchemy 2.0 engine (pool_pre_ping=True, pool_recycle=300), SessionLocal, get_db()
├── seed.py                     # Idempotent fictional demo seed script (students, 5 profs, pending prof, admin, timetables, slots)
├── requirements.txt            # Pinned compatible dependencies
├── .env.example                # DATABASE_URL, JWT_SECRET, FRONTEND_URL, CAMPUS_TIMEZONE
├── core/
│   ├── config.py               # Loads env vars safely with sensible local defaults
│   ├── security.py             # bcrypt password hashing, JWT create/decode, FastAPI role deps (require_student/professor/admin)
│   └── errors.py               # Custom SyncSpaceError(status_code, code, message, details) + FastAPI exception handler
├── models/
│   ├── __init__.py             # Exports Base and all ORM models
│   ├── user.py                 # User model (matches SCHEMA.sql table 1)
│   ├── schedule.py             # Timetable, StatusOverride, WeeklySlot models
│   ├── queue.py                # QueueEntry, CabinFlag, QueueActionLog models
│   └── system.py               # Notification, DepartmentSettings, AdminLog models
├── schemas/
│   ├── auth.py                 # Pydantic v2 request/response models for /api/auth/*
│   ├── faculty.py              # Faculty card, schedule, override, queue-mode schemas
│   ├── queue.py                # Join, walk-in, reorder, active queue response schemas
│   ├── slot.py                 # Weekly slot list & booking schemas
│   └── admin.py                # Admin leave, reset, bulk timetable, ban, settings schemas
├── services/
│   ├── housekeeping_service.py # Lazy-sweep engine (expires old overrides, 2m call-ins, 4m arrivals, zombie meetings)
│   ├── auth_service.py         # Registration, login, demo-login, profile/preference updates
│   ├── status_service.py       # compute_faculty_status() priority engine + timed overrides + public cabin QR builder
│   ├── queue_service.py        # Transactional queue state machine (SELECT FOR UPDATE locks, cap, auto-pause, anti-spam)
│   ├── slot_service.py         # Atomic slot booking (SELECT FOR UPDATE + IntegrityError -> 409) + self-overlap check
│   └── admin_service.py        # Faculty approval, emergency leave, stuck queue reset, bulk timetable validator, bans
├── routes/
│   ├── auth.py                 # /api/auth/*
│   ├── faculty.py              # /api/faculty/* & /api/public/cabin/{prof_id}
│   ├── queues.py               # /api/queues/*
│   ├── slots.py                # /api/slots/*
│   ├── notifications.py        # /api/notifications/*
│   └── admin.py                # /api/admin/*
└── tests/
    └── test_edge_cases.py      # Pytest verification suite covering 409 double-book, idempotency, 410 expiry, 429 spam, auto-pause
```

---

## 2. Exact `requirements.txt`
```text
fastapi>=0.115.0,<1.0.0
uvicorn[standard]>=0.32.0,<1.0.0
sqlalchemy>=2.0.35,<3.0.0
psycopg2-binary>=2.9.9,<3.0.0
pydantic[email]>=2.9.0,<3.0.0
python-jose[cryptography]>=3.3.0,<4.0.0
passlib[bcrypt]>=1.7.4,<2.0.0
bcrypt==4.0.1
python-dotenv>=1.0.1,<2.0.0
pytest>=8.3.0,<9.0.0
httpx>=0.27.0,<1.0.0
```
*(Pinning `bcrypt==4.0.1` avoids the classic `passlib` + `bcrypt 4.1+` `__about__` crash on Render!)*

---

## 3. Database Resilience (Neon Free PostgreSQL)
In `backend/database.py`:
- Accept `DATABASE_URL` from env. If it starts with `postgres://`, normalize to `postgresql://` for SQLAlchemy 2.0.
- Always configure:
  ```python
  engine = create_engine(
      DATABASE_URL,
      pool_pre_ping=True,    # Automatically tests dropped connections after Neon scales to zero
      pool_recycle=300,      # Recycles idle connections every 5 minutes to prevent SSL EOF errors
      pool_size=5,
      max_overflow=5,
  )
  ```
- Create tables cleanly on startup (`Base.metadata.create_all(bind=engine)`) AND run the partial unique index DDL `CREATE UNIQUE INDEX IF NOT EXISTS uq_active_student_prof_queue ...` so fresh Neon databases initialize automatically.

---

## 4. Lazy Housekeeping Engine (Zero Paid Background Workers Needed)
Render Free Tier spins down after 15 minutes and does not include a free background worker. Therefore, `services/housekeeping_service.py` implements `run_lazy_housekeeping(db, prof_id=None)` called at the start of every faculty/queue read or write:
1. **Expire Timed Overrides:** Any `status_overrides` with `is_active = True` and `expires_at <= now_utc` is marked `is_active = False`.
2. **Expire Timed-Out Call-Ins:** Any `queue_entries` with `status == 'CALLED'` and `accept_expires_at < now_utc` transitions to `NO_SHOW`, increments the student's `consecutive_misses`, and if `>= 2` sets `cooldown_until = now_utc + 15 mins`.
3. **Auto-Close Zombie Meetings:** Any `IN_MEETING` entry whose professor has a `LECTURE`/`LAB` block that has already started (or past `campus_hours_end`) transitions to `COMPLETED` with a `ZOMBIE_NUDGE` notification logged.
4. **Commit Cleanly:** Runs fast (indexed queries, <10ms) and guarantees timers NEVER get stuck even after server restarts.

---

## 5. Exact Faculty Status Priority Order (`services/status_service.py`)
`compute_faculty_status(db, professor, now_utc)` MUST evaluate in this strict top-to-bottom order:
1. **Active `ON_LEAVE` Override** (`expires_at > now_utc`) -> `live_status = "ON_LEAVE"`
2. **Active `IN_MEETING` Queue Entry** -> `live_status = "IN_MEETING"`
3. **Active Manual Override** (`FREE`, `BUSY`, `AWAY` with `expires_at > now_utc`) -> map `AWAY` to `"BUSY"` (with subtitle `"Away until HH:MM"`), or return `"FREE"` / `"BUSY"`
4. **Outside Campus Hours** (using `CAMPUS_TIMEZONE = "Asia/Kolkata"` local time vs `campus_hours_start..end`) -> `live_status = "OFFLINE"` (Privacy rule)
5. **Active Timetable Block** (`LECTURE` or `LAB` where `is_cancelled == False`) -> `live_status = "IN_CLASS"`
6. **Professor Queue Mode == `CLOSING_SOON`** -> `live_status = "CLOSING_SOON"`
7. **Active `OFFICE_HOURS` Block (or Queue Mode == `OPEN` during campus hours)** -> `live_status = "FREE"`
8. **Fallback** -> `live_status = "OFFLINE"`

---

## 6. Render Free Tier Deployment Config
- **Service Type:** Web Service connected to GitHub repo `syncspace`
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:**
  - `DATABASE_URL` = Neon pooled URI (`postgresql://...?sslmode=require`)
  - `JWT_SECRET` = 32+ char random string
  - `FRONTEND_URL` = exact Vercel URL with **NO trailing slash** (e.g., `https://syncspace.vercel.app`)
  - `CAMPUS_TIMEZONE` = `Asia/Kolkata`

---

## 7. Round 2 Judge Q&A Technical Defense Notes
- **Why PostgreSQL + `SELECT FOR UPDATE`?** Double-booking and queue reordering are classic concurrent write hazards. Row-level locking serializes simultaneous slot grabs while the `UNIQUE(prof_id, slot_date, start_time)` constraint guarantees database-level correctness even across multiple API workers.
- **Why Lazy Housekeeping instead of cron?** On free single-instance hosting, lazy sweeping inside transactional reads/writes guarantees deterministic UTC expiry with zero extra infrastructure.
- **What breaks first at 10× users (~5,000 concurrent students)?**
  1. **5-second HTTP polling** saturates FastAPI workers & DB reads -> **Fix:** Replace polling with **Server-Sent Events (SSE)** backed by **Redis Pub/Sub**.
  2. **PostgreSQL connection limits** -> **Fix:** Place **PgBouncer** transaction pooling in front of Postgres and move read-heavy faculty status cards to short-TTL Redis cache.
  3. **Lazy sweeping on read** adds write contention -> **Fix:** Offload expiry sweeps and Web Push delivery to dedicated **ARQ / Celery** background workers.
