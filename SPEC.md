# Dharti Agri Rentals: build spec

A new, separate app. It reuses Unveil's voice and server code. Judges have confirmed reuse is allowed (as reported by the team).

Problem statement and team notes: https://platinum-pea-e64.notion.site/Dharti-Agri-Rentals-442238eb89da80eb9f5ce344538c1123
(subpages: "farmer dashboard", "controler dashboard").

Business: about 1,200 farmers in 40 villages near Indore. 10 operators, 8 tractors, 5 seed drills,
2 combine harvesters, 2 straw reapers, and a separate store of small tools. Crops: soybean (monsoon), wheat (winter).

## 1. Stack and the two apps
- Backend: FastAPI + SQLAlchemy, on a **new Supabase project made for this app** (never Unveil's):
  Postgres, Auth (login), Realtime (live updates), Storage (job photos). See section 1a.
- **Web app** (React + Vite + Tailwind): built for the rental business (owner, staff, operator).
  Dashboard, dispatch, bookings, schedule, billing, tools, Fleet Health.
- **Mobile app** (new Android APK): built for farmers. Booking, status, bills.
- **Operators: no login for now.** Staff record job start/finish, diesel and breakdowns for them on the web app.
  Operator screens come later.
- Both apps accept every role; each is designed around its main users.
- Android stack: React Native with Expo suggested (shares React habits with web). Not a WebView of the web app.
- Voice: LiveKit Agents (Python), Gnani Prisma and Timbre, LLM through LiveKit Inference
- Phone: Exotel number -> LiveKit SIP

## 1a. Data, login and live updates (Supabase)
Both apps and the server share one Supabase project, so everyone sees the same data, live.

```
web app ─┐   login: Supabase Auth (supabase-js)            ┌─ Supabase Auth
         ├── reads + writes: FastAPI, Bearer <Supabase token> ── FastAPI ── Supabase Postgres
mobile ──┘   live updates: Supabase Realtime (RLS decides who sees which rows)
voice agent ── /agent/ws on FastAPI (AGENT_LINK_SECRET, unchanged)
```

- **Login.** Supabase Auth, email + password under the hood, but users only type phone + password:
  the apps turn `9000000001` into `9000000001@dharti.app`. No SMS needed (SMS OTP in India needs DLT
  registration, not possible in the hackathon). Supabase passwords are at least 6 characters, so farmers get a 6-digit PIN.
- **Roles** live in our `users` table (`auth_id` = the Supabase user id; role owner | staff | operator | farmer).
  FastAPI checks the Supabase token (JWKS) and looks up the role, so `require("owner", "staff")` works as before.
- **Accounts** are created only by the server (Supabase Admin API with the secret key): staff and operators by
  `seed.py`, farmers by `POST /auth/farmer-signup` (links to an existing farmer row by phone, or creates one).
  No OTP means anyone could claim a number: acceptable for the demo only.
- **Writes go through FastAPI only.** Apps never insert or update tables directly, so double booking, billing and
  status rules stay in one place. RLS has select policies only; the server's database connection is the table owner.
- **Reads** go through FastAPI (it returns computed values like dues). **Realtime** tells the apps that something
  changed (e.g. a booking row); the app then refetches, or uses the row in the event.
- **RLS read rules:** owner and staff see everything; an operator sees his own bookings and jobs, all machines;
  a farmer sees only his own farmer row, fields, bookings, invoices, payments and tool rentals; anonymous sees nothing.
- **Live tables** (added to the `supabase_realtime` publication): bookings, calls, job_logs, invoices, payments,
  machines, breakdowns, tool_rentals, outbox.
- **Storage:** private bucket `job-photos`. The server uploads photos it receives; apps get signed URLs from the API.
- **Keys.** The publishable (anon) key may ship in the apps. The secret (service role) key and the database password
  live only in `server/.env`. Share them privately, never in Git or chat.
- **One shared database, so never drop it.** `create_all` only adds missing tables. Every other change (new column,
  RLS policy, realtime table) is a numbered, re-runnable SQL file in `server/sql/` (`IF NOT EXISTS`,
  `DROP POLICY IF EXISTS`), applied at server start in name order. Tell the team when you add one.

## 2. Repo layout
```
agri/
  server/   FastAPI app
  voice/    LiveKit agent (copied from Unveil)
  web/      React app (rental business)
  android/  new APK, built from scratch (farmers)
  SPEC.md
```

## 3. Reuse map (source: C:\Dev\Unveil)
Never copy `.env*` files into Git. Add `.env*` to `.gitignore` first and share keys privately.

| Unveil file | Action | Change |
|---|---|---|
| `livekit-agent/agent.py` | Adapt | Keep STT, TTS, turn detection, noise filter, SIP join, `end_call`. Replace `save_order` with `save_booking`. Remove guard, owner join and live report. |
| `livekit-agent/gnani_v3.py` | Copy | None |
| `livekit-agent/server_link.py` | Copy | None |
| `livekit-agent/instructions.py` | Rewrite | Keep the input cleaning helpers. New farmer booking prompt. |
| `backend/unveil/config.py` | Copy and trim | New agent name. Server URL = `http://localhost:8000`. |
| `backend/unveil/brain.py` | Trim | New `SYSTEM` prompt. Keep only what `agent.py` still imports. |
| `livekit-agent/bridge.py` | Reuse parts | `/agent/ws` handler, `number_key()`, token hashing. Put them in `server/`. |
| `livekit-agent/db.py`, `supabase/` | Drop | We use a new Supabase project through FastAPI; nothing of Unveil's Supabase |
| `livekit-agent/guard.py` | Adapt | Outbound callbacks to farmers after missed calls (see 4b) |
| `requirements-agent.txt` | Copy | Keep the pinned versions |
| `deploy/`, `android/`, `website/` | Drop | The agri APK is completely new |

## 4. Voice flow

### 4a. Inbound
1. Farmer calls the Exotel number, or taps "Call AI assistant" in the mobile app.
2. Agent (run on a laptop with `python agent.py dev`) answers in Hindi.
3. Server finds the farmer by the last 10 digits of the caller number.
4. Known farmer: greet by name, ask only for field, machine and date.
5. New farmer: ask name, village, field size and unit, crop, machine, date.
6. Agent reads the details back. Farmer says yes.
7. `save_booking` sends a `booking` event over `/agent/ws`.
8. Server saves it as `draft`. The mobile app shows a popup with Confirm and Edit. Staff confirm it.

Rules: never quote a final time or promise a machine. Say the team will confirm.

Every call is stored, even if it ends early. It appears as "call back needed".

`save_booking(name, village, field_size, unit, crop, service, preferred_date, notes)`

### 4b. Outbound
The owner can start an outbound call to a farmer from a missed or "call back needed" call. Same agent, same booking flow.

**Phone setup:** do not run `livekit-sip.sh` again for the same number. In the LiveKit dashboard, point the existing dispatch rule at the new agent name (for example `agri-booking`). Unveil stops answering until you point it back. Do not deploy from Unveil's `livekit.toml`.

## 5. Mobile app (farmers)
- Home: two big buttons, **Make booking** and **View bookings**. Hindi / English switch.
- Make booking: pick field, service, date; see which machines are free for each slot.
- **Call AI assistant** button (starts the voice flow above).
- View bookings: current bookings and past history.
- If staff change a request (date, machine, slot), the farmer sees the changes and **accepts or rejects** them.
- The controller's phone number is always shown, so the farmer can call to negotiate.
- After confirmation: estimated time the machine reaches the farmer's village.
- Small tools: no delivery time. The farmer collects them and enters the return date.
- Bills and dues (the khata replacement).
- Login: phone number + 6-digit PIN through Supabase Auth (no SMS OTP). First time: sign up with phone + PIN.
- Live: bookings, invoices and staff changes update on screen without refreshing (Supabase Realtime).

## 6. Web app (rental business)
- Dispatch: calls list ("call back needed", start outbound call), draft queue, confirm or propose changes.
- **Smart batching** suggestion card: when a request comes in for village X and service Y, look for an active or
  scheduled booking with the same service, in the same `village_cluster`, finishing today or tomorrow. Show
  "Tractor #2 + Seed Drill #1 is in Village X tomorrow (done 11 AM). Ask farmer to wait 1 day?" and a
  **Suggest tomorrow slot** button that queues a Hindi SMS/WhatsApp in the outbox.
- Schedule by date. Job log, billing, payments, tool rentals.
- **Fleet Health** tab with four widgets:
  1. Breakdown queue (red): active breakdowns, one click "Reassign queue to another machine & notify waiting farmers".
  2. Service due tracker: machines sorted by engine hours left before service (e.g. "Harvester #1: 80 hrs overdue").
  3. Spare parts mini-inventory (belts, oil filters, rotavator blades) with low-stock warnings before the season.
  4. Diesel anomaly feed: litres per hour far above the machine's normal rate.
- Owner dashboard: income and dues per machine and village, and **net profit per machine**
  (revenue minus diesel, spares and repair bills).

## 7. Database
**Source of truth: `server/sql/001_schema.sql`** (the Notion "database tabel schema", corrected: double-booking
constraint, RLS, farmer login, calls, villages with clusters, `awaiting_farmer`, booking change log).
Rates and charges live in the `app_settings` table. Operators have no login for now: staff log jobs for them;
`operators.profile_id` allows operator login later. The table below is the older overview.

| Table | Key columns |
|---|---|
| users | id, auth_id (Supabase user id), name, phone, role (owner, staff, operator, farmer) |
| villages | id, name, bigha_to_acre, cluster_id |
| farmers | id, name, phone (unique, last 10 digits), village_id, group_id, user_id |
| groups | id, name, discount_percent |
| fields | id, farmer_id, village_id, area_acres, crop (one farmer, many fields) |
| machines | id, type, name, engine_hours, next_service_hours, status (available, in_use, under_repair) |
| operators | id, user_id, wage_per_hour, available |
| calls | id, phone, farmer_id, direction (in, out), started_at, ended_at, transcript, status |
| bookings | id, farmer_id, field_id, service, tractor_id, implement_id, operator_id, slot, status, source (call, app, web), eta |
| booking_changes | booking_id, old, new, reason, by_user_id, at |
| job_logs | booking_id, start_hours, end_hours, area_acres, photo, farmer_confirmed_at |
| diesel_logs | machine_id, booking_id, litres, at |
| tools / tool_rentals | condition, deposit, due_at, returned_at, damage |
| breakdowns | machine_id, booking_id, reported_by, note, at, resolved_at |
| repairs | machine_id or tool_id, breakdown_id, cost, note, at |
| spare_parts | name, machine_type, stock, min_stock |
| spare_usage | spare_part_id, repair_id, qty, cost |
| invoices / payments | booking_id, amount, method, status |
| outbox | phone, message_hi, status |
| advisories | village_id or cluster_id, text_hi, text_en, source (weather, govt), at |

Booking status: `draft -> confirmed -> in_progress -> done -> billed`, or `cancelled`.
When staff change a draft: `draft -> awaiting_farmer`; the farmer accepts (`-> confirmed`) or rejects (`-> cancelled`).

## 8. Rules that must be correct
- **No double booking.** Use `btree_gist` and an `EXCLUDE` constraint on `slot` (`tstzrange`), one each for tractor, implement and operator. Apply only to confirmed and in-progress rows.
- A machine that is `under_repair` cannot be assigned. A breakdown report sets it at once.
- Slot includes travel time between villages (a fixed minutes table is enough).
- Seed drill needs a tractor. Rotavator work needs a tractor.
- Fair order: by request time. Any manual jump needs a reason and is logged.
- Rates: rotavator 1000/hour (operator and diesel included), seed drill 900/acre, harvester 2000/acre, small tools 300/day. No GST.
- Pricing units: per hour, per acre, per day.
- Bill from the job log, never from the booking estimate.
- Finishing a job adds (end_hours - start_hours) to the machine's engine_hours.
- Tool deposit 1000. Refund = deposit - late charge - damage. A damaged tool goes to repair before it is available again.
- Late charge per day, group discount, diesel anomaly threshold and spare low-stock levels are not given in the problem statement. Make them settings.
- Money is stored as integers (paise).
- Every table a client can see has RLS turned on with a select policy. Clients never write to tables directly.

## 9. API
Login itself is Supabase Auth (in the apps). Every FastAPI call sends `Authorization: Bearer <Supabase access token>`.
```
POST /auth/farmer-signup    GET /auth/me
WS   /agent/ws
GET  /calls                 POST /calls/{id}/callback
GET  /farmers               POST /farmers
GET  /bookings              POST /bookings
POST /bookings/{id}/confirm POST /bookings/{id}/propose
GET  /bookings/{id}/batch-suggestion
GET  /schedule?date=        GET  /availability?service=&date=
POST /jobs/{id}/start  POST /jobs/{id}/finish  POST /jobs/{id}/farmer-confirm
POST /diesel
POST /tools/{id}/checkout   POST /tools/{id}/return
GET  /invoices              POST /payments
GET  /dashboard
POST /machines/{id}/breakdown
GET  /fleet/health          POST /breakdowns/{id}/reassign
GET  /spares                POST /spares/{id}/use
GET  /me/bookings  POST /me/bookings  POST /me/bookings/{id}/accept  POST /me/bookings/{id}/reject
GET  /me/invoices  GET /me/tool-rentals
GET  /advisories?village=
GET  /settings              PUT  /settings/{key}
```

## 10. Team plan
| Person | Owns |
|---|---|
| Sarthak | Supabase setup (auth, RLS, realtime, storage), voice agent and `/agent/ws`, outbound callbacks, server core, scheduling, conflict checks, farmer signup and `/me/*`, mobile app (farmers first, then operators) |
| Abdullah | Job log, billing, payments, tools, Fleet Health, dashboard API |
| Sanskar | Web app |

Each person commits from their own Git account.

## 11. Order and "done when"
1. Skeleton: Supabase login works for every role, tables and RLS are in place, all three can run it,
   and a change made on the web shows up live in the mobile app.
2. Booking: two overlapping confirms for one tractor, the second is refused.
3. Voice: a real call creates a draft booking on screen.
4. Job to bill: hour readings produce the right amount.
5. Tools: a late, damaged return shows the right refund.
6. Dashboard: income and dues per machine and village.
7. Fleet Health: breakdown on Harvester #1 -> under repair, waiting farmers listed, reassign to Harvester #2, Hindi alert preview.
8. Farmer app: book, see status, accept or reject a staff change.
9. Smart batching suggestion and outbound callbacks.
10. If time: weather and government advisories per village, net profit per machine, straw reaper follow-up.

Demo path: call -> draft -> confirm -> job -> bill -> payment -> dashboard, then the 30-second Fleet Health demo.
