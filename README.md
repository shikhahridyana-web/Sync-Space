# SyncSpace — *Beyond the Group Chat*

### **Real-Time Faculty Availability, Smart Office-Hour Queues & Conflict-Free Scheduled Meetings**

> **Built for Dev Duel** (*Elan & nVision × Lambda, IIT Hyderabad*)\
> **Stack:** `React 18 (Vite + Tailwind + PWA)` • `FastAPI (Python)` • `Neon PostgreSQL` • `Vercel & Render`

| Resource | Live Link |
| :--- | :--- |
| 🌐 **Live Web App (Installable PWA)** | **<https://sync-space-gold.vercel.app>** |
| 📱 **Zero-Install Cabin Door QR (No Login)** | **<https://sync-space-gold.vercel.app/cabin/4>** |
| ⚙️ **Live Backend API Docs (Swagger UI)** | **<https://sync-space-dmp1.onrender.com/docs>** |
| 🎥 **2–5 Minute Demo Video** | *(Paste your YouTube or Google Drive link here)* |

> \[!WARNING\] **First-Load Cold Start (\~45–60 Seconds):** Our FastAPI backend runs on Render's free tier, which sleeps after 15 minutes of inactivity. The very first request after a break takes \~45–60 seconds to wake up. SyncSpace automatically displays a **"Waking up server..."** banner—wait for it to clear, and every action after that is instant.

---

## 1. The Problem: Why Campus Office Hours Are Broken

Every university student knows the pain: you walk 15 minutes across campus for a quick project review or form signature, only to find a **locked cabin door**—or a crowd of ten students standing in the hallway with zero idea when the professor will actually be free.

Today, campus faculty meetings run on **WhatsApp groups, scattered Google Forms, and pure guesswork**:

* **Wasted Trips & Zero Visibility:** Students have no live way to tell if a professor is in class, stuck in a meeting, on sudden leave, or free at their desk.
* **Buried Group Chat Updates:** Critical messages like *"Office hours cancelled today"* disappear under hundreds of unread chats.
* **Broken Bookings & Unfair Lines:** Google Forms cannot stop two students from booking the same time slot at the exact same second. In the hallway, walk-ins cut ahead without explanation, and one student can hog spots in three lines at once.
* **Constant Interruptions for Faculty:** Professors get knocked on during lecture prep, cannot separate a 30-second signature from a 20-minute project review, and forget to turn off manual status updates at the end of the day.
* **No Department-Level Control:** When a professor takes sudden leave, admins have no way to cancel that day's slots, clear the waiting line, and alert students before they walk over.

---

## 2. Our Solution: SyncSpace

**SyncSpace** replaces hallway chaos and group-chat guesswork with a **mobile-first Progressive Web App (PWA)** backed by a custom **FastAPI + PostgreSQL** concurrency engine.

* **Timetable-Driven Live Status:** Faculty status (`FREE`, `IN_CLASS`, `IN_MEETING`, `CLOSING_SOON`, `BUSY`, `ON_LEAVE`, `OFFLINE`) is computed automatically from their weekly schedule and campus hours (`Asia/Kolkata`).
* **Timed Manual Overrides:** Professors can override their status in 1 tap, but **must** pick an expiry rule (`30 mins`, `Until Next Class`, or `End of Day`)—so statuses never stay stuck forever.
* **Purpose-Tagged Live Queues:** Students choose a visit purpose (`Signature`, `Doubt`, `Project Review`, `Other`) and optional group size (1 ticket per project group) before joining.
* **Two-Step Call-In:** Calling the next student starts a **2-minute Accept timer**, followed by a **4-minute On-the-Way timer**, eliminating ghost no-shows.
* **Works Even With Partial Campus Adoption:** Supports **Walk-In Guests** (no student account needed) and **Zero-Install Cabin Door QR pages** (`/cabin/:profId`) that work in any phone browser with zero login.

---

## 3. Under the Hood: Real-World Edge Cases & Clever Engineering

Most campus apps break the moment real students and real Wi-Fi hit them. Every edge case below is solved **at the database and service layer**, not just hidden in the UI.

### 🔒 Concurrency, Race Conditions & Double-Taps

* **Simultaneous Weekly Slot Double-Booking (`409 SLOT_TAKEN`)**
  * *The Threat:* Two students click **Book** on the same 10:30 AM slot at the exact same millisecond.
  * *How We Engineered It:* `slot_service.py` locks the target row inside a PostgreSQL transaction using **`SELECT ... FOR UPDATE`** (`with_for_update()`), backed by a hard database-level **`UNIQUE(prof_id, slot_date, start_time)`** constraint. If a race still occurs, SQLAlchemy catches `IntegrityError` and returns a clean `409 SLOT_TAKEN` alert while refreshing the UI.
* **Self-Overlap Booking Prevention (`409 SLOT_OVERLAP`)**
  * *The Threat:* A student accidentally books Professor A and Professor B for the exact same time window.
  * *How We Engineered It:* Inside the same locked booking transaction, the backend queries the student's existing confirmed slots for overlapping `(slot_date, start_time, end_time)` ranges and blocks the conflict before committing.
* **Slow Corridor Wi-Fi Double-Taps (Idempotent Joins)**
  * *The Threat:* A student taps **Join Queue** twice on lagging corridor Wi-Fi and gets two spots in the same line.
  * *How We Engineered It:* On the frontend, our custom `useSubmitLock` hook disables action buttons while a request is in flight. On the backend, `POST /api/queues/join` checks if the student is already `WAITING` or `CALLED` for that professor and **returns the existing entry cleanly** instead of creating a duplicate.

### ⏱️ Clock Drift & Server-Side Timing Integrity

* **Untrusted Phone Clocks (`server_time_utc`)**
  * *The Threat:* A student's phone clock is 3 minutes behind, making their 2-minute Call-In countdown look wrong or letting them accept an expired turn.
  * *How We Engineered It:* **All timers run strictly on FastAPI UTC timestamps.** Every API response includes `server_time_utc`, `accept_expires_at`, and `arrival_expires_at`. On `POST /accept`, the backend checks `now_utc <= accept_expires_at` and returns **`410 TURN_EXPIRED`** if late.
* **Lazy Cleanup Sweeps (Zero Heavy Background Cron Needed)**
  * *The Threat:* Free-tier hosting doesn't give you free Celery/Redis workers, so expired call-ins or forgotten meetings could clog a queue.
  * *How We Engineered It:* Every queue read/write runs a fast, transactional **lazy sweep** that automatically expires stale `CALLED` turns, cleans up overdue overrides, and closes zombie meetings once a professor's next class starts.

### ⚖️ Multi-Queue Fairness & Anti-Abuse Guardrails

* **Max-2 Active Queues Cap (`409`) & Automatic Queue Pausing**
  * *The Threat:* One student joins 5 queues at once, or gets called by Professor A while holding up Professor B's line.
  * *How We Engineered It:* Students are capped at **2 active queues** across campus. The moment a student taps **Accept** for Professor A, `queue_service.py` atomically sets their spot in Professor B's queue to **`PAUSED`** inside the same transaction so Professor B isn't kept waiting.
* **No-Show Cooldowns & Spam Rate Limiting (`429`)**
  * *The Threat:* Students repeatedly join and leave a queue to spam notifications, or miss turns without showing up.
  * *How We Engineered It:* Marking **2 consecutive no-shows** automatically triggers a **15-minute queue cooldown** (`429`). Rapid join/leave bursts on the same professor are tracked in `queue_action_logs` and rate-limited with `429`.

### 🧑‍🏫 Real-World Professor Habits & Partial Adoption

* **Mandatory Override Expiry & `Closing Soon` Drain Mode**
  * *How We Engineered It:* `status_service.py` evaluates faculty status in a strict 5-step priority hierarchy: `Admin ON_LEAVE` → `Active Meeting` → `Non-Expired Manual Override` → `Weekly Timetable` → `After-Hours OFFLINE`. Toggling **`Closing Soon`** blocks all new joins while allowing the professor to finish the students already in line.
* **Walk-In Guests & Zero-Install Cabin Door QR**
  * *How We Engineered It:* Professors can add a student standing at the door with just a name and purpose (no user account required). Every professor also gets a public **`/cabin/:profId`** route served by an unauthenticated endpoint (`GET /api/public/cabin/{prof_id}`) that returns **only safe public fields** and auto-hides details after campus hours.
* **Corridor Wi-Fi Re-Sync & Neon Scale-to-Zero Resilience**
  * *How We Engineered It:* The frontend listens to browser `online`/`offline` events to show a reconnect banner and immediately re-syncs queue state when Wi-Fi returns. On the backend, SQLAlchemy uses `pool_pre_ping=True` and `pool_recycle=300` so Neon PostgreSQL's idle connection drops never cause `500` errors.
* **2-Step Admin Demo Reset (`POST /api/admin/reset-demo`)**
  * *How We Engineered It:* Protected by `require_admin`, this endpoint runs `TRUNCATE ... RESTART IDENTITY CASCADE` (with an automatic SQLite fallback for `pytest`) and re-seeds all 9 demo accounts, queues, slots, and timetables while preserving IDs `1–9` so the active Admin JWT stays valid immediately.

---

## 4. How to Test SyncSpace Live (5-Minute Walkthrough)

Open **<https://sync-space-gold.vercel.app>**—no signup needed.

### One-Tap Demo Logins & All 9 Seeded Accounts

Click **Demo Student**, **Demo Professor**, or **Demo Dept. Admin** on the Sign-In page, or log in manually with any of these fictional accounts (all use password **`demo1234`**):

| Role / What It Tests | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| **Student (Primary Demo)** | Aarav Mehta | `student@syncspace.demo` | `demo1234` |
| **Student 2 (2-Tab Slot Race)** | Riya Singh | `riya@syncspace.demo` | `demo1234` |
| **Restricted Student (Banned UI)** | Kabir Verma | `restricted@syncspace.demo` | `demo1234` |
| **Professor (Primary — `FREE`)** | Dr. Vikram Rao *(ID: 4)* | `prof@syncspace.demo` | `demo1234` |
| **Professor 2 (Open Slots)** | Prof. Ananya Sen *(ID: 5)* | `sen@syncspace.demo` | `demo1234` |
| **Professor 3 (`CLOSING_SOON`)** | Dr. Rajesh Iyer *(ID: 6)* | `iyer@syncspace.demo` | `demo1234` |
| **Professor 4 (`BUSY` Override)** | Prof. Meera Nair *(ID: 7)* | `nair@syncspace.demo` | `demo1234` |
| **Pending Faculty (Needs Approval)** | Dr. Arjun Kapoor *(ID: 8)* | `pending.prof@syncspace.demo` | `demo1234` |
| **Department Admin** | Sunita Kulkarni *(ID: 9)* | `admin@syncspace.demo` | `demo1234` |

### Step-by-Step Live Test Flow

Open the live link in **two windows side by side** (or **Phone + Laptop**):

* **Window A (Normal Tab / Phone):** Click **Demo Student** (Aarav Mehta).
* **Window B (Incognito Tab / Laptop):** Click **Demo Professor** (Dr. Vikram Rao).

1. **Join a Queue:** In **Window A**, open **Dr. Vikram Rao** → tap **Join Queue** → pick a purpose → confirm.
2. **Call-In & Meeting:** In **Window B**, open **Queue Monitor** → tap **Call Next**. Within 5 seconds, **Window A** shows the live Call-In alert → tap **Accept** → Window B taps **Start Meeting**, then **End Meeting**.
3. **Professor Controls:** In **Window B**, try **Add Walk-In Guest**, **Timed Manual Override** (*Busy for 30 mins*), and **Closing Soon**.
4. **Simultaneous Double-Booking (`409`):** Log in as `student@syncspace.demo` in Window A and `riya@syncspace.demo` in Window B → open **Prof. Ananya Sen's** slots → click **Book** on the same slot at the same time. One succeeds; the second gets **`409 Slot just taken`**.
5. **Zero-Install Cabin Door QR:** Open **<https://sync-space-gold.vercel.app/cabin/4>** in a logged-out incognito tab—live status loads with zero login wall.
6. **Admin & Reset Demo Data:** Log in as **Demo Dept. Admin** → approve **Dr. Arjun Kapoor**, test **Emergency Leave**, then scroll to the bottom of **Admin Overrides** and tap **Reset Demo Data → Confirm Full Reset** to restore everything cleanly.

> \[!TIP\] **Testing After 6:00 PM IST?** SyncSpace enforces after-hours privacy (`08:30–18:00 IST`), so professors automatically show **`OFFLINE`** at night. Simply log in as **Demo Professor** and set a **Timed Manual Override → Free (30 mins)** to test live queues at any hour.

---

## 5. Complete Local Setup Guide (Zero Assumptions)

### Step 5.1: Install Required Tools

1. **Git:** [git-scm.com](https://git-scm.com/downloads) (`git --version`)
2. **Python 3.11+:** [python.org](https://www.python.org/downloads/) — *Windows users: check **"Add Python to PATH"** during installation* (`python --version`).
3. **Node.js 18+ (LTS):** [nodejs.org](https://nodejs.org/) (`node --version` & `npm --version`).
4. **PostgreSQL Database (Pick Option A or B):**
   * **Option A (Easiest — Free Cloud DB):** Sign up at [neon.tech](https://neon.tech), create a project, and copy your **Pooled Connection String** (`postgresql://...?sslmode=require`).
   * **Option B (Local PostgreSQL):** Install PostgreSQL, create a database named `syncspace`, and use `postgresql://postgres:YOUR_PASSWORD@localhost:5432/syncspace`.

### Step 5.2: Clone the Repository

```bash
git clone https://github.com/shikhahridyana-web/Sync-Space.git
cd Sync-Space
```

### Step 5.3: Start the Backend (Terminal #1)

```bash
cd backend
```

* **Create & activate virtual environment:**

  * **Windows (PowerShell):**

    ```powershell
    python -m venv .venv
    .\.venv\Scripts\Activate.ps1
    ```
  * **macOS / Linux:**

    ```bash
    python3 -m venv .venv
    source .venv/bin/activate
    ```

* **Install dependencies:**

  ```bash
  pip install -r requirements.txt
  ```

* **Create `/backend/.env`** (exact filename `.env`, not `.env.txt`):

  ```env
  DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
  JWT_SECRET=my-super-secret-local-jwt-key-at-least-32-chars
  FRONTEND_URL=http://localhost:5173
  CAMPUS_TIMEZONE=Asia/Kolkata
  ```

* **Seed the database & start FastAPI:**

  ```bash
  python seed.py
  uvicorn main:app --reload --port 8000
  ```

* **Verify:** Open <http://localhost:8000/health> → `"database": "connected"`. *(Keep Terminal #1 running.)*

### Step 5.4: Start the Frontend (Terminal #2)

Open a **second terminal** inside `Sync-Space`:

```bash
cd frontend
npm install
```

* **Create `/frontend/.env`:**

  ```env
  VITE_API_URL=http://localhost:8000
  ```

* **Start Vite:**

  ```bash
  npm run dev
  ```

* **Open App:** Visit **<http://localhost:5173>**.

### Step 5.5: Run Automated Tests & Production Build

* **Backend Suite (67 automated concurrency & edge-case tests):**

  ```bash
  cd backend && pytest tests/
  ```
* **Frontend Production Build:**

  ```bash
  cd frontend && npm run build
  ```

---

## 6. Environment Variables Reference

| Layer | Variable | Required | Example Value | Critical Rule |
| :--- | :--- | :---: | :--- | :--- |
| **Backend** | `DATABASE_URL` | Yes | `postgresql://user:pass@host/db?sslmode=require` | Neon **requires** `?sslmode=require` |
| **Backend** | `JWT_SECRET` | Yes | `random-32-plus-char-secret` | Used to sign `HS256` JWT tokens |
| **Backend** | `FRONTEND_URL` | Yes | `https://sync-space-gold.vercel.app` | **NO trailing `/`** (breaks CORS) |
| **Backend** | `CAMPUS_TIMEZONE` | No | `Asia/Kolkata` | Defaults to `Asia/Kolkata` |
| **Frontend** | `VITE_API_URL` | Yes | `https://sync-space-dmp1.onrender.com` | **NO trailing `/`**; defaults to `http://localhost:8000` |

---

## 7. 🚨 Quick Fixes & Troubleshooting (If You Get Stuck)

> \[!CAUTION\] **1. Red CORS Error in Browser Console**\
> **Cause:** `FRONTEND_URL` in `/backend/.env` or Render has a trailing slash (`/`) or doesn't match your frontend origin.\
> **Fix:** Set `FRONTEND_URL=http://localhost:5173` (local) or `https://sync-space-gold.vercel.app` (prod) with **no trailing `/`**, then restart/redeploy the backend.

> \[!WARNING\] **2. Windows PowerShell Blocks `.\.venv\Scripts\Activate.ps1`**\
> **Cause:** Windows disables local script execution by default.\
> **Fix:** Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once in PowerShell, then re-run `.\.venv\Scripts\Activate.ps1`.

> \[!WARNING\] **3. Old Version or Mock Data Still Showing in Browser**\
> **Cause:** The PWA Service Worker cached an older build.\
> **Fix:** Test in an **Incognito window**, or open DevTools → **Application → Service Workers → Unregister** and hard-reload (`Ctrl + Shift + R`).

> \[!IMPORTANT\] **4. All Professors Show `OFFLINE`**\
> **Cause:** Current IST time is outside campus hours (`08:30–18:00`).\
> **Fix:** Log in as **Demo Professor** and set a **Timed Manual Override → Free (30 mins)** to open queues immediately.

> \[!NOTE\] **5. `pytest` or `uvicorn` Not Found / Neon SSL Error**
>
> * **`command not found`:** Make sure `(.venv)` is visible in your terminal prompt (re-run Step 5.3 activation).
> * **`psycopg2` SSL error:** Confirm your `DATABASE_URL` ends with `?sslmode=require`.

---

## 8. System Architecture & Codebase Blueprint

SyncSpace is engineered as a **custom, zero-BaaS full-stack platform** (no Firebase, Supabase, or Clerk). Every business rule, concurrency lock, and role check is owned and enforced directly by our FastAPI backend and PostgreSQL schema.

### End-to-End Request Flow

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    CLIENT LAYER  (Vercel • HTTPS PWA)                   │
│  React 18 + Vite + Tailwind CSS + vite-plugin-pwa                       │
│  • Role-isolated views: Student | Professor | Dept. Admin | Cabin QR    │
│  • Central API Client (src/services/api.js): Bearer JWT, 409/410/429    │
│    toast mapping, >3s cold-start banner, offline/online auto re-sync    │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │  HTTPS REST JSON (snake_case)
                                    │  Authorization: Bearer <HS256 JWT>
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                APPLICATION LAYER  (Render • Python FastAPI)             │
│                                                                         │
│   routes/   ──► Thin HTTP handlers + Pydantic validation + Role Guards  │
│      │          (require_student, require_professor, require_admin)     │
│      ▼                                                                  │
│   services/ ──► 100% of business logic, status priority engine,         │
│      │          lazy expiry sweeps, rate limits & DB transactions       │
│      ▼                                                                  │
│   models/   ──► SQLAlchemy 2.0 ORM tables, indexes & UNIQUE constraints │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │  SSL Pooled SQL (pool_pre_ping=True)
                                    │  SELECT ... FOR UPDATE Row Locks
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               DATA LAYER  (Neon • Managed PostgreSQL)                   │
│  10 Relational Tables: users, timetables, status_overrides,             │
│  queue_entries, weekly_slots, cabin_flags, queue_action_logs,           │
│  notifications, department_settings, admin_logs                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Repository Structure & Clean Layering

```text
Sync-Space/
├── GEMINI.md                  # Workspace coding standards & strict folder rules
├── README.md                  # Project documentation, testing & setup guide
├── docs/
│   ├── SCHEMA.sql             # Source-of-truth PostgreSQL schema & constraints
│   ├── API_SPEC.md            # Locked REST API contract (routes, payloads, errors)
│   ├── APP_FLOW.md            # Complete user journeys & edge-case state machines
│   └── DESIGN.md              # Aegean Tide Light/Dark visual tokens & components
├── frontend/                  # React + Vite + Tailwind + PWA (Deployed on Vercel)
│   ├── vercel.json            # SPA fallback rewrite so /cabin/:id never 404s
│   └── src/
│       ├── pages/             # auth/, student/, professor/, admin/, public/
│       ├── components/        # Modular UI cards, modals, layout & role nav bars
│       ├── context/           # AuthContext, ThemeContext, SyncContexts, Toast
│       ├── hooks/             # useSubmitLock (double-tap guard), online sync
│       └── services/          # Single central api.js matching docs/API_SPEC.md
└── backend/                   # Custom FastAPI Server (Deployed on Render)
    ├── main.py                # App entrypoint, CORS middleware, /health check
    ├── database.py            # SQLAlchemy engine (pool_pre_ping, pool_recycle)
    ├── seed.py                # Idempotent deterministic sample data generator
    ├── core/                  # config.py (env vars) & security.py (JWT/bcrypt)
    ├── routes/                # Thin HTTP endpoints (zero DB queries here)
    ├── services/              # queue_service, slot_service, status_service, admin_service
    ├── models/                # SQLAlchemy ORM models mirroring docs/SCHEMA.sql
    ├── schemas/               # Strict snake_case Pydantic request/response models
    └── tests/                 # 67 automated pytest concurrency & edge-case tests
```

> \[!TIP\] **How SyncSpace Scales 10× (University-Wide Rollout):**\
> Our clean layered separation makes scaling straightforward without rewriting business logic: replace 5-second HTTP polling with **Redis Pub/Sub + Server-Sent Events (SSE)** for sub-second push updates, add **PgBouncer** connection pooling in front of PostgreSQL, and offload lazy sweeps + push notifications to **ARQ / Celery** background workers.

---

## 9. Open-Source Tech Stack & Credits

SyncSpace is built entirely on battle-tested, open-source software:

| Category | Library / Tool | Role in SyncSpace |
| :--- | :--- | :--- |
| **Frontend UI & Routing** | **React 18**, **Vite**, **Tailwind CSS**, **React Router** | Fast SPA rendering, responsive 375px mobile layouts, and Aegean Tide Light/Dark themes |
| **PWA & Visuals** | **`vite-plugin-pwa`**, **Lucide React**, **`qrcode.react`** | Installable standalone mobile app, crisp iconography, and scannable printable Cabin Door QRs |
| **Backend API** | **FastAPI**, **Uvicorn**, **Pydantic** | High-performance async-ready REST API, automatic Swagger UI (`/docs`), and strict payload validation |
| **Database & ORM** | **PostgreSQL (Neon)**, **SQLAlchemy 2.0**, **`psycopg2-binary`** | ACID transactions, `SELECT ... FOR UPDATE` row locks, and `UNIQUE` double-booking constraints |
| **Authentication** | **`python-jose[cryptography]`**, **`passlib`**, **`bcrypt`** | Stateless `HS256` JWT signing and salted bcrypt password hashing |
| **Testing & Quality** | **`pytest`**, **HTTPX / FastAPI TestClient** | 67 automated tests covering concurrency locks, `403`/`409`/`410`/`429` edge cases, and Demo Reset |

---

## 10. Mandatory AI Tool Disclosure & Engineering Ownership

In full compliance with **Dev Duel (Elan & nVision × Lambda, IIT Hyderabad)** guidelines, we transparently disclose every AI tool used during development:

| AI Tool | Exact Role & Scope of Usage |
| :--- | :--- |
| **Google Stitch (& Stitch MCP)** | Used to design the initial mobile UI screens and extract the Aegean Tide Light/Dark color tokens and spacing rules into `docs/DESIGN.md`. |
| **Google Antigravity IDE** *(Gemini Helium & Gemini Hydrogen)* | Used for modular implementation and cross-stack contract auditing of `/frontend` and `/backend` strictly against our authored specifications (`GEMINI.md`, `docs/SCHEMA.sql`, `docs/API_SPEC.md`, `docs/APP_FLOW.md`). |
| **Google Gemini** | Used for edge-case brainstorming, architecture planning, debugging deployment issues, and drafting documentation. |

> \[!IMPORTANT\] **Human Engineering Ownership & Originality Guarantee:**
>
> * **Doc-First Architecture:** Every database table, queue state transition, concurrency lock, and API contract was designed and locked upfront by the team before code generation.
> * **Human-Readable Standards:** Every function is intentionally kept modular (<40 lines), free of obscure one-liners, and annotated with plain-English `# Why:` / `// Why:` comments above every lock, cooldown, and guard so both teammates can walk judges through any file line-by-line.
> * **100% Fictional Data:** Zero real student or faculty personal data is stored anywhere in the repository or live database.