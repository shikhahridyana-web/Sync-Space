# SyncSpace — Google Antigravity Workspace Rules (`GEMINI.md`)

> **Always-On Contract:** This file is loaded automatically by Google Antigravity IDE on every turn for both teammates. Every rule below is mandatory. Never improvise or deviate from `/docs/` contracts.

---

## 1. Project Identity & Hackathon Constraints (Dev Duel — IIT Hyderabad)
- **Product:** **SyncSpace** — Real-Time Faculty Availability, Smart Office-Hour Queues & Scheduled Meeting Platform replacing campus WhatsApp groups and Google Forms.
- **Architecture:** Custom monorepo with:
  - `/frontend` — **React (Vite) + Tailwind CSS + PWA (`vite-plugin-pwa`)**, deployed free on **Vercel**.
  - `/backend` — **Python FastAPI + SQLAlchemy 2.0 + Neon PostgreSQL**, deployed free on **Render**.
- **Hard Disqualification Guardrails:**
  - **NO Backend-as-a-Service (BaaS):** Never introduce Firebase, Supabase, Appwrite, or Clerk. All auth, database access, and real-time logic MUST live in `/backend`.
  - **NO Real Personal Data:** Seed and test ONLY with fictional demo students, professors, and admins.
  - **Explainability Mandate:** Round 2 judges will pick random files and ask EITHER teammate to explain every line. Code MUST look cleanly human-written, modular, and self-documenting.

---

## 2. Strict Parallel Ownership & Folder Isolation
Two teammates build simultaneously on separate Git branches. **NEVER cross directory boundaries:**

| Role | Git Branch | Allowed Write Scope | Forbidden Scope |
|---|---|---|---|
| **Person A (Frontend)** | `feat/frontend-ui` | `/frontend/**`, `docs/DESIGN.md` | NEVER create, edit, or delete files inside `/backend/**` |
| **Person B (Backend)** | `feat/backend-api` | `/backend/**` | NEVER create, edit, or delete files inside `/frontend/**` |
| **Shared Contracts** | `main` (frozen during Phase 1) | `GEMINI.md`, `docs/PRD.md`, `docs/SCHEMA.sql`, `docs/API_SPEC.md`, `docs/APP_FLOW.md`, `docs/FRONTEND.md`, `docs/BACKEND.md` | NEVER silently edit contract files without explicit user approval |

If a prompt asks you to work on Frontend, refuse to touch `/backend`. If a prompt asks you to work on Backend, refuse to touch `/frontend`.

---

## 3. Model Operating Protocol (Gemini Helium `xhigh` & Gemini Hydrogen `xhigh`)
Because this project runs on **Gemini Helium Extra High (`xhigh`)** and **Gemini Hydrogen Extra High (`xhigh`)** without a separate frontier orchestrator, the `/docs/` specifications act as the locked Architect Plan. Follow this exact anti-hallucination workflow on EVERY task:

1. **Model Role Assignment:**
   - **Gemini Helium (`xhigh`):** Primary implementation agent for multi-file features, Stitch-to-React translation, FastAPI transactional services, and parallel `/swarm` subagents.
   - **Gemini Hydrogen (`xhigh`):** Secondary agent for contract compliance audits (diffing code vs `docs/API_SPEC.md`), writing unit/API verification tests, refactoring overly long functions, and polishing Round 2 comments.
2. **Explore -> Plan -> Execute -> Verify -> Compact:**
   - **Never jump straight into multi-file edits.** Read the referenced `@docs/*.md` files first and present a short file-by-file plan (`/plan`) listing exact files to create/edit and exact `API_SPEC.md` endpoints touched.
   - **Execute cleanly** in small, vertical slices (1 flow or 1 backend service slice per turn).
   - **Verify automatically** before finishing every turn:
     - Frontend: run `cd frontend && npm run build` and check browser console/mobile 375px layout.
     - Backend: run `cd backend && pytest` (or `python -m py_compile` + `uvicorn` `/health` & endpoint curl tests).
   - **Compact between milestones:** After every verified Git commit, instruct the user to run `/compact` so stale scratch context never triggers hallucinations in the next slice.
3. **Zero-Guessing Policy:**
   - If a route, JSON key, enum value, or DB column is not listed in `docs/API_SPEC.md` or `docs/SCHEMA.sql`, **STOP and ask the user**—never invent a new field name.

---

## 4. Non-Negotiable Wiring & Data Contracts
1. **Strict `snake_case` Everywhere:**
   - Every PostgreSQL column, FastAPI Pydantic field, and JSON request/response payload uses `snake_case` verbatim (e.g., `prof_id`, `waiting_count`, `accept_expires_at`, `server_time_utc`).
   - React `src/services/api.js` MUST consume and send these exact `snake_case` keys—never rename keys mid-layer.
2. **Single Source of Time (Server UTC Only):**
   - Backend stores and returns all timestamps in **ISO-8601 UTC** ending in `Z` (e.g., `2026-12-29T09:30:00Z`) and includes `server_time_utc` in live payloads.
   - Frontend computes `serverOffsetMs = Date.parse(server_time_utc) - Date.now()` and drives every countdown from `Date.now() + serverOffsetMs`. Never rely on raw device clock for expiry checks.
3. **Standard Error Envelope:**
   - Every non-2xx API error MUST return:
     ```json
     { "code": "MACHINE_READABLE_CODE", "message": "Clear plain-English message for toast UI", "details": {} }
     ```
   - Required HTTP status semantics: `400` Bad Request, `401` Unauthenticated, `403` Role/Approval/Ban Forbidden, `404` Not Found, `409` Concurrency/Booking/Cap Conflict, `410` Turn/Countdown Expired or Prof Went Busy, `422` Validation Error, `429` Spam Rate Limit or Missed-Turn Cooldown.

---

## 5. Human-Readable, Judge-Explainable Code Standards
Write every file as if a calm, senior software engineer hand-crafted it for a live code review:
- **Layered Architecture Only:**
  - Backend: `routes/` (HTTP parsing & auth deps ONLY) -> `services/` (ALL business rules, DB locks, state transitions) -> `models/` (SQLAlchemy ORM) -> `schemas/` (Pydantic I/O). Never put database queries or business logic directly inside route handlers.
  - Frontend: `pages/` (screen composition) -> `components/` (reusable UI) -> `context/` (Auth, Theme, Toast, Sync) -> `services/api.js` (ALL HTTP calls + mock toggle). Never call `fetch()` directly inside page components.
- **Clarity Over Cleverness:**
  - Use explicit, descriptive variable and function names (`lock_and_book_weekly_slot`, `apply_missed_turn_cooldown`, `pause_other_active_queues`).
  - Keep functions focused and under ~40 lines; break complex flows into named helper functions.
  - Avoid dense nested ternaries, cryptic regex one-liners, metaprogramming, or unnecessary third-party abstractions.
- **Mandatory "Why" Comments for Round 2 Q&A:**
  - Place a concise 1–2 line plain-English comment directly above every:
    - PostgreSQL row lock (`with_for_update()`),
    - Unique constraint / `IntegrityError` catch,
    - Idempotency / double-tap check,
    - Rate-limiter / cooldown / queue-cap guardrail,
    - Lazy expiration / zombie-session sweep,
    - Wi-Fi reconnect / server-clock sync hook.
  - Explain **WHY** the guard exists (e.g., `# Row-level lock prevents two students from booking the exact same slot simultaneously`).

---

## 6. Security, Privacy & Git Discipline
- Never commit `.env`, `.venv/`, `node_modules/`, `dist/`, or hardcoded secrets. Always maintain `.env.example`.
- Use parameterized SQLAlchemy ORM queries only; hash passwords with `bcrypt`; sign JWTs with `HS256` from `JWT_SECRET`.
- Public endpoint `GET /api/public/cabin/{prof_id}` MUST never leak student names, roll numbers, emails, or off-hours faculty presence.
- Commit cleanly after every single vertical slice using conventional commits (`feat(backend): ...`, `feat(frontend): ...`, `fix(...): ...`) so Git history shows authentic, incremental engineering.
