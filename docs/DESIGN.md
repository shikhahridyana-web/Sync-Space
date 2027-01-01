# SyncSpace — Design System & Visual DNA (`docs/DESIGN.md`)

> **Canonical Source:** Extracted verbatim from Google Stitch project **`SyncSpace NEW FINAL`** (`projects/4413818449780683840`, updated `2026-12-29T05:33:20Z`) — all 25 mobile screens (`A1–A4`, `S1–S10`, `P1–P8`, `AD1–AD3`), `DESIGN.md`, `tailwind.config.js`, `components/*.html`, and `DesignSystemSpecimenBoard.html`.
> **Theme Polarity:** **Light Mode default** (`light-*` tokens) with first-class **Dark Mode** (`darkMode: 'class'`, `.dark` using `dark-*` tokens).
> **Note for Step A3:** Treat this file as canonical over any slightly older hex values in frozen `docs/FRONTEND.md`. All enums match `docs/API_SPEC.md` verbatim.

---

## 1. Color Tokens (Light & Dark Modes)

Use semantic Tailwind theme keys (from Stitch `tailwind.config.js`) or CSS custom properties (`--bg-canvas`, etc.) paired via `dark:` utilities.

| Role | Tailwind Token (Light / Dark) | Light Hex | Dark Hex | Usage |
|---|---|---|---|---|
| **Page background** | `light-canvas` / `dark-canvas` | `#ECF2F0` | `#0C1719` | App shell & page backdrop |
| **Surface / Card** | `light-surface` / `dark-surface` | `#FFFFFF` | `#132326` | Flat 1px-bordered cards, modals, nav base |
| **Surface chrome** | `light-surface-chrome` / `dark-surface-chrome` | `#DFECEA` | `#0F1D20` | Sub-page header, segmented tracks, dark nav |
| **Surface subtle** | `light-surface-subtle` / `dark-surface-subtle` | `#F4F7F6` | `#1A2F33` | Inputs, hover washes, secondary rows |
| **1px border (subtle)** | `light-border-subtle` / `dark-border-subtle` | `#CCE0DD` | `#233E43` | Card, input, divider & nav hairline |
| **1px border (strong)** | `light-border-strong` / `dark-border-strong` | `#9EC0BC` | `#355B62` | Secondary button border, toggle off track |
| **Primary accent** | `light-primary` / `dark-primary` | `#0F666C` | `#2FD0C2` | Primary CTAs, active tabs/filters, focus rings |
| **On primary** | `light-on-primary` / `dark-on-primary` | `#FFFFFF` | `#072225` | Text/icons on solid primary fills |
| **Primary hover** | `light-primary-hover` / `dark-primary-hover` | `#0B4E53` | `#4BE0D3` | Hover state for primary buttons |
| **Primary subtle** | `light-primary-subtle` / `dark-primary-subtle` | `#D3ECEA` | `#15393B` | Focus halo, info tint, `ON_THE_WAY` badge |
| **Secondary / Warm accent** | `light-accent-warm` / `dark-accent-warm` | `#D45530` | `#F27B57` | Urgent call-in border, queue tickets, Admin accent |
| **Warm subtle** | `light-accent-warm-subtle` / `dark-accent-warm-subtle` | `#FDECE6` | `#331B15` | Urgent/unselected contrast fill, `CLOSED` mode |
| **Warm foreground** | `light-accent-warm-fg` / `dark-accent-warm-fg` | `#A83B1C` | `#FF9F82` | Urgent text, unread badge, `#2 of 5` fill (Light) |
| **Destructive** | `light-destructive` / `dark-destructive` | `#B92B27` | `#E04F4A` | `Leave Queue`, `Log Out`, error rail |
| **On destructive** | `light-on-destructive` / `dark-on-destructive` | `#FFFFFF` | `#191919` | Text/icons on solid destructive fills |
| **Destructive subtle** | `light-destructive-subtle` / `dark-destructive-subtle` | `#FDECEC` | `#361717` | Error notice fill, expired timer, `NO_SHOW` |
| **Text primary** | `light-text-primary` / `dark-text-primary` | `#102B2F` | `#ECF5F4` | Headings, faculty/student names, body primary |
| **Text secondary** | `light-text-secondary` / `dark-text-secondary` | `#416166` | `#98B5B9` | Subtitles, metadata, inactive tabs |
| **Text muted** | `light-text-muted` / `dark-text-muted` | `#6F8B8F` | `#658387` | Disabled labels, chevrons, placeholders |
| **Elevated modal** | `light-surface` / `dark-surface` | `#FFFFFF` | `#132326` | Scrim `#0C1719/60` (blur-free) + shadow |

### Brand, Role-Wave & Screen-Specific Constants
| Token Name | Hex / Value | Usage |
|---|---|---|
| `brand-highlight-sand` | `#F7D794` | `Space` wordmark & header avatar initials |
| `logo-spark-terracotta` | `#E8623A` | Logo doorway breathing spark dot & bell dot |
| `logo-tile-ivory` | `#F5FAF8` | `36×36px` (`rx="10"`) logo tile background |
| `wave-student-top` → `wave-student-bottom` | `#1A968E` → `#0F666C` | Student bottom nav wave crest & lifted icon |
| `wave-professor-top` → `professor-marine` | `#2A71C4` → `#155E75` | Professor bottom nav wave crest & lifted icon (`P1/P3/P6/P7` canonical) |
| `wave-admin-top` → `wave-admin-bottom` | `#E86B43` → `#B83D1A` | Admin bottom nav wave crest & lifted icon |
| `p5-panel-gradient` *(inline, P5 only)* | `#082428` → `#0D3237` | Full-height Active Meeting Control Panel (`180deg`) |
| `timer-urgent-pulse-border` *(specimen)* | `#FCD34D` | `< 30s` countdown border pulse alternate stop |

---

## 2. Typography & Overflow Rules

Load **DM Sans** (`400;500;600`) and **IBM Plex Mono** (`500;600`) in `index.html`. **Cap `DM Sans` at weight `600`** (never `700`/`800`).

| Tailwind Key | Font Family | Size | Line Height | Weight | Letter Spacing | Usage |
|---|---|---|---|---|---|---|
| `font-display text-display-lg` | `DM Sans` | `36px` | `42px` | `600` | `-0.72px` | Desktop hero/specimen display |
| `font-display text-display-lg-mobile` | `DM Sans` | `28px` | `34px` | `600` | `-0.56px` | Mobile hero heading (`A1–A4`) |
| `font-brand text-brand-wordmark` | `DM Sans` | `22px` | `26px` | `600` | `-0.66px` | Header `SyncSpace` wordmark |
| `font-headline text-headline-lg` | `DM Sans` | `24px` | `30px` | `600` | `-0.48px` | Section / page titles |
| `font-headline text-headline-md` | `DM Sans` | `18px` | `24px` | `600` | `-0.27px` | Card / modal titles |
| `font-title text-title-sm` | `DM Sans` | `15px` | `20px` | `600` | `-0.15px` | Faculty/student names, row headers |
| `font-body text-body-md` | `DM Sans` | `14px` | `21px` | `400` | `0px` | Body copy, guardrail details |
| `font-body text-body-sm` | `DM Sans` | `13px` | `19px` | `400` | `0px` | Helper copy, subtitles |
| `font-label text-label-lg` | `DM Sans` | `14px` | `18px` | `500` | `0px` | Buttons, settings rows, inputs |
| `font-label text-label-sm` | `DM Sans` | `12px` | `14px` | `600` | `0.22px` | Status pills, purpose tags, nav labels |
| `font-mono text-mono-timer` | `IBM Plex Mono` | `32px` | `36px` | `600` | `-0.64px` | Server-synced countdown timers (`tabular-nums`) |
| `font-mono text-mono-code` | `IBM Plex Mono` | `12px` | `16px` | `500` | `0.24px` | Cabin (`AB1-312`), Roll ID, `#2 of 5`, slots |

### Mandatory Monospace, Icon & 375px Overflow Rules
- **Server-Synced Timers & IDs:** Always apply `font-mono tabular-nums` so ticking countdowns (`01:42`), elapsed timers, queue counts (`#2 of 5`), cabin codes, and roll numbers never cause horizontal jitter.
- **Iconography:** Inline SVG only (`strokeWidth={1.75}`, `strokeLinecap="round"`, `strokeLinejoin="round"` — `lucide-react` outputs inline SVG cleanly). Zero icon fonts or emoji icons.
- **375px Overflow Lock:**
  - Shell: `max-w-md mx-auto min-h-screen overflow-x-hidden`.
  - Every flex text container: `min-w-0`.
  - Single-line primary rule (canonical Stitch): `truncate` on long faculty names, student names, departments, and cabin subtitles.
  - Optional multi-line fallback (notes/titles only): `line-clamp-2` on visit notes or long override reasons.
  - Never wrap badges, chips, timers, queue counts, or buttons: always `whitespace-nowrap shrink-0`.
  - Side-by-side buttons inside `311px` cards (`375px` viewport minus `px-4` outer & `p-4` card padding): use compact `px-3` / `px-4` (never `px-5` on both) or `grid-cols-2` so button pairs never overflow horizontally.
  - Horizontal filter/date chip strips: wrap in `overflow-x-auto no-scrollbar` inside a `min-w-0` container.

---

## 3. Global App Header

### A. Main Tab Hero App Header (`S1`, `S2`, `S5`, `P1`, `P3`, `P6`, `AD1`, `AD2`)
- **Height & Position:** Locked **`h-[84px]`** (`sticky top-0 z-40`), `px-4`, `rounded-b-[20px]` (`rounded-b-header-canopy`), `overflow-hidden`. **No scroll-shrinking behavior.**
- **Surface Gradient & Edge:**
  - Light: `radial-gradient(circle at 12% 0%, rgba(154,240,224,0.14), transparent 55%), linear-gradient(135deg, #06353B 0%, #0B565B 55%, #116B68 100%)` + `box-shadow: inset 0 -1px 0 rgba(255,255,255,0.14)`.
  - Dark (`.dark`): `radial-gradient(circle at 12% 0%, rgba(47,208,194,0.14), transparent 55%), linear-gradient(135deg, #061A1E 0%, #0C363C 58%, #135456 100%)` + `box-shadow: inset 0 -1px 0 rgba(255,255,255,0.10)`.
  - Ambient top-left sheen layer drifting via `sheenDrift` (`12s`).
- **Logo + Wordmark:** `36×36px` Warm Ivory (`#F5FAF8`, `rx="10"`) geometric inline SVG doorway mark (`#0F666C` strokes, `#D3ECEA` inner fill) + breathing `#E8623A` terracotta spark dot (`sparkBreathe 2.4s`). Wordmark: `22px` `DM Sans` `600` (`tracking-[-0.66px]`), `Sync` (`#FFFFFF`) + `Space` (`#F7D794`).
- **Action Icons (Right):** `40px` visual circle (`w-10 h-10`) centered inside a **`44px` minimum tap target** (`w-11 h-11 inline-flex items-center justify-center`):
  - **Notification Bell:** `bg-white/15 hover:bg-white/25 border border-white/20 text-white`; unread pill (`min-w-4 h-4 px-1 bg-light-accent-warm-fg text-white border border-white/40 font-mono text-[11px] font-semibold`) + optional `bellPing` dot; swings on hover (`bellSwing`).
  - **Profile Initials Avatar:** `bg-black/25 hover:bg-black/35 border border-white/25 text-brand-highlight-sand font-title text-title-sm`.

### B. Sub-Page Header (`A2`, `S3`, `S4`, `S7`, `S9`, `P2`, `P4`, `P7`, `AD3`)
- `sticky top-0 z-40 h-[52px] px-2 bg-light-surface-chrome dark:bg-dark-surface-chrome border-b border-light-border-subtle dark:border-dark-border-subtle flex items-center justify-between`.
- Leading `44px` back button with inline arrow nudging `-3px` on hover/active (`160ms ease-swift`); centered `15px–16px` `DM Sans` `600` title (`truncate`); optional trailing `font-mono text-mono-code` live tag.

### C. Public Cabin Door QR Header (`S10` — Unauthenticated)
- Compact `h-14` (`56px`), `px-4 rounded-b-[20px]`, gradient `linear-gradient(135deg, #073B42 0%, #0F666C 100%)`, `28×28px` logo mark + `18px` wordmark + trailing pill `Public Door View` (`bg-black/25 border border-white/25 text-white font-mono text-label-sm whitespace-nowrap shrink-0`).

---

## 4. Bottom Navigation Bar

- **Shell:** `fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md h-[68px] z-50 bg-light-surface dark:bg-dark-surface-chrome border-t border-light-border-subtle dark:border-dark-border-subtle overflow-visible`.
- **Body Clearance:** Every screen with bottom nav MUST set **`pb-[96px]`** (sub-pages with sticky footer CTAs use `pb-[112px]`–`pb-[136px]`).
- **Rising Ocean-Wave Crest (Overflow Indicator):**
  - Carrier `position: absolute; top: -22px; left: 0;` (`w-1/4` for 4 tabs, `w-1/3` for 3 tabs) gliding horizontally via `transform: translateX(...)` with **`420ms cubic-bezier(0.34, 1.56, 0.64, 1)`**.
  - SVG `112×24px` (`overflow-visible`): `<path d="M0,24 C24,24 30,2 56,2 C82,2 88,24 112,24 Z" />` filled with the role vertical linear gradient; plays `crestSwell` (`420ms`) on tab change.
- **Active vs. Inactive States:**
  - **Inactive:** `28px` icon wrap (`w-7 h-7`), `text-light-text-secondary dark:text-dark-text-secondary`, `font-label text-label-sm`.
  - **Active:** `38px` circular wrap (`w-[38px] h-[38px] rounded-full`), **lifted `translateY(-16px)`** (`z-20`), pure `#FFFFFF` SVG icon, solid role accent fill (with `ring-2 ring-white` in Light / `ring-2 ring-dark-surface-chrome` in Dark), `font-semibold` role-colored label.

| Role | Tabs (Exact Count & Labels) | Wave Crest Gradient (Top → Bottom) | Active Icon Circle | Active Label (Light / Dark) |
|---|---|---|---|---|
| **Student** | 4: `Dashboard`, `Directory`, `Queues`, `Settings` | `#1A968E` → `#0F666C` | `#0F666C` | `#0F666C` / `#2FD0C2` |
| **Professor** | 4: `Dashboard`, `Queue`, `Timetable`, `Settings` | `#2A71C4` → `#155E75` | `#155E75` | `#155E75` / `#93C5FD` *(reused `dark-status-in-class-fg`)* |
| **Dept. Admin** | 3: `Overrides`, `Timetables`, `Settings` | `#E86B43` → `#B83D1A` | `#D45530` | `#A83B1C` / `#FF9F82` *(reused `dark-accent-warm-fg`)* |

---

## 5. Core Component Specs

- **Spacing Scale (`4px` base grid):** `unit-xs` `4px`, `unit-sm` `8px`, `unit-md` `12px`, `unit-lg` `16px`, `unit-xl` `24px`, `unit-2xl` `32px`, `section-gap` `48px`. Page horizontal padding `16px` (`px-4`), card inner padding `16px` (`p-4`), card stack gap `12px–16px` (`gap-3` / `gap-4`). Mandatory `44px` (`min-h-[44px]`) minimum tap target.
- **Border Radius Scale:** `xs` `4px`, `sm` `8px`, `logo-tile` `10px`, `md` `12px`, `lg` `16px`, `header-canopy` `20px`, `full` `9999px`.
- **Flat 1px-Bordered Cards:** `bg-light-surface dark:bg-dark-surface border border-light-border-subtle dark:border-dark-border-subtle rounded-lg p-4` (**zero drop shadow**). Avoid nested cards — use `border-t border-light-border-subtle dark:border-dark-border-subtle` dividers internally. Urgent/active ticket cards add `border-l-4 border-l-light-accent-warm dark:border-l-dark-accent-warm` (`S5`) or `border-l-4 border-l-light-primary dark:border-l-dark-primary` (`P3`).
- **Buttons (`min-h-[44px] px-5 py-2.5 rounded-md font-label text-label-lg whitespace-nowrap active:scale-[0.97]` — use `px-3`/`px-4` for side-by-side card buttons):**
  - **Primary:** `bg-light-primary hover:bg-light-primary-hover text-light-on-primary` (Dark: `dark:bg-dark-primary dark:hover:bg-dark-primary-hover dark:text-dark-on-primary`). Optional `.cta-sheen` hover sweep.
  - **Secondary (Outlined):** `bg-light-surface dark:bg-dark-surface border border-light-border-strong dark:border-dark-border-strong hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle text-light-primary dark:text-dark-primary`.
  - **Warm Secondary (Dual-Option Contrast / `Mark No-Show` / `Decline`):** `bg-light-accent-warm-subtle dark:bg-dark-accent-warm-subtle border-[1.5px] border-light-accent-warm dark:border-dark-accent-warm text-light-accent-warm-fg dark:text-dark-accent-warm-fg font-semibold`.
  - **Destructive:** `bg-light-destructive dark:bg-dark-destructive hover:opacity-90 text-light-on-destructive dark:text-dark-on-destructive`.
  - **Disabled:** `bg-light-surface-chrome dark:bg-dark-surface-chrome text-light-text-muted dark:text-dark-text-muted opacity-70 cursor-not-allowed`.
  - **In-Flight Loading Lock (`useSubmitLock`):** Primary fill at `80%` opacity, `disabled`, `cursor-wait`, leading `16px` inline SVG arc spinner (`spinLinear 900ms linear infinite`), e.g. `"Joining queue…"`.
- **Inputs & Search:** `min-h-[44px] rounded-md bg-light-surface dark:bg-dark-surface border border-light-border-subtle dark:border-dark-border-subtle text-light-text-primary dark:text-dark-text-primary placeholder:text-light-text-muted dark:placeholder:text-dark-text-muted focus:border-light-primary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-primary-subtle dark:focus:ring-dark-primary-subtle focus:outline-none`. Search uses `pl-10` leading icon scaling `1.05` on focus.
- **Segmented Controls (Universal Dual-Option High Contrast):**
  - **Binary Choices (`A1` Student/Faculty, `S9` Light/Dark):** Active option = solid `bg-light-primary text-light-on-primary` (Dark: `dark:bg-dark-primary dark:text-dark-on-primary`); inactive option = `bg-light-accent-warm-subtle border-[1.5px] border-light-accent-warm text-light-accent-warm-fg font-semibold` (Dark: `dark:bg-dark-accent-warm-subtle dark:border-dark-accent-warm dark:text-dark-accent-warm-fg`), or `bg-light-surface dark:bg-dark-surface border border-light-border-strong dark:border-dark-border-strong text-light-text-primary dark:text-dark-text-primary` (Stitch `S5` variant: `bg-light-primary-subtle dark:bg-dark-primary-subtle border-[1.5px] border-light-primary dark:border-dark-primary`), so both options stay unmistakably legible.
  - **3-Way Queue Mode (`P3`: `Open` / `Closing Soon` / `Closed`):** Track `p-1 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border-subtle dark:border-dark-border-subtle grid grid-cols-3 gap-1`; inactive tabs `text-light-text-secondary dark:text-dark-text-secondary`. Active: `Open` → `bg-light-primary-subtle dark:bg-dark-primary-subtle text-light-primary dark:text-dark-primary`, `Closing Soon` → `bg-light-status-closing-soon-bg dark:bg-dark-status-closing-soon-bg text-light-status-closing-soon-fg dark:text-dark-status-closing-soon-fg border border-light-status-closing-soon-dot/40 dark:border-dark-status-closing-soon-dot/40`, `Closed` → `bg-light-accent-warm-subtle dark:bg-dark-accent-warm-subtle text-light-accent-warm-fg dark:text-dark-accent-warm-fg`.
- **Modals & Bottom Sheets (`S6`, `P5`):**
  - **Backdrop Scrim:** Blur-free `fixed inset-0 z-50 bg-[#0C1719]/60` (never `backdrop-blur-*`).
  - **Modal Card (`S6`):** `bg-light-surface dark:bg-dark-surface rounded-lg border-t-4 border-t-light-accent-warm dark:border-t-dark-accent-warm p-5`, shadow `0 20px 44px -12px rgba(16, 43, 47, 0.34), 0 4px 12px rgba(16, 43, 47, 0.14)` (`DESIGN.md` generic lift: `0 16px 36px -8px rgba(16, 43, 47, 0.14)`).
  - **Bottom Panel (`P5`):** `linear-gradient(180deg, #082428 0%, #0D3237 100%)` with top edge shadow `0 -12px 32px rgba(16, 43, 47, 0.28)`.
  - **375px Safety Scroll Rule *(added for small screens)*:** All modal/sheet inner containers MUST set **`max-h-[85dvh] overflow-y-auto`** so CTAs never clip off-screen on short phones.
- **Guardrail Notices, Sync Banner & Toasts:**
  - **`GuardrailNotice` (`border-l-4`):** Rounded-sm (`8px`), `p-3 pl-4`, animated left bar (`barDraw 320ms`): Info (`bg-light-primary-subtle dark:bg-dark-primary-subtle text-light-text-primary dark:text-dark-text-primary` + `border-l-light-primary dark:border-l-dark-primary`), Warning (`bg-light-status-closing-soon-bg dark:bg-dark-status-closing-soon-bg text-light-status-closing-soon-fg dark:text-dark-status-closing-soon-fg` + `border-l-light-status-closing-soon-dot dark:border-l-dark-status-closing-soon-dot`), Destructive (`bg-light-destructive-subtle dark:bg-dark-destructive-subtle text-light-destructive dark:text-dark-accent-warm-fg` + `border-l-light-destructive dark:border-l-dark-destructive`).
  - **`ConnectionSyncBanner` (`38px–40px`):** Offline/Reconnecting = `bg-light-status-closing-soon-bg dark:bg-dark-status-closing-soon-bg text-light-status-closing-soon-fg dark:text-dark-status-closing-soon-fg border-light-status-closing-soon-dot/30 dark:border-dark-status-closing-soon-dot/30` + animated amber bottom shimmer (`scanShimmer 1.8s`); Live Reconnected = `bg-light-status-free-bg dark:bg-dark-status-free-bg text-light-status-free-fg dark:text-dark-status-free-fg border-light-status-free-dot/30 dark:border-dark-status-free-dot/30` + green `radarOnce` ping.
  - **Toast *(variant reusing `GuardrailNotice` tokens)*:** Transient `fixed` banner above bottom nav (`bottom-[80px]`), `max-w-[calc(100%-32px)]`, `border-l-4` mapped to Light/Dark severity tokens (`409/429` warning, `410/error` destructive, `200` info/success).
  - **Cold-Start Server Banner *(variant reusing `ConnectionSyncBanner` tokens)*:** Shown when fetch latency `> 3000ms` using `bg-light-status-closing-soon-bg dark:bg-dark-status-closing-soon-bg text-light-status-closing-soon-fg dark:text-dark-status-closing-soon-fg` + `offline-shimmer` (`"Waking up free-tier server (~30–50s on first load)..."`).
- **Settings Menu List (`SettingsMenuList`):** Exact 6 shared rows ONLY (`Personal Information`, `Notification & Delivery Preferences`, `Privacy & Visibility Controls`, `Account Security`, `Support & Help`, and crimson `Log Out`), `divide-y`, `min-h-[44px]`, `+3px` chevron hover slide. Toggle switch: `w-12 h-7 rounded-full p-1`, `20px` white thumb sliding `translate-x-5` (`280ms spring-tactile`).

---

## 6. Status Badge Tokens (Light & Dark)

### A. Faculty `live_status` (All 7 `docs/API_SPEC.md` Enums — **Borderless Pills**)
All pills use `px-3 py-1.5 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 inline-flex items-center gap-2` with **`border: none`** (`dot/30` borders appear only on Sync Banner / active mode buttons). **Only `FREE` and `CLOSING_SOON` animate**; the other 5 remain completely still.

| `live_status` Enum | Dot Animation | Light (BG / FG / Dot) | Dark (BG / FG / Dot) |
|---|---|---|---|
| `FREE` | `liveBreathe` ring (`2.2s`) | `#E3F5EE` / `#0B5C41` / `#12805C` | `#103329` / `#6EE7B7` / `#34D399` |
| `CLOSING_SOON` | `closingHeartbeat` (`1.6s`) | `#FEF3C7` / `#92400E` / `#D97706` | `#36260C` / `#FDE68A` / `#FBBF24` |
| `IN_CLASS` | Static | `#EBF2FE` / `#1D4ED8` / `#2563EB` | `#152847` / `#93C5FD` / `#60A5FA` |
| `IN_MEETING` | Static | `#F0ECFE` / `#5232CC` / `#6D4AFF` | `#231D42` / `#C4B5FD` / `#A78BFA` |
| `BUSY` *(Busy Override)* | Static | `#FFEDD5` / `#9A3412` / `#C2410C` | `#381F10` / `#FDBA74` / `#FB923C` |
| `ON_LEAVE` | Static | `#E2E8F0` / `#334155` / `#475569` | `#1E293B` / `#CBD5E1` / `#94A3B8` |
| `OFFLINE` | Static | `#E8EEEE` / `#4A6165` / `#7A8E91` | `#162427` / `#94A8AC` / `#64748B` |

### B. Queue Intake Mode (`queue_mode` in `docs/API_SPEC.md`)
- `OPEN` → Light `#D3ECEA` / `#0F666C`; Dark `#15393B` / `#2FD0C2` *(borderless or subtle border)*.
- `CLOSING_SOON` → Same as `live_status: "CLOSING_SOON"` (`#FEF3C7` / `#92400E` Light; `#36260C` / `#FDE68A` Dark; active toggle border `dot/40`).
- `CLOSED` *(for `queue_mode: "CLOSED"` / `409 QUEUE_CLOSED`)* → Light `#FDECE6` / `#A83B1C` (`accent-warm-subtle / accent-warm-fg`); Dark `#331B15` / `#FF9F82` (`dark-accent-warm-subtle / dark-accent-warm-fg`).

### C. Queue Entry `status` (`docs/API_SPEC.md` & `docs/APP_FLOW.md`)
Explicitly separating **verbatim Stitch patterns** from **reused Stitch tokens** (zero invented hexes):

| Queue `status` Enum | Origin in Stitch | Light (BG / Border / FG) | Dark (BG / Border / FG) |
|---|---|---|---|
| `ON_THE_WAY` | **Verbatim (`P3`)** | `#D3ECEA` / `none` / `#0F666C` | `#15393B` / `none` / `#2FD0C2` |
| `PAUSED` | **Verbatim (`S5`)** | `#FEF3C7` / `none` / `#92400E` | `#36260C` / `none` / `#FDE68A` |
| `UNREACHABLE` | **Verbatim (`P3`)** | `#FDECE6` / `none` / `#A83B1C` | `#331B15` / `none` / `#FF9F82` |
| `IN_MEETING` | **Verbatim (7-state)** | `#F0ECFE` / `none` / `#5232CC` | `#231D42` / `none` / `#C4B5FD` |
| `WAITING` | Ticket `#2 of 5` verbatim (`S5`) + pill fallback | Position pill `#A83B1C` / `none` / `#FFFFFF`; pill `#D3ECEA` / `none` / `#0F666C` | Position pill `#F27B57` / `none` / `#072225`; pill `#15393B` / `none` / `#2FD0C2` |
| `CALLED` | Eyebrow `S6` + reused solid pill | `#A83B1C` / `none` / `#FFFFFF` (`urgentPulse` dot) | `#F27B57` / `none` / `#072225` (`urgentPulse` dot) |
| `NO_SHOW` | Reused (`destructive-subtle` / `dark-accent-warm-fg`) | `#FDECEC` / `none` / `#B92B27` *(Action btn `P3`: `#FDECE6` / `1.5px #D45530` / `#A83B1C`)* | `#361717` / `none` / `#FF9F82` *(Action btn `P3`: `#331B15` / `1.5px #F27B57` / `#FF9F82`)* |
| `COMPLETED` | Reused (`status-free`) | `#E3F5EE` / `none` / `#0B5C41` | `#103329` / `none` / `#6EE7B7` |
| `CANCELLED` | Reused (`status-offline`) | `#E8EEEE` / `none` / `#4A6165` | `#162427` / `none` / `#94A8AC` |

### D. Visit Purpose Tags (`purpose` in `docs/API_SPEC.md`)
| `purpose` Enum | Origin | Light (BG / 1px Border / FG) | Dark (BG / 1px Border / FG) |
|---|---|---|---|
| `SIGNATURE` | Verbatim Stitch | `#E4F4F2` / `#A8D8D2` / `#0B5358` | `#113335` / `#225D61` / `#7CE8DF` |
| `PROJECT_REVIEW` | Verbatim Stitch | `#EBF2FE` / `#B6CEF9` / `#19489E` | `#152742` / `#284A7D` / `#93C5FD` |
| `DOUBT` | Verbatim Stitch | `#FEF5E4` / `#F3D39C` / `#8A530B` | `#332510` / `#6B4D1D` / `#FCD38D` |
| `GRADE_QUERY` | Verbatim Stitch | `#FDECE6` / `#F5C2B2` / `#9C3416` | `#361C15` / `#6E3627` / `#FFA88F` |
| `OTHER` | Reused neutral tokens | `#DFECEA` / `#CCE0DD` / `#416166` | `#0F1D20` / `#233E43` / `#98B5B9` |

---

## 7. Motion & Micro-Interactions

Lightweight, compositor-friendly (`transform` & `opacity` only) for smooth 375px mobile performance.

| Token / Keyframe | Duration & Timing | Trigger & Behavior |
|---|---|---|
| `spring-tactile` | `420ms cubic-bezier(0.34, 1.56, 0.64, 1)` | Bottom nav wave glide (`translateX`), active icon lift (`-16px`), crest swell |
| `crestSwell` / `waveSwell` | `420ms spring-tactile` | Wave crest `scaleY(0.84) scaleX(0.96) → scaleY(1.06) scaleX(1.02) → 1` |
| `chip-press` | `180ms spring-tactile` | Filter chips, buttons, mode tabs (`active:scale-[0.97]`) |
| `ease-swift` | `160ms cubic-bezier(0.2, 0, 0, 1)` | Back arrow `-3px` nudge, chevron `+3px` slide, checkmark stroke draw (`240ms`) |
| `ease-exit` | `150ms cubic-bezier(0.3, 0, 1, 1)` | Banner/sheet dismissal |
| `hover-wash` | `120ms ease-out` | Subtle row/button hover tint |
| `sheenDrift` | `12s ease-in-out infinite alternate` | Ambient Hero Header radial glow drift |
| `sparkBreathe` | `2.4s ease-in-out infinite` | Logo terracotta dot `scale(1 → 1.22)` |
| `bellSwing` / `bellPing` | `480–520ms` hover / `2.2s` infinite | Bell icon micro-swing + unread ping ring |
| `liveBreathe` | `2.2s ease-in-out infinite` | **`FREE`** status dot breathing ring ONLY |
| `closingHeartbeat` | `1.6s ease-in-out infinite` | **`CLOSING_SOON`** dot pulse (`scale 1.22–1.28`) ONLY |
| `scanShimmer` / `radarOnce` | `1.8s linear` / `900ms ease-swift` | Offline sync banner bottom bar / reconnected dot ping |
| `radarPulse` / `urgentPulse` | `1.6s–2s ease-in-out infinite` | `S6` urgent call-in indicator dot & `S7/S10` live clock pulse |
| `odometerSlide` / `chipPop` | `260ms` / `220ms spring-tactile` | Queue position number update / purpose chip selection pop |
| `microShake` / `barDraw` | `380ms` / `320ms ease-swift` | Expired `00:00` timer shake / `GuardrailNotice` left accent bar `scaleY(0→1)` |
| `spinLinear` / `spin360` | `900ms linear infinite` | In-flight submit button lock spinner & `S10` refresh icon |

**Accessibility Mandate (Global):**
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

