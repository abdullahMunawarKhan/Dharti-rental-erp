# Abdullah: job log, billing, tools, Fleet Health, dashboard API

You own the backend for everything that happens **after a booking is confirmed**: the job, the bill, the
payment, tool rentals, machine health, and the numbers on the owner's dashboard. You write **FastAPI routes**
in `server/`.

Read first: `SPEC.md` and the problem statement linked at its top (Notion, including the subpage
"database tabel schema").

Who else is working:
- **Sarthak:** Supabase setup (schema, login, RLS, realtime), server core (farmers, bookings, scheduling),
  voice agent, mobile farmer app.
- **Sanskar:** the web app. He builds screens on top of your endpoints, so finish the endpoints he needs first.

---

## Done so far (tracked from Abdullah's git history)

Branch `abdullah`, HEAD `a64bd00` (26–27 Dec). Every commit below is authored by Abdullah:

| Commit | Date | What it delivers |
|---|---|---|
| `2ff00db` | 26 Dec | `app/models_ops.py`; first cut of `routers/fleet.py`, `jobs.py`, `tools.py` (machine / operator lists) |
| `3d1a81a` | 26 Dec | `routers/billing.py` (invoices + payments), `diesel.py`, full Fleet Health in `fleet.py`, tool-return billing — **steps 3–6** |
| `b68270f` | 26 Dec | `routers/dashboard.py`, `tests/money.py`, `docs/progress.md` — **step 7 + tests** |
| `6a063ed` | 26 Dec | farmer-app backend `routers/farmer_app.py` + farmer dashboard web build (extra) |
| `a64bd00` | 27 Dec | staff console wired to the real database: bookings, dispatch, operators, resources, small tools, the Billing page **and operator billing**, receipts; SQL `003`–`007` |

Step checklist (original spec in §4):

- [x] **Step 1 — lists.** `GET /machines`, `GET /operators`, `PATCH /machines/{id}/status`; `under_repair` → 422 in `bookings.check_machine`.
- [~] **Step 2 — job log (partial).** `GET /jobs`, `POST /jobs/start`, `PATCH /jobs/{job_id}/finish` (route names differ from the plan; one log per booking → 409). **Not yet:** engine-hours accrual on finish, invoice + booking `billed` inside the finish transaction, Supabase Storage photo upload + signed URL, `POST /jobs/{id}/farmer-confirm`.
- [x] **Step 3 — invoices & payments.** `GET /invoices` (from the balance view), `POST /invoices`, `POST /invoices/from-job/{job_id}`, `POST /payments` (refuses overpayment). `release_booking()` sets `billed` and frees machine / implement / operator.
- [x] **Step 4 — diesel.** `GET /diesel`, `POST /diesel` (`cost = litres × diesel_price_per_litre_paise`).
- [x] **Step 5 — small tools.** `GET /tools`, `POST /tools/rentals`, `PATCH /tools/rentals/{id}/return`, plus `GET/POST/PATCH /tools/small*` (allocate, extra-days, return, rate).
- [x] **Step 6 — Fleet Health.** `POST /machines/{id}/breakdown` (sets `under_repair` + Hindi outbox), `GET /fleet/health`, `POST /breakdowns/{id}/reassign`, `POST /repairs`, `GET /spares`, `POST /spares/{id}/use`.
- [x] **Step 7 — dashboard.** `GET /dashboard` (income / dues per machine & village, net profit, today's counts) and `GET /dispatch`.
- [~] **Done when — tests.** `tests/money.py` exists; the exact rupee assertions from §5 still need to be enforced.

**Extra, beyond the plan:** operator billing (₹150/hr, 12 hrs/day for per-acre services) → `sql/007_operator_billing.sql`, `GET /operator-bills`, `POST /operator-bills/{id}/pay`, shown as its own section on the Billing page; farmer-app backend `farmer_app.py`; the whole staff console and receipts in `web/`.

**Uncommitted in the working tree** (modified, not yet committed): `README.md`, `server/seed.py`, `web/src/index.css`, `web/src/manager/pages/OutboxAlerts.jsx`.

---

## 0. Decisions already made, and why (do not undo these)

These were discussed and agreed on 26 Dec. If you or your AI assistant think one of them is wrong, ask Sarthak
first instead of changing it.

| Decision | Why |
|---|---|
| **Supabase hosts the database, login, live updates and photos.** One new project for this app (never Unveil's). | The web app and the mobile app must show the **same data, live**: when staff confirm a booking, the farmer's app updates instantly. Supabase gives login + Postgres + Realtime + Storage in one place. |
| **We keep FastAPI.** All writes (confirm, start/finish job, bill, payment, tool return, breakdown) go through FastAPI routes. The apps never write to tables directly. | The rules must be correct and in one place: double booking, billing from the job log, refunds, locking broken machines. If the apps wrote directly, the web app and mobile app would each repeat that logic, and anyone with the public key could bypass it. FastAPI also holds the secret keys (Supabase secret key, LiveKit) and the voice agent's link (`/agent/ws`). |
| **The apps read live data from Supabase Realtime; RLS decides who sees which rows.** | Realtime gives "live" for free. RLS (row-level security) makes sure a farmer only receives his own rows, even though the public key is inside the app. |
| **The schema is SQL-first: `server/sql/001_schema.sql`.** It is the Notion "database tabel schema", corrected. SQLAlchemy models only *map* existing tables; `create_all` is not used for new tables. | The Notion schema was better than our first plan (`app_settings`, `farmer_fields`, khata view, fleet tables), but it was missing things the demo needs: the double-booking constraint, RLS, farmer login, a calls table, the `awaiting_farmer` status. One SQL file is the single source of truth for everyone. |
| **The database is shared by the whole team. Never drop it.** Schema changes are new numbered SQL files in `server/sql/`, written to be safe to run twice. | Dropping or recreating tables would wipe everyone's data. |
| **Rates and charges live in the `app_settings` table**, not in code. | The owner can change them, and late charge / straw reaper rate / diesel price are not given in the problem statement. |
| **Operators have no login for now.** Staff log job start/finish, diesel and breakdowns on the operator's behalf. Operator screens come later. | Saves time for the hackathon. The schema already has `operators.profile_id` so operator login can be added later without changes. |
| **Money is integer paise everywhere.** ₹1,000 = `100000`. | No rounding errors in bills, dues and refunds. |

## 1. Get the server running

```
cd server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env                   then fill in the Supabase values Sarthak sends you privately
uvicorn app.main:app --reload
```
API docs: http://localhost:8000/docs. Never commit `.env`. The Supabase secret key stays in `server/.env`,
never in the web or mobile app.

The server already runs on Supabase (login, schema, demo data). In Swagger, call `POST /auth/login` with staff
`9000000002` / `demo1234`, then "Authorize" with the token. `python -m tests.smoke` checks everything works; it
creates its own test data and deletes it afterwards. Copy its style for `tests/money.py`.
Note: the Supabase project is in Tokyo, so each database round trip is slow (~100+ ms). Keep queries per request
few (load what you need in one query, avoid loops of queries).

## 2. How the code works (copy these patterns)

- `server/sql/001_schema.sql`: **all tables, constraints, RLS policies and the realtime list.** Your tables are
  already defined there: `job_logs`, `diesel_logs`, `tools`, `tool_rentals`, `invoices`, `payments`,
  `breakdowns`, `repairs`, `spare_parts`, `spare_usage`, `outbox`, view `v_invoice_balances`. Their RLS read rules
  and realtime are also already there. You do not need to write SQL unless you add a column.
- `app/models.py` (Sarthak): SQLAlchemy models for the core tables (profiles, farmers, villages, machines,
  operators, calls, bookings, app_settings).
- **Your models go in a new file `app/models_ops.py`**, mapping your tables exactly as the SQL defines them.
  Import it in `main.py`. Separate files = no merge conflicts with Sarthak.
- `app/routers/bookings.py`: the pattern for a router: Pydantic `...In` / `...Out` models, `Depends(get_db)`,
  `HTTPException` with a clear message, `IntegrityError` turned into 409/422. Put your routes in new router files
  and register them in `main.py`.
- `app/security.py`: `require("owner", "staff")` protects a route by role and returns the logged-in user. After the
  Supabase move it checks Supabase tokens instead, with the same interface, so you never deal with login yourself.
  For now all your routes use `require("owner", "staff")`.
- Settings: read them from `app_settings` (a small helper like `setting(db, "late_charge_per_day_paise")`).
- If you need a new column: add a file like `server/sql/020_add_x.sql` with `ALTER TABLE ... ADD COLUMN IF NOT
  EXISTS ...`, update your model, and tell the team.

## 3. Rules you must get right

- **Bill from the job log, never from the booking estimate.**
- Rates (no GST), from `app_settings`:

  | Service | Setting | Measured from the job log |
  |---|---|---|
  | rotavator (tractor + rotavator, operator and diesel included) | `rotavator_rate_paise` ₹1,000 / hour | `end_hours - start_hours` |
  | seed_drill | `seed_drill_rate_paise` ₹900 / acre | `area_acres` |
  | harvester | `harvester_rate_paise` ₹2,000 / acre | `area_acres` |
  | straw_reaper | `straw_reaper_rate_paise` ₹1,200 / acre (assumed, not in the problem statement) | `area_acres` |
  | small tools | `small_tool_daily_rate_paise` ₹300 / day | days kept, rounded up, minimum 1 |

  `gross_paise = round(quantity * rate)`. Group members get `group_discount_percent` off:
  `discount_paise`, and `amount_paise = gross_paise - discount_paise`.
- Tool deposit `tool_deposit_paise` (₹1,000). **Refund = deposit − late charge − damage**, never below 0. If late
  charge + damage is more than the deposit, the rest is added to that rental's invoice as a due.
- Finishing a job **adds `end_hours - start_hours` to `engine_hours`** of every machine on the booking that has
  `has_engine = true` (tractor, harvester).
- A machine with `status = 'under_repair'` **cannot be assigned** to a booking.
- One invoice per booking and per tool rental (the schema has unique constraints, so a double bill is refused).

## 4. What to build, in this order

### Step 1: lists Sanskar needs right away (small) — DONE
- `GET /machines`: id, name, type, has_engine, engine_hours, next_service_hours, status.
- `GET /operators`: rows from the `operators` table (id, name, phone, status).
- In `check_machine()` in `bookings.py`: an `under_repair` machine gives 422 "Machine is under repair".
  Tell Sarthak (it is his file).

### Step 2: job log (staff logs on behalf of the operator) — PARTIAL
Table `job_logs`. Routes (owner, staff):
- `POST /jobs/{booking_id}/start`: booking must be `confirmed`. Body: `start_hours`. Uses the booking's operator.
  Sets booking `in_progress`.
- `POST /jobs/{booking_id}/finish`: booking must be `in_progress`. Body: `end_hours` (≥ start_hours),
  `area_acres` (required for per-acre services), optional photo (multipart). Upload the photo to the private
  Supabase Storage bucket `job-photos` as `jobs/{booking_id}.jpg` with the server's Supabase client, store the
  path in `photo_path`. In **one transaction**: save the log, add engine hours, create the invoice (step 3), set
  booking status `billed`.
- `POST /jobs/{booking_id}/farmer-confirm`: sets `farmer_confirmed_at`.
- When a photo is read, return a signed URL (it is a private bucket).

### Step 3: invoices and payments (the khata) — DONE
Tables `invoices`, `payments`, view `v_invoice_balances` (paid and due per invoice).
- `GET /invoices?farmer_id=&unpaid=true`: from the view.
- `POST /payments` body: invoice_id, amount_paise, method `cash | upi`. Refuse more than the due amount.

### Step 4: diesel — DONE
Table `diesel_logs`. `POST /diesel` body: machine_id, litres, optional booking_id.
Cost = litres × `diesel_price_per_litre_paise`.

### Step 5: tool rentals (self-pickup, no delivery) — DONE
Tables `tools`, `tool_rentals`.
- `POST /tools/{id}/checkout` body: farmer_id, due_at, optional booking_id, condition_out. Tool must be `available`.
- `POST /tools/{id}/return` body: damage_paise, condition_in, note. Late days = full or part days after `due_at`,
  late charge = days × `late_charge_per_day_paise`. Save late_charge_paise and refund_paise, create the invoice
  (rent ₹300 × days kept, plus any amount the deposit did not cover). A damaged tool goes to status `repair`
  (Fleet Health repair queue), otherwise `available`.
- `GET /tools`.
- Voice calls for small tools create a draft booking with `service = 'small_tool'`. Staff turn it into a
  checkout with `booking_id` set; then mark that booking `done`.

### Step 6: Fleet Health — DONE
Tables `breakdowns`, `repairs`, `spare_parts`, `spare_usage`, `outbox`.
- `POST /machines/{id}/breakdown` (staff reports it for the operator): creates the breakdown and **sets the
  machine `under_repair` at once**. Returns the farmers waiting on that machine (its future confirmed bookings).
- `GET /fleet/health` returns everything the Fleet Health tab shows:
  1. open breakdowns, each with its waiting farmers
  2. service due list sorted by `next_service_hours - engine_hours` (negative = overdue)
  3. spares at or below `min_stock`
  4. diesel anomalies: jobs where litres ÷ hours > `diesel_anomaly_factor` × that machine's average
- `POST /breakdowns/{id}/reassign` body: `to_machine_id`. Moves the broken machine's future confirmed bookings
  to the other machine (the database refuses overlaps; return which moved and which could not), and adds one
  Hindi `outbox` row per affected farmer (category `breakdown`), e.g.
  "नमस्ते {name} जी, मशीन खराब होने के कारण आपकी बुकिंग अब {machine} से होगी। टीम जल्द समय बताएगी।"
- `POST /repairs` (cost_paise, optional spares used, which lowers stock). Resolving a breakdown sets the machine
  back to `available`.
- `GET /spares`, `POST /spares/{id}/use`.
- **Demo data** (add to the seed, coordinate with Sarthak): harvester-1 **80 engine hours past service**, belt
  stock 0, three confirmed bookings on harvester-1 for the coming days.

### Step 7: dashboard — DONE
`GET /dashboard` (owner, staff):
- income (payments received) and dues, **per machine** and **per village**
- **net profit per machine** = invoiced revenue − diesel cost − repair costs − spare costs
  (+ `loan_emi_paise` per month if you have time)
- Attribution: rotavator revenue goes to the tractor; seed drill, harvester and straw reaper revenue goes to
  the implement / harvester.
- today's counts: drafts waiting, jobs in progress, machines under repair.

## 5. Done when
`tests/money.py` is written (`b68270f`), same style as `tests/smoke.py`. The database is shared, so the test
creates its own farmer, bookings and tools and checks only those. Confirm it proves (tighten the assertions
where they are still loose):
1. A 3.5-hour rotavator job bills exactly `350000` paise; a 2.5-acre seed drill job bills `225000`.
2. A payment reduces the due; overpaying is refused.
3. A sprayer kept 3 days, returned 2 days late with ₹200 damage: rent `90000`,
   refund = `100000 − 2 × late_charge − 20000`.
4. Breakdown on harvester-1, then confirming a new booking on it gives 422; reassign moves its bookings and
   queues Hindi outbox rows.
5. The dashboard totals change by exactly the invoices and payments the test created.

Demo path you power: confirm → **job start/finish → bill → payment → dashboard**, then the 30-second Fleet
Health demo (breakdown → red alert, "Belt stock: 0", 3 farmers waiting → reassign to harvester-2 → Hindi alert).

## 6. Git
Repo: https://github.com/abdullahMunawarKhan/Dharti-rental-erp (being set up with `server/`, `voice/`, `web/`,
`android/`, `docs/`). Work on your own branch, commit from your own account, open pull requests into `main`.
Never commit `.env*` files or keys.

Current state: on branch `abdullah`, HEAD `a64bd00`; `main` is at `e1bbbd5` (merge of the frontend into
`web/`). `a64bd00` is **not merged into `main` yet** — open the PR when ready.
