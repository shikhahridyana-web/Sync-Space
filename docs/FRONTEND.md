# SyncSpace — Frontend Engineering Blueprint (`docs/FRONTEND.md`)

> **Owner:** Person A (`feat/frontend-ui`)  
> **Directory Lock:** Edit ONLY `/frontend/**` (and `docs/DESIGN.md` extracted via Stitch MCP). Never touch `/backend/**`.

---

## 1. Visual Design System — Aegean Tide & Architectural Craft
Maintain visual parity with your Google Stitch screens (`docs/DESIGN.md`) using Tailwind CSS custom properties in `src/index.css`:

| Token | Light Mode (Default) | Dark Mode (`.dark`) | Usage |
|---|---|---|---|
| `--bg-canvas` | `#ECF2F0` (Mineral Sage-Mist) | `#0B1315` | Main app background |
| `--bg-surface` | `#FFFFFF` | `#132024` | Flat 1px-bordered cards & modals |
| `--border-subtle` | `#D5E2DE` | `#23373D` | Crisp 1px card/input borders |
| `--brand-primary` | `#0F666C` (Deep Aegean Teal) | `#1B9AA3` | Header accent, primary buttons, active wave nav |
| `--accent-alert` | `#D45530` (Signal Terracotta) | `#EA6B46` | Urgent call-in, No-Show, warnings, errors |
| `--accent-warm` | `#F7D794` (Sunlit Sand) | `#D9B462` | Closing Soon badge, secondary warm highlights |
| `--text-primary` | `#0F1F24` | `#F1F5F6` | Headings & primary copy |
| `--text-muted` | `#4E6469` | `#94AEB4` | Subtitles, cabin metadata |
| **Typography** | **DM Sans** (UI prose/headings) | **IBM Plex Mono** (Countdown timers, Roll IDs, Cabin codes) | Load via Google Fonts in `index.html` |

**Universal Dual-Option Contrast Rule (Mandatory across all screens):**
Whenever two buttons/options appear side-by-side (Student vs. Faculty, Accept vs. Decline, Approve vs. Reject, Light vs. Dark):
- **Primary / Active Option:** Solid `--brand-primary` (or Terracotta for destructive) fill with crisp `#FFFFFF` text.
- **Secondary / Inactive Option:** Crisp 1.5px border, soft surface tint, and high-contrast bold opposite-color text so BOTH choices remain unmistakably legible in Light AND Dark mode.

---

## 2. Exact `/frontend` Directory Tree
```text
frontend/
├── index.html                  # DM Sans + IBM Plex Mono fonts, SyncSpace title, mobile viewport meta
├── vite.config.js              # React + Tailwind + vite-plugin-pwa (display: standalone, 192/512 icons)
├── vercel.json                 # SPA rewrite: { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
├── package.json                # react, react-dom, react-router-dom, lucide-react, qrcode.react, vite-plugin-pwa, tailwindcss
├── .env.example                # VITE_API_URL=http://localhost:8000
├── public/
│   ├── pwa-192x192.png         # SyncSpace app icon (192x192)
│   └── pwa-512x512.png         # SyncSpace app icon (512x512)
└── src/
    ├── main.jsx                # Root mount + Theme/Auth/Toast/Sync providers
    ├── App.jsx                 # Route table + RoleRouteGuard + global Urgent Call-In Modal (S6)
    ├── index.css               # Tailwind directives + Aegean Tide Light/Dark CSS variables + ocean-wave nav CSS
    ├── services/
    │   ├── api.js              # SINGLE central API client matching docs/API_SPEC.md verbatim + USE_MOCK switch
    │   └── mockData.js         # Realistic mock state matching docs/API_SPEC.md verbatim (for Phase 1 offline build)
    ├── hooks/
    │   ├── useServerCountdown.js # Calculates countdown from server_time_utc offset (immune to phone clock lag)
    │   ├── useLivePolling.js     # 5s polling + immediate refresh on window 'online' event + heartbeat ping
    │   └── useSubmitLock.js      # Prevents corridor double-taps while requests are in flight
    ├── context/
    │   ├── AuthContext.jsx     # JWT persistence, user object, demoLogin(), logout()
    │   ├── ThemeContext.jsx    # Light (default) / Dark toggle synced with localStorage & backend preferences
    │   └── ToastContext.jsx    # Maps 409/410/429 errors + cold-start banner ('Waking up server...')
    ├── components/             # ALL 12 Global Components from Screens.docx
    │   ├── TopAppHeader.jsx          # #1 Sticky header: SyncSpace logo, unread bell drawer, profile shortcut
    │   ├── SubPageHeader.jsx         # #2 Back arrow + centered title
    │   ├── BottomNavBar.jsx          # #3 Role-locked nav with rising SVG ocean-wave indicator & lifted white icon
    │   ├── ConnectionSyncBanner.jsx  # #4 Live Synced / Offline-Reconnecting / Cold-Start waking banner
    │   ├── StatusPill.jsx            # #5 7-state pill (FREE, IN_CLASS, IN_MEETING, CLOSING_SOON, BUSY, ON_LEAVE, OFFLINE)
    │   ├── SearchFilterBar.jsx       # #6 Search input + filter chips
    │   ├── UserIdentityBlock.jsx     # #7 Avatar initials, name, roll/cabin/department
    │   ├── PurposeGroupTag.jsx       # #8 Visit purpose pill + Group size badge
    │   ├── ServerCountdown.jsx       # #9 IBM Plex Mono countdown synced to server UTC
    │   ├── GuardrailNotice.jsx       # #10 Left-accented system/edge-case alert card
    │   ├── ThemeSwitcher.jsx         # #11 High-contrast Light / Dark 2-option toggle
    │   ├── SettingsMenuList.jsx      # #12 Standard 6-row account menu ending in Log Out
    │   └── UrgentCallInModal.jsx     # S6 Global modal + S8 interactive Push Notification preview banner
    └── pages/
        ├── auth/
        │   ├── SignInPage.jsx              # A1 Campus Sign-In + One-Tap Judge Demo Logins + Door QR shortcut
        │   ├── CompleteProfilePage.jsx     # A2 First-time profile & alert permission setup
        │   ├── PendingApprovalPage.jsx     # A3 Faculty verification pending gate
        │   └── AccountRestrictedPage.jsx   # A4 Temporary ban notice + restore countdown
        ├── student/
        │   ├── StudentDashboardPage.jsx    # S1 Active ticket, 1/2 cap strip, quick search, live feed
        │   ├── FacultyDirectoryPage.jsx    # S2 Full searchable/filterable faculty directory
        │   ├── JoinQueuePage.jsx           # S3 Cabin confirm, mandatory purpose, teammate group tagger
        │   ├── BookWeeklySlotPage.jsx      # S4 7-day strip, conflict & 409 slot-taken handling
        │   ├── ActiveQueuesPage.jsx        # S5 Live/Paused queues, Cabin Empty? flag, Scheduled Bookings tab
        │   ├── LiveSessionPage.jsx         # S7 2-step progress (On the Way 4m countdown -> In Meeting timer)
        │   └── StudentSettingsPage.jsx     # S9 Profile, alert health, Light/Dark theme, 6-row menu
        ├── public/
        │   └── CabinDoorQrPage.jsx         # S10 Zero-install unauthenticated public door QR view (/cabin/:profId)
        ├── professor/
        │   ├── ProfDashboardPage.jsx       # P1 Broadcast status, Cabin Presence check-in, KPIs, today's schedule
        │   ├── ManualOverridePage.jsx      # P2 2x2 status picker + mandatory expiry selector + impact preview
        │   ├── QueueMonitorPage.jsx        # P3 Mode switcher, On-the-Way, Unreachable, Reorder, Call, Walk-Ins
        │   ├── AddWalkInPage.jsx           # P4 Walk-in guest logger (no account required)
        │   ├── ActiveMeetingPage.jsx       # P5 Live timer, 5m class collision warning, 25m zombie check-in, End CTA
        │   ├── ProfTimetablePage.jsx       # P6 Weekly schedule, add office hours, inspect/cancel blocks
        │   ├── ProfSettingsPage.jsx        # P7 Profile, printable Cabin Door QR (qrcode.react), privacy, theme
        │   └── ProfQuickWidgetPage.jsx     # P8 Web-accessible Quick-Control panel (3-way timed pill + queue glance)
        └── admin/
            ├── AdminOverridesPage.jsx      # AD1 Faculty Approvals + Emergency Mark On Leave / Reset Stuck Queue
            ├── AdminTimetablesModPage.jsx  # AD2 Bulk CSV/JSON timetable upload & validation + Student Ban/Unban
            └── AdminSettingsPage.jsx       # AD3 Admin identity, Light/Dark theme, department guardrails, 6-row menu
```

---

## 3. Complete 25-Screen Route & API Wiring Table
| Screen ID | Route | Role | Key `api.js` Calls |
|---|---|---|---|
| `A1` | `/login` | Public | `demoLogin()`, `login()`, `register()` |
| `A2` | `/complete-profile` | Any Auth | `updateProfile()` |
| `A3` | `/pending-approval` | Pending Prof | `getMe()` (Refresh Approval Status) |
| `A4` | `/restricted` | Banned Student | `getMe()` |
| `S1` | `/student` | Student | `getMyQueues()`, `getFacultyList()` |
| `S2` | `/student/directory` | Student | `getFacultyList(filters)` |
| `S3` | `/student/join/:profId` | Student | `getProfessor(profId)`, `joinQueue()` |
| `S4` | `/student/book/:profId` | Student | `getProfessor(profId)`, `getFacultySlots()`, `bookSlot()` |
| `S5` | `/student/queues` | Student | `getMyQueues()`, `getMySlots()`, `leaveQueue()`, `pauseQueue()`, `resumeQueue()`, `flagCabinEmpty()`, `cancelSlot()` |
| `S6` / `S8` | Global Overlay | Student | Triggered automatically when `urgent_call != null` -> `acceptCall()`, `declineCall()` + Web Notification API / simulated OS banner |
| `S7` | `/student/session/:entryId` | Student | `getMyQueues()`, `leaveQueue()` |
| `S9` | `/student/settings` | Student | `getMe()`, `updatePreferences()` |
| `S10` | `/cabin/:profId` | **Public (No Auth)** | `getPublicCabin(profId)` (10s auto-refresh) |
| `P1` | `/professor` | Approved Prof | `getProfessorQueue()`, `getProfessorSchedule()`, `updateQueueMode()`, `presenceCheckIn()` |
| `P2` | `/professor/override` | Approved Prof | `applyOverride()`, `clearOverride()` |
| `P3` | `/professor/queue` | Approved Prof | `getProfessorQueue()`, `callStudent()`, `startMeeting()`, `markNoShow()`, `markUnreachable()`, `reorderQueue()`, `updateQueueMode()` |
| `P4` | `/professor/walk-in` | Approved Prof | `addWalkInGuest()` |
| `P5` | `/professor/meeting` | Approved Prof | `getProfessorQueue()`, `endMeeting()` |
| `P6` | `/professor/timetable` | Approved Prof | `getProfessorSchedule()`, `addTimetableBlock()`, `cancelTimetableBlock()` |
| `P7` | `/professor/settings` | Approved Prof | `getMe()`, `updatePreferences()`, renders QR for `${window.location.origin}/cabin/${user.id}` |
| `P8` | `/professor/widget` | Approved Prof | `getProfessorQueue()`, `applyOverride()`, `updateQueueMode()` (compact quick-control view linked from `P1`/`P7`) |
| `AD1` | `/admin` | Admin | `getAdminOverview()`, `approveFaculty()`, `rejectFaculty()`, `adminMarkLeave()`, `adminResetQueue()` |
| `AD2` | `/admin/moderation` | Admin | `bulkUploadTimetables()`, `getFlaggedStudents()`, `banStudent()`, `unbanStudent()` |
| `AD3` | `/admin/settings` | Admin | `getAdminSettings()`, `updateAdminSettings()`, `updatePreferences()` |

---

## 4. Critical PWA & Live Wiring Rules (`src/services/api.js`)
1. **Single Mock Toggle:** Keep `export const USE_MOCK = true;` during Phase 1A so every screen works offline; flip to `false` in Phase 2 (`M3`) once Person B's Render backend is live.
2. **Cold-Start UX Banner:** If any live fetch takes `> 3000ms`, dispatch `ToastContext.setWakingServer(true)` to show *"Waking up free-tier server (~30–50s on first load)..."* and clear on response.
3. **Corridor Wi-Fi Dead Zone Recovery:** `useLivePolling.js` listens for `window.addEventListener('offline', ...)` and `window.addEventListener('online', ...)`, immediately refreshing active queue & faculty data upon reconnect so stale `#1` tickets update instantly.
4. **Mobile Viewport Guarantee:** Every screen MUST fit cleanly inside a `max-w-md mx-auto min-h-screen` mobile shell (centered nicely on desktop judges' laptops, full-bleed on phones) with zero horizontal scroll (`overflow-x-hidden`), clean `truncate` / `line-clamp-2` on names, and comfortable bottom padding (`pb-24`) above the fixed Bottom Navigation Bar.
