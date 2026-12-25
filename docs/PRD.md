# SyncSpace — Product Requirements & Hackathon Specification (`docs/PRD.md`)

## 1. Competition Context (Dev Duel — Elan & nVision × Lambda, IIT Hyderabad)
- **Theme:** *Beyond the Group Chat: replacing campus workflows that run on WhatsApp groups and Google Forms.*
- **Evaluation Rubric (100 Points):**
  - Problem & Workflow Understanding: **20 pts** (real pain, why current tools fail, why users switch)
  - Technical Execution: **30 pts** (deployed working app, structured backend + data model, end-to-end flow)
  - Handling the Messy Parts (Edge Cases): **20 pts** (double bookings, race conditions, spam/abuse, partial adoption, admin overrides, dropped notifications)
  - Usability: **15 pts** (mobile-friendly, non-technical student can use without instructions)
  - Presentation & Technical Q&A: **15 pts** (2–5 min demo video, Round 2 live code walkthrough & 10× scaling Q&A)
- **Mandatory Submission Deliverables:**
  1. Public GitHub repository created **after** problem statement release with authentic incremental commit history (no 1–2 giant dumps).
  2. Live deployed HTTPS URL accessible immediately to judges (with one-tap Demo Logins for all 3 roles).
  3. 2–5 minute demo video showing end-to-end flow + handled edge cases.
  4. `README.md` covering problem, architecture, tech stack, setup instructions, open-source credits, and **explicit AI disclosure** (Google Stitch, Google Antigravity IDE, Gemini).
  5. **Sample data only** — zero real student personal information.

---

## 2. The Campus Problem & Why SyncSpace Wins
- **Current Broken Workflow:** Students walk across campus to knock on closed cabin doors, spam *"Sir are you free?"* in WhatsApp groups, or fill static Google Forms that show zero live wait times. Professors face constant interruptions during prep/calls, cannot distinguish a 30-second signature from a 20-minute project review, and struggle to manage hallway crowds fairly.
- **Why SyncSpace Is Worth Switching To:**
  - Automatically syncs live faculty availability (`FREE`, `IN_CLASS`, `OFFLINE`) from semester timetables so professors never babysit the app.
  - Combines **Live Smart Queues** (purpose-tagged, group-aware, fair) with **Conflict-Free Weekly Slot Booking**.
  - Works even under **partial campus adoption** via **Walk-In Guest Entry** (no app account required) and **Zero-Install Cabin Door QR Pages** (no login required).

---

## 3. Target Users & End-to-End Flows

### A. Student Flow (Screens `S1–S10`)
1. Sign in with verified campus identity (or 1-tap Demo Login) and complete profile once (`A1–A2`).
2. Browse live faculty availability (`S1–S2`) or scan a physical Cabin Door QR without signing in (`S10`).
3. Join a live queue by confirming cabin location, choosing a mandatory Visit Purpose (`Signature`, `Doubt`, `Project Review`, `Grade Query`, `Other`), and optionally tagging teammates onto one shared group ticket (`S3`); or reserve an open future Weekly Slot (`S4`).
4. Track live queue position, pause/resume queues, flag stale empty cabins (`Cabin Empty?`), and view bookings (`S5`).
5. Receive a server-synced urgent Call-In pop-up (`S6` / `S8`) with a 2-minute countdown to Accept or Decline.
6. Walk to the cabin during the 4-minute `ON_THE_WAY` grace window (`S7`), complete the meeting, and manage theme/notification preferences (`S9`).

### B. Professor Flow (Screens `P1–P8`)
1. Register and pass Department Admin verification (`A3`), then view daily auto-synced timetable and live status (`P1`).
2. Apply quick manual overrides (`FREE`, `BUSY`, `AWAY`, `ON_LEAVE`) with a **mandatory expiry rule** (`15m`, `30m`, `1h`, `Until Next Class`, `Rest of Day`, `Custom`) so status never gets stuck forever (`P2`).
3. Operate the Queue Monitor (`P3`): switch between `OPEN`, `CLOSING_SOON` (drains current line while blocking new joins), and `CLOSED`; call students; handle `ON_THE_WAY` arrivals or `NO_SHOW` / `UNREACHABLE` skips; reorder priority with transparent reason notes; add `Walk-In Guests` (`P4`).
4. Track active meeting duration with 25-minute zombie-session check-ins and 5-minute pre-class collision warnings (`P5`).
5. Manage weekly timetable blocks & cancel blocks with automatic student notifications (`P6`), download/print Cabin Door QR & privacy cutoffs (`P7`), and use Quick-Control status mode (`P8`).

### C. Department Admin Flow (Screens `AD1–AD3`)
1. Approve or reject pending faculty sign-ups to block impersonation (`AD1`).
2. Execute live emergency overrides: mark sudden faculty **On Leave** (cancelling day's slots, draining queue, notifying students) or **Reset Stuck Queue / Zombie Session** (`AD1`).
3. Upload bulk semester timetables (CSV/JSON) with conflict validation, and apply or lift temporary bans on flagged spam/no-show student accounts (`AD2`).
4. Configure department-wide working hours, student queue caps, missed-turn cooldowns, audit alerts, and Light/Dark theme (`AD3`).

---

## 4. The 12 Core Product Features
1. **Verified Campus Accounts & Strict Role Isolation** (Student / Approved Professor / Dept. Admin)
2. **Timetable-Synced Automatic Live Availability** (7 display states: `FREE`, `IN_CLASS`, `IN_MEETING`, `CLOSING_SOON`, `BUSY`, `ON_LEAVE`, `OFFLINE`)
3. **Timed Manual Override** (mandatory server-enforced expiry)
4. **Live Queue with Mandatory Purpose & Shared Group Tickets**
5. **Atomic Scheduled Weekly Slot Booking** (zero double-booking, zero self-overlap)
6. **Queue Monitor, Transparent Reorder & Walk-In Guest Entry**
7. **Queue Draining (`Closing Soon` Mode)**
8. **Two-Step Call-In (`CALLED` 2-min Accept -> `ON_THE_WAY` 4-min Arrival + `NO_SHOW`)**
9. **Active Meeting Timer, Zombie-Session Auto-Close & Pre-Class Collision Nudges**
10. **Zero-Install Public Cabin Door QR Page** (`/cabin/:prof_id`)
11. **Multi-Queue Cap (Max 2), Auto-Pause on Accept, Cooldowns & Spam Rate Limits**
12. **Department Admin Approval, Leave, Stuck-Queue Reset & Moderation Panel**
