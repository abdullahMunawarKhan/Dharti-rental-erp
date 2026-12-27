# Dharti Agri Rentals

An ERP + farmer portal for a farm-machinery rental business (~1,200 farmers across 40 villages
near Indore; tractors, rotavators, seed drills, combine harvesters, straw reapers, and a separate
store of small tools such as sprayers and pumps).

Three user-facing surfaces share one FastAPI backend and one Supabase (Postgres) database:

| Surface | Who it is for | Code |
|---|---|---|
| **Owner console** | Owner — revenue, unit economics, fleet health, reports | `web/src/admin/` |
| **Dispatch console** | Staff — allocations, farmers, operators, billing, tools | `web/src/manager/` |
| **Farmer portal** | Farmers — book machines, track status, see bills | `web/src/farmer/` |
| Marketing landing page | Public | `web/src/components/` |

> Planning/spec documents: [SPEC.md](./SPEC.md) (what to build) and [docs/](./docs) (per-person briefs).
> The database schema is the source of truth: [server/sql/001_schema.sql](./server/sql/001_schema.sql).

---

## 1. Tech stack

### Frontend (`web/`)
| Concern | Choice |
|---|---|
| Framework | **React 19** |
| Build tool | **Vite 8** (rolldown) + `@vitejs/plugin-react` |
| Routing | **react-router-dom 7** |
| Styling | **Tailwind CSS v4** (CSS-first config in `src/index.css`, no `tailwind.config.js`) |
| Icons | **lucide-react** |
| Animation | **framer-motion** (receipt printer / loaders) |
| Auth & live data | **@supabase/supabase-js** (phone auth, Realtime, Storage) |
| Linting | **oxlint** |

Plain **JSX** (no TypeScript, not shadcn). Components define local helpers instead of a shared `cn`.

### Backend (`server/`)
| Concern | Choice |
|---|---|
| Framework | **FastAPI** + **Uvicorn** |
| ORM | **SQLAlchemy 2** (typed models) |
| Driver | **psycopg** (PostgreSQL) |
| Config | **pydantic-settings** (reads `server/.env`) |
| Auth | **PyJWT** — verifies Supabase access tokens via JWKS |
| HTTP client | **httpx** (Supabase Admin API) |
| Database | **Supabase Postgres** (region: Tokyo / `ap-northeast-1`) |

### Voice (`voice/`)
LiveKit Agents (Python) — STT via **Soniox** (default) / Deepgram / Gnani Prisma, TTS via Gnani Timbre with a
LiveKit voice fallback, LLM via LiveKit Inference (with a fallback chain).
Farmer booking by phone; talks to the backend over `WS /agent/ws`. Call path: Exotel number → LiveKit SIP → agent worker.

### Mobile (`android/`)
React Native + Expo APK for farmers (its own app id, screens and design). Not a WebView of the web app.

---

## 2. Repository layout

```
dharti-agri-rentals/
├── server/          FastAPI backend + SQL schema + seed + smoke tests
│   ├── app/
│   │   ├── routers/     admin, auth, catalog, farmers, bookings, farmer_app,
│   │   │                fleet, jobs, tools, billing, diesel, dashboard, agent_ws
│   │   ├── models.py        core tables (profiles, farmers, machines, bookings, ...)
│   │   ├── models_ops.py    ops tables (invoices, payments, tools, diesel, fleet, operator_billing)
│   │   ├── security.py      Supabase JWT verification + require(...) role guard
│   │   └── main.py          app wiring + CORS
│   ├── sql/             numbered, re-runnable migrations (001 schema ... 007 operator billing)
│   ├── seed.py          applies server/sql/*.sql in name order
│   └── tests/           smoke.py, money.py
├── voice/           LiveKit voice agent (farmer booking by phone)
├── web/             React app (owner + dispatch + farmer portal)
├── android/         Expo APK (farmers)
├── docker-compose.yml   local Postgres 16 for offline work
├── SPEC.md          build spec / plan
└── README.md        this file
```

---

## 3. Getting started

### Backend
```
cd server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env        # fill in real values (shared privately — never commit .env)
python seed.py                # apply server/sql/*.sql to Supabase (safe to re-run)
uvicorn app.main:app --reload
```
- API docs / Swagger: <http://localhost:8000/docs>
- In Swagger, call `POST /auth/login` (demo staff `9000000002` / `demo1234`) then **Authorize** with the returned token.

### Web app
```
cd web
npm install
npm run dev        # http://localhost:5173
npm run build
npm run lint       # oxlint
```

### Voice agent (optional)
```
cd voice
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements.txt
python agent.py dev
```

### Local database (optional, offline)
`docker-compose.yml` runs Postgres 16 on `:5432` (`postgres` / `postgres`, db `agri`).

### Environment (`server/.env`)
| Key | Meaning |
|---|---|
| `database_url` | Supabase session pooler URL (`postgresql+psycopg://...`) |
| `supabase_url` | `https://<project>.supabase.co` |
| `supabase_secret_key` | service-role secret (server only) |
| `agent_link_secret` | shared HMAC secret with the voice agent |
| `login_domain` | default `dharti.app` (phone `9000000001` → `9000000001@dharti.app`) |

Frontend env (`web/.env`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_API_URL`.

---

## 4. Roles & authentication

- **Login** is **Supabase Auth**. The apps sign in with `supabase-js` and send the access token as
  `Authorization: Bearer <token>` on every API call. `POST /auth/login` (phone + password) exists for
  Swagger, tests and simple clients.
- The web console can also sign in with **phone + OTP** (`signInWithOtp` / `verifyOtp`).
- **Roles** live in `profiles.role`: **`owner`**, **`staff`**, **`operator`**, **`farmer`**.
  The backend verifies the Supabase JWT (JWKS, ES256) and enforces roles with `require("owner", "staff")`.
  (The console route guards also accept the labels `admin`/`manager`, but the stored role is `owner`/`staff`.)
- **Accounts are created by the server only.** Staff/operators via `seed.py`; farmers via
  `POST /auth/farmer-signup` (links to an existing farmer row by phone, or creates one). Phone numbers are
  matched on their **last 10 digits**, so `+919561857265` and `9561857265` are the same farmer.
  No OTP → anyone could claim a number; **demo only**.
- **Writes go through FastAPI only**; clients never insert/update tables directly, so booking, billing and
  status rules live in one place. RLS has select policies only; the server connection owns the tables.

---

## 5. Dashboards & features

> **Live vs. demo data.** Everything in the web console reads live data through FastAPI: Dispatch,
> Bookings, Farmers, Operators, Resources, Small Tools, Billing, the **owner console**
> (`/admin/dashboard`, `/admin/financials`, `/admin/fleet-health`, `/admin/reports`) and the Farmer portal.
> The owner dashboard and the manager Bookings screen also refresh automatically over Supabase Realtime.
> Only **Outbox** (`/manager/outbox`) and **Job Logs** (`/manager/job-logs`) still fall back to seeded demo
> data (`web/src/lib/api.js`) — the backend does not serve those routes yet.

### 5.1 Owner / Admin console — `/admin`

| Page | Route | What it does |
|---|---|---|
| **Dashboard** | `/admin` | Live operational + financial snapshot: 6 KPIs (available, in progress, under repair, today's bookings, missed calls, recovered), revenue (today/week/month), net profit + margin (**after operator payables**), **net profit per machine** (revenue − diesel − repairs − spares − operator payables), **village khata dues**, **machine EMIs**, harvester **40% subsidy** tracker, plus two analytics cards — **Revenue by Service** (billed hours / acres / days from `bookings.billing_quantity`) and **Due to Operators** (from `operator_billing`). Read-only, auto-refreshes over Realtime. |
| **Financials** | `/admin/financials` | 4 KPIs (invoiced, collected, outstanding, operator payroll), **Cash / UPI / Khata split**, invoice register, operator payroll table. (GST-exempt — farm machinery hire.) |
| **Billing & Payment** | `/admin/billing` | Same shared page as the manager console (see 5.2). |
| **Fleet Health** | `/admin/fleet-health` | Breakdown queue, service-due tracker, spares stock, diesel anomalies + cost impact. Critical banner when a spare hits zero stock. |
| **Reports** | `/admin/reports` | Live analytics: today KPIs (revenue, jobs, diesel, breakdowns, uptime, utilisation), weekly revenue bar chart, seasonal (monsoon/winter) share, village revenue share, auto-generated highlights, shareable text summary. |

### 5.2 Dispatch / Staff console — `/manager`

| Page | Route | What it does |
|---|---|---|
| **Dispatch Board** | `/manager` | Live board (auto-refresh every 20s): 4 KPIs (available, on job, under repair, unassigned), **active trips** cards with a "Complete & bill" action, available resources, pending-allocation queue. |
| **Bookings** | `/manager/bookings` | Full booking queue with tabs (All / Pending / Confirmed / Completed), **Allocate** modal (machine + implement + operator + start time + hours), booking-details modal, and trip billing. |
| **Farmers** | `/manager/farmers` | Directory of farmers who have booked: fields, land holding (acres/bigha), booking counts, open jobs. Search by name/village/phone. Read-only. |
| **Operators** | `/manager/operators` | Operator roster with status (active / on duty / on leave), phone and hourly rate. Change status via modal. |
| **Resources** | `/manager/resources` | Fleet register (machines + implements): engine hours, service-due, status. **Add new resource**. Freeing an allocated machine forces you through the billing flow first. |
| **Small Tools** | `/manager/tools` | Walk-in tool counter (no signup): allocate a sprayer/pump with a **₹1,000 deposit**, track return date, add extra days, and **bill on return with a printable receipt**. Rent history table. |
| **Billing & Payment** | `/manager/billing` | Farmer invoices (khata) **and** a separate **Operator Billing** section. See 5.3. |
| **Outbox & Alerts** | `/manager/outbox` | Hindi SMS/WhatsApp outbox viewer with status filters (queued / sent / failed). Read-only. |
| ~~Job Logs~~ | ~~`/manager/job-logs`~~ | Built but **disabled in routing**. Job logs are still created via the API. |

### 5.3 Billing & Payment page (shared)

- **Farmer invoices (khata):** 3 KPIs (total billed / received / due), search by farmer/phone/invoice/
  booking, filter All / Unpaid / Paid, invoice table (total, paid, balance, status), and a **Record
  Payment** modal (cash / UPI / bank; blocks overpayment).
- **Operator Billing (separate section):** one row per billed trip — **Operator · Trip (BK-#) · Date ·
  Hours/Days · Total Amount · Status**. Clicking a row opens a detail modal with the trip id, date,
  service, farmer, hours/days (per-acre shows "**hours counted (12 / day)**"), rate, total and a
  **Mark as paid** button; the header shows **due to operators**.

### 5.4 Farmer portal — `/farmer`

| Page | Route | What it does |
|---|---|---|
| **Onboarding** | `/farmer/onboarding` | First-run: add the first field/address (or skip). Shown only when the farmer has no fields. |
| **Home** | `/farmer` | Greeting, action-required banner, big New Booking / View Bookings cards, current booking with ETA countdown (machine) or pickup note (tool), "Talk to AI" / "Call Controller", proposal review modal. |
| **Book** | `/farmer/book` | Multi-step booking: date & time → resources (types, quantity steppers, billing quantity, tools) → address → review & send. Supports editing drafts and confirming AI-call drafts. No prices shown. |
| **Bookings** | `/farmer/bookings` | Tabs Active / Drafts / History; per-booking actions (Review, Edit/Send draft, Cancel, Reorder), proposal accept/reject, call controller. |
| **Settings** | `/farmer/settings` | Edit name (phone read-only), manage addresses, appearance (mobile), logout. |

The farmer portal is wrapped by `FarmerProvider` (loads profile, fields, bookings, changes, catalogues,
settings; language + theme) and `FarmerLayout` (sidebar on desktop, bottom nav on mobile). Language
defaults to **Hindi**; light/dark theme supported.

### 5.5 Auth & landing

- **Login** (`/login`): phone → OTP (Supabase), then role-based redirect; blocked screen for roles with
  no web portal.
- **Signup** (`/signup`): self-service **farmer** registration (phone OTP → creates `profiles` +
  `farmers` rows). Role is hardcoded to `farmer`; staff/owner are created server-side only.
- **Landing** (`/`): marketing page (Hero, Before/After, Services, Modules, Farmer App, Controller
  Dashboard, Fleet Health, Advisory, Analytics).

### 5.6 Voice booking agent (phone)

A farmer can book by **calling the business number**. The call goes **Exotel → LiveKit SIP → a LiveKit
Agents worker** (`voice/`). The agent talks to the backend over `WS /agent/ws` and turns the call into a
**draft booking** that staff confirm on the Bookings screen.

- **Pipeline:** STT → LLM → TTS over LiveKit. The agent greets a **known farmer by name** (matched on the
  last 10 phone digits) and collects service, date, village, field size + unit, and crop.
- **Speech-to-text:** **Soniox** by default (accurate on short Hindi answers), or **Deepgram** / **Gnani**
  (`STT_PROVIDER`). Village, machine and crop names are biased via keyterms, and near-misses from speech
  recognition (e.g. "सामवेर") are matched to the right village.
- **Text-to-speech:** Gnani Timbre, with an automatic **fallback to a LiveKit voice** (Cartesia) when Gnani
  is busy or fails; the LLM likewise has a **fallback chain** across models so one slow model can't stall a call.
- **Never leaves a farmer in silence:** a **silence guard** re-prompts, repeats the last question, or ends the
  call politely after repeated no-answers; VAD and turn-endpointing are tuned for phone audio.
- **Reliable dates:** the next 31 days are injected as a Hindi lookup table so the model never computes
  "कल"/"परसों" itself; a past date is rejected and re-asked.
- **Reads back** the whole booking in one spoken sentence, then `save_booking` sends a **draft** (never a
  confirmed booking). Units and crops are normalised (bigha/acre, wheat/soybean) before saving.
- Phone-created drafts (with transcript) appear **live** on the manager **Bookings** screen with a
  "Phone call" badge, refreshed over Supabase Realtime.

---

## 6. Business logic & rules

### Booking lifecycle
```
draft → confirmed → in_progress → done → billed
   └── (staff propose a change) → awaiting_farmer ── accept → confirmed
                                                 └─ reject → cancelled
```
- **Allocation needs** (a service's required machine + implement):
  rotavator → tractor + rotavator · seed drill → tractor + seed drill ·
  harvester → harvester only · straw reaper → tractor + straw reaper.
- **Confirming** a draft assigns machine/implement/operator, computes travel time into the slot, sets
  `dispatch_at` / `scheduled_start` / `scheduled_end`, and sets the operator `on_duty`, machine `allocated`.
  A booking with a machine `under_repair` cannot be confirmed.
- **No double booking:** enforced at the DB level with `btree_gist` `EXCLUDE` constraints on the `slot`
  (`tstzrange`) — one each for machine, implement and operator (confirmed + in-progress rows). A clash
  returns HTTP 409.
- **Finishing a job** adds `end_hours − start_hours` to the machine's engine hours.

### Rates (stored in `app_settings`)
| Service | Rate key | Default | Unit |
|---|---|---|---|
| Rotavator | `rotavator_rate_paise` | ₹1,000 | per hour |
| Seed drill | `seed_drill_rate_paise` | ₹900 | per acre |
| Harvester | `harvester_rate_paise` | ₹2,000 | per acre |
| Straw reaper | `straw_reaper_rate_paise` | ₹1,200 | per acre |
| Small tool | `small_tool_daily_rate_paise` | ₹300 | per day |
| Diesel | `diesel_price_per_litre_paise` | ₹95 | per litre |

Also tunable settings: travel minutes (same village / same cluster / other cluster), `diesel_anomaly_factor`
(default 1.5), `late_charge_per_day_paise`, plus small-tool deposit (`₹1,000`). Rates and thresholds are
edited via `PUT /settings/{key}` (owner only). No GST.

### Farmer billing (from the job log, never the estimate)
`gross_paise = round(quantity × rate_paise)`, where quantity is **hours** (`end_hours − start_hours`) for
the rotavator and **acres** (`area_acres`) for the others. Invoice = `gross − discount`; payments are
recorded against the invoice and the balance comes from `v_invoice_balances`.

### Operator billing (payables)
When a trip is billed, an **operator payable** is recorded automatically (one row per trip) — the agency
owes its operator for the work:
- **Rate:** `operators.hourly_rate_paise` (default **₹150/hour**).
- **Hourly services (rotavator):** paid straight off the trip hours → `hours × ₹150`.
- **Per-acre services:** paid **by the day, where 1 working day = 12 hours** →
  `days = max(1, ceil(hours / 12))`, `amount = days × 12 × ₹150`. The UI shows "12 / day counted".
- Hours come from the job log (`end_hours − start_hours`), falling back to the booking estimate, then to
  one working day. A trip with **no operator assigned** produces no payable.
- Status is **due** until settled; `POST /operator-bills/{id}/pay` marks it **paid** and stamps `paid_at`.
- Payables also feed the **owner dashboard**: the accrued operator cost is subtracted from month/today net
  profit, and the outstanding total is shown as **Due to operators** alongside the Revenue-by-Service card.

### Payments & khata
Invoices with payments produce a running khata balance. Payment methods: **cash / upi / bank**. KPIs on the
Billing page are recomputed from the currently filtered rows.

### Small tools (walk-in)
- Fixed **₹1,000 deposit**; **₹300/day** hire. No signup — just name + 10-digit mobile.
- `plannedDays` = whole-day span (same day = 1). Return bill = `(planned days + extra days) × daily rate`.
- Return prints a receipt; the small-tool rental is stored in `small_tool_rentals` for history.
- A damaged tool goes to `repair` before it is available again.

### Fleet health
- **Service due:** flagged when `engine_hours ≥ next_service_hours − 20` (default next service 250 hrs).
- **Breakdowns:** a report sets the machine `under_repair` at once and lists waiting farmers; a booking can
  be **reassigned** to another machine with a notification.
- **Spares:** low-stock when `stock ≤ min_stock`; zero stock raises a critical banner.
- **Diesel anomaly:** a log is flagged when its litres/hour far exceeds the machine's average
  (`> anomaly_factor × average`).

### Dispatch extras
- **Travel time** is added to a booking's slot using per-village/cluster minute settings.
- **Smart batching:** when a request comes in, look for an active/scheduled booking with the same service
  in the same village cluster finishing today/tomorrow and suggest a slot (queues a Hindi message).
- **Outbox:** queued Hindi SMS/WhatsApp messages to farmers.

### Money
All amounts are stored and computed as **integer paise** (₹1 = 100 paise). Helpers `paiseToRupees` /
`rupeesToPaise` live in `web/src/lib/format.js`.

---

## 7. Data model (key tables)

| Table | Purpose / notable columns |
|---|---|
| `profiles` | App user (owner/staff/operator/farmer); `id` = Supabase user id |
| `villages` | `name`, `bigha_to_acre`, `cluster_id` |
| `farmers` / `farmer_fields` | Farmer + their fields (`area_acres`, `original_bigha`, crop, lat/lng) |
| `machines` | Fleet (tractor/rotavator/seed_drill/harvester/straw_reaper); `engine_hours`, `next_service_hours`, `status`, EMI/subsidy |
| `operators` | `status`, `hourly_rate_paise` (₹150), `profile_id` |
| `bookings` | Central trip/request: farmer, service, allocations, `slot` (`tstzrange`), quantities, `status` |
| `job_logs` | One per booking: `start_hours`, `end_hours`, `area_acres`, photo, confirmation |
| `calls` | Voice calls (`direction`, transcript, status) |
| `invoices` / `payments` | Farmer khata; view `v_invoice_balances` computes paid/due |
| `operator_billing` | Operator payables per trip (unit, hours, rate, amount, status) |
| `small_tools` / `small_tool_rentals` | Live tool register + completed rental bills |
| `diesel_logs`, `breakdowns`, `repairs`, `spare_parts`, `spare_usage` | Fleet health |
| `outbox` | Queued Hindi SMS/WhatsApp |
| `app_settings` | Rates & thresholds (key/value) |

Schema lives in **`server/sql/`** as numbered, re-runnable files applied in name order by `python seed.py`.
**Never drop the shared database** — add a new numbered SQL file for any change.

---

## 8. API reference

All routes send `Authorization: Bearer <Supabase access token>`. Roles shown are enforced by `require(...)`.

**Health & auth**
```
GET  /health
POST /auth/login            phone + password → token
GET  /auth/me               current user + role (+ farmer_id)
POST /auth/farmer-signup    phone + 6-digit PIN → creates/links farmer
```

**Catalog**
```
GET  /villages                GET /settings                PUT /settings/{key}   (owner)
```

**Farmers**
```
GET  /farmers      GET /farmers/booked      GET /farmers/{id}
POST /farmers      POST /farmers/{id}/fields
```

**Bookings & schedule**
```
GET  /bookings           POST /bookings
POST /bookings/{id}/confirm
GET  /schedule
```

**Jobs**
```
GET  /jobs      POST /jobs/start      PATCH /jobs/{id}/finish
```

**Billing**
```
GET  /invoices                     POST /invoices
POST /invoices/from-job/{job_id}   POST /payments
GET  /operator-bills               POST /operator-bills/{id}/pay
```

**Fleet & operators**
```
GET/POST /machines        PATCH /machines/{id}/status      POST /machines/{id}/breakdown
GET  /fleet/health        POST /breakdowns/{id}/reassign   POST /repairs
GET  /spares              POST /spares/{id}/use
GET  /operators           PATCH /operators/{id}/status
```

**Tools**
```
GET  /tools               POST /tools/rentals              PATCH /tools/rentals/{id}/return
GET  /tools/small         GET  /tools/small/rate           GET  /tools/small/rentals
POST /tools/small/{id}/allocate
PATCH /tools/small/{id}/extra-days     PATCH /tools/small/{id}/return
```

**Diesel & dashboards**
```
GET/POST /diesel          GET /dashboard      GET /dispatch
```

**Owner console (`/admin/*`, role `owner` | `staff`)**
```
GET  /admin/dashboard      owner KPIs: revenue, net profit, EMIs, subsidy,
                           operator payables, revenue by service
GET  /admin/financials     invoice summary, payment-mode split, operator payroll
GET  /admin/fleet-health   breakdowns, service-due, spares, diesel anomalies
GET  /admin/reports        daily/weekly KPIs, seasonal + village share, highlights
```

**Farmer app (`/farmer/*`, role farmer)**
```
GET/PATCH /farmer/profile
GET/POST  /farmer/fields     PATCH/DELETE /farmer/fields/{id}
GET/POST  /farmer/bookings   PATCH /farmer/bookings/{id}
POST /farmer/bookings/{id}/accept | /reject | /cancel
```

**WebSocket**
```
WS   /agent/ws     voice agent: hello → transcript → booking (draft) → ended
```

---

## 9. Testing

```
cd server
python -m tests.smoke     # creates its own test data and deletes it afterwards
```
`server/tests/money.py` asserts the paise/rupee helpers.

---

## 10. Conventions & rules

- **Never commit `.env*` files or keys.** Secret/service-role keys stay in `server/.env`; the apps get the
  publishable (anon) key only.
- **Never add Claude as a commit co-author.**
- **Never drop the shared Supabase database.** Schema changes are numbered, re-runnable SQL files in
  `server/sql/` (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`) applied by `python seed.py`. Tell the team when you add one.
- Writes go through FastAPI; clients never write to tables directly. Every client-visible table has RLS on
  with a select policy.
- Money is always integer paise.
- Android APK is entirely new — do not reuse Unveil's app.
