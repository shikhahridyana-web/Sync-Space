# SyncSpace — Real-Time Faculty Availability, Smart Office-Hour Queues & Scheduled Meetings

> **Dev Duel Hackathon (Elan & nVision × Lambda, IIT Hyderabad)**  
> **Theme:** *Beyond the Group Chat — Replacing Campus Workflows Running on WhatsApp Groups & Google Forms*

- **Live Deployed App (PWA):** `https://<your-vercel-app>.vercel.app`
- **Public Cabin Door QR Demo (No Login):** `https://<your-vercel-app>.vercel.app/cabin/<prof-id>`
- **Backend API Docs (Swagger UI):** `https://<your-render-service>.onrender.com/docs`
- **Demo Video (2–5 min):** `<paste-youtube-or-drive-link>`

---

## 1. The Campus Problem & Why Current Tools Fail
Meeting professors on campus for project reviews, doubts, or form signatures still runs on **WhatsApp messages, scattered Google Forms, and standing outside closed cabin doors**:
- **Students** walk across campus only to find a professor in class, on leave, or surrounded by a crowd. WhatsApp rarely gives timely replies, and Google Forms cannot show live wait times or handle sudden schedule changes.
- **Professors** suffer constant door knocks during lecture prep or urgent calls, cannot distinguish a 30-second signature from a 20-minute review, and struggle to manage hallways fairly.
- **Why SyncSpace Is Worth Switching To:** SyncSpace syncs faculty status automatically with their semester timetable, replaces hallway crowds with a fair purpose-tagged digital queue and conflict-free weekly slot booking, and still works under **partial campus adoption** via Walk-In Guest logging and Zero-Install Cabin Door QR codes.

---

## 2. Quick Judge Access (One-Tap Demo Logins)
Open the live link above and use the **One-Tap Demo Login** buttons on the sign-in screen (all data is 100% fictional sample data):
| Role | Email | Password | What to Test |
|---|---|---|---|
| **Student** | `student@syncspace.demo` | `demo1234` | Live faculty status, Join Queue with group tag, Call-In countdown, Weekly Slot booking |
| **Professor** | `prof@syncspace.demo` | `demo1234` | Timed Manual Override, Queue Monitor, Call Next, No-Show, Reorder, Walk-In Guest, Closing Soon, Door QR |
| **Dept. Admin** | `admin@syncspace.demo` | `demo1234` | Approve pending faculty, Mark sudden On Leave, Reset stuck queue, Bulk timetables, Student moderation |

---

## 3. System Architecture & Tech Stack
- **Frontend:** React 18 + Vite + Tailwind CSS + `vite-plugin-pwa` (Installable Mobile PWA) — hosted on **Vercel**
- **Backend:** Custom Python **FastAPI** REST API (strictly no BaaS like Firebase/Supabase) with layered `routes/ -> services/ -> models/ -> schemas/` architecture — hosted on **Render**
- **Database:** **Neon** Managed PostgreSQL with `SELECT ... FOR UPDATE` row locking and database-level `UNIQUE` constraints

---

## 4. Messy Real-World Edge Cases Handled
- **Concurrency & Double-Booking:** `SELECT ... FOR UPDATE` row locking + `UNIQUE(prof_id, slot_date, start_time)` constraint (`409 SLOT_TAKEN`), self-overlap detection (`409 SLOT_OVERLAP`), and partial unique index for idempotent slow-Wi-Fi double-taps.
- **Real-World Timing:** All countdowns (2-min Call-In Accept, 4-min Arrival Window, Timed Override expiry) run strictly on server UTC timestamps (`410 TURN_EXPIRED` / `410 PROFESSOR_WENT_BUSY`).
- **Professor Habits:** Mandatory override expiry rules, `Closing Soon` queue draining, 25-min zombie-session nudge & automatic next-class close, and `Cabin Empty?` presence check-ins.
- **Fairness & Anti-Abuse:** Max 2 simultaneous queues per student, automatic pause of Queue B when accepting Professor A, 15-min cooldown after 2 consecutive missed turns (`429`), join/cancel spam rate limiting (`429`), transparent reorder reason labels, and mandatory faculty approval.
- **Partial Adoption & Privacy:** Walk-In Guest entry (no student account needed), Zero-Install Cabin Door QR page (`/cabin/:profId`), corridor Wi-Fi reconnect sync, unreachable student heartbeat flagging, after-hours privacy auto-offline, and full Dept. Admin emergency overrides.

---

## 5. Local Setup Instructions

### Backend (`/backend`)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Fill DATABASE_URL (PostgreSQL), JWT_SECRET, FRONTEND_URL=http://localhost:5173
python seed.py
uvicorn main:app --reload --port 8000
```

### Frontend (`/frontend`)
```bash
cd frontend
npm install
cp .env.example .env   # Set VITE_API_URL=http://localhost:8000
npm run dev
```

---

## 6. Open-Source Libraries & AI Tool Disclosure (Mandatory)
- **Open-Source Credits:** React, Vite, Tailwind CSS, React Router, Lucide React, `qrcode.react`, `vite-plugin-pwa`, FastAPI, Uvicorn, SQLAlchemy, Psycopg2, Pydantic, Python-JOSE, Passlib/Bcrypt.
- **AI Coding Assistants Disclosed:**
  - **Google Stitch:** Used for designing the initial mobile UI screens and Aegean Tide light/dark visual tokens.
  - **Google Antigravity IDE (Gemini Helium & Gemini Hydrogen):** Used for modular implementation of the React PWA frontend and FastAPI backend from our authored engineering specifications (`GEMINI.md`, `docs/SCHEMA.sql`, `docs/API_SPEC.md`, `docs/APP_FLOW.md`).
  - **Gemini:** Used for edge-case analysis, architecture documentation, and prompt planning.
  - *All generated code was reviewed, verified end-to-end, and is fully understood by every team member for Round 2 technical walkthroughs.*
