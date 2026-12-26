# Dharti Agri Rentals — Progress

Last updated: 2026-12-26 · Branch: `abdullah` · HEAD: `2ff00db`

The FastAPI server boots and `/health` returns `{"ok": true}`. Steps 3–6 (invoices & payments, diesel,
tool-return billing, Fleet Health) are built and compile clean, but are **not committed yet**.
Two owners: **Sarthak** (server core + Supabase) and **Abdullah** (ops backend: jobs, billing,
tools, Fleet Health, dashboard); **Sanskar** builds the web app. See `docs/abdullah.md` and
`docs/sanskar.md` for the agreed scope.

---

## 1. Done

### Server core & Supabase — Sarthak
- [x] SQL-first schema: `server/sql/001_schema.sql` (+ `002_hardening.sql`, `010_seed_demo.sql`).
- [x] Supabase Auth login (phone → `phone@dharti.app`), role read from `profiles`.
- [x] Core models in `app/models.py` (profiles, villages, farmers, fields, machines, operators, calls, bookings, settings).
- [x] Routers: `auth`, `catalog`, `farmers`, `bookings`, `agent_ws` (voice agent).

| Method | Path | Owner |
|---|---|---|
| POST | `/auth/login` | Sarthak |
| GET | `/auth/me` | Sarthak |
| POST | `/auth/farmer-signup` | Sarthak |
| GET | `/villages` | Sarthak |
| GET | `/settings` · PUT `/settings/{key}` | Sarthak |
| GET | `/farmers` · GET `/farmers/{id}` · POST `/farmers` · POST `/farmers/{id}/fields` | Sarthak |
| GET | `/bookings` · POST `/bookings` · POST `/bookings/{id}/confirm` | Sarthak |
| GET | `/schedule?date=` | Sarthak |
| WS | `/agent/ws` | Sarthak |

### Ops backend — Abdullah
- [x] `app/models_ops.py` (additive; maps only tables `models.py` does not cover): `Breakdown`, `Repair`,
      `SparePart`, `SpareUsage`, `DieselLog`, `JobLog`, `Tool`, `ToolRental`, `Invoice`, `Payment`, `Outbox`.
      `Repair.tool_id` is a real FK → `tools.id`; `Outbox.category`/`status` are constrained by `001_schema.sql`.
- [x] `routers/fleet.py` — fleet list + operator list + Fleet Health.

| Method | Path | Notes |
|---|---|---|
| GET | `/machines?status=` | list machines |
| PATCH | `/machines/{id}/status` | `available` \| `under_repair` |
| POST | `/machines/{id}/breakdown` | `{note, booking_id?}`; sets machine `under_repair`, queues a Hindi `outbox` row per affected farmer; returns `{breakdown, machine_status, alerts_queued}` |
| GET | `/fleet/health` | `open_breakdowns` · `service_due` (`has_engine` and `engine_hours >= next_service_hours − 20`) · `low_stock_spares` (`stock <= min_stock`) · `diesel_logs_recent` (with `litres_per_hour` + `high_usage` flag) |
| POST | `/breakdowns/{id}/reassign` | `{booking_id, new_machine_id}`; 409 if the new machine is `under_repair`; queues a Hindi alert, returns the booking |
| POST | `/repairs` | `{machine_id?, tool_id?, breakdown_id?, cost_paise, note?, resolve_breakdown=true}`; 400 unless exactly one of `machine_id`/`tool_id`; resolving frees the machine |
| GET | `/spares?low_stock=` | list spare parts (`low_stock=true` → `stock <= min_stock`) |
| POST | `/spares/{id}/use` | `{repair_id, qty}`; decrements stock, logs `spare_usage` (`qty × unit_cost_paise`); 409 if `qty > stock` |
| GET | `/operators?status=` | list operators |

- [x] `routers/jobs.py` — job logs (staff only).

| Method | Path | Notes |
|---|---|---|
| GET | `/jobs?booking_id=&operator_id=` | list job logs |
| POST | `/jobs/start` | `booking_id, operator_id, start_hours[, logged_by]`; **409** if the booking already has a log |
| PATCH | `/jobs/{job_id}/finish` | `end_hours, area_acres[, photo_path]`; sets `finished_at` (404 if missing) |

- [x] `routers/tools.py` — small-tool rentals (staff only).

| Method | Path | Notes |
|---|---|---|
| GET | `/tools?status=` | list tools |
| POST | `/tools/rentals` | `tool_id, farmer_id[, booking_id, deposit_paise, due_at, condition_out, note]`; tool must be `available` (404/409) |
| PATCH | `/tools/rentals/{id}/return` | `damage_paise, late_charge_paise, condition_in, note`; auto-computes late days × `late_charge_per_day_paise`, creates the rental `Invoice`, `refund = max(0, deposit − damage − late)`, routes a damaged tool to `repair`; returns `{rental, invoice, tool_status, shortfall_paise}` |

- [x] `routers/billing.py` — invoices & payments (khata, staff only).

| Method | Path | Notes |
|---|---|---|
| GET | `/invoices?farmer_id=&unpaid=` | from `v_invoice_balances`; exposes the view's `due_paise` as `balance_paise` |
| POST | `/invoices/from-job/{job_id}` | build an invoice from a job log |
| POST | `/payments` | `invoice_id, amount_paise, method`; **409** on overpayment with the remaining balance |

- [x] `routers/diesel.py` — diesel logs (staff only).

| Method | Path | Notes |
|---|---|---|
| GET | `/diesel?machine_id=&booking_id=` | list diesel logs |
| POST | `/diesel` | `machine_id, litres[, booking_id]`; cost = litres × `diesel_price_per_litre_paise`; returns `{log, cost_paise, price_per_litre_paise}` |

- [x] All ops routers registered in `app/main.py` (`fleet`, `jobs`, `tools`, `billing`, `diesel`); every route behind `require("owner", "staff")`.
- [x] Verified with `python -m py_compile`; every column matches `server/sql/001_schema.sql`.

### Web app — Sanskar
- [x] Login / signup, layout + routing scaffolding, admin & manager page shells
      (`Bookings`, `DispatchBoard`, `Farmers`, `JobLogs`, `SmallTools`, `FleetHealth`, `AdminDashboard`, …).
- [ ] Many screens still on placeholders — see section 2.

### Voice
- [x] Agent scaffolding in `voice/` (`agent.py`, `gnani_v3.py`, `keyterms.py`, `server_link.py`).

---

## 2. Remaining

### Abdullah — next (order per `docs/abdullah.md`)
- [x] Steps 3–6 done (see section 1): invoices & payments, diesel, tool-return billing, Fleet Health.
- [ ] **Step 7 — Dashboard:** `GET /dashboard` (income/dues per machine & village, net profit per machine, today's counts).
- [ ] **Tests:** `tests/money.py` (same style as `tests/smoke.py`) proving the billing/refund/fleet rules.
- [ ] Finishing a job must add `end_hours − start_hours` to `engine_hours` of engined machines, and (per the plan)
      create the invoice and set the booking `billed` — **not wired yet**.
- [ ] Job photo upload to the private `job-photos` bucket + signed-URL reads — **not wired yet**.
- [ ] `POST /jobs/{id}/farmer-confirm` — **not built yet**.
- [ ] Commit Steps 3–6 (billing, diesel, tool-return billing, Fleet Health) — currently uncommitted.

### Sarthak
- [ ] `GET /calls`, `POST /calls/{id}/callback`.
- [ ] `POST /bookings/{id}/propose`, `GET /bookings/{id}/batch-suggestion`.
- [ ] Mobile farmer app; LiveKit/voice agent wiring.

### Sanskar
- [ ] Books: Calls, Job logs, Khata, Tools, Diesel, Fleet Health, Owner dashboard, Propose/Batching — plug into the
      real endpoints as they land (most are still `no` in `docs/sanskar.md`).

---

## 3. Open notes

- **Endpoint shapes:** the built job/tool routes differ from the plan in `docs/abdullah.md` (`POST /jobs/start`
  + `PATCH /jobs/{job_id}/finish`, and `POST /tools/rentals` + `PATCH /tools/rentals/{id}/return`) instead of
  `POST /jobs/{booking_id}/start|finish` and `POST /tools/{id}/checkout|return`. **Sanskar must build screens
  against the built shapes** (`/docs` is the source of truth), or the routes get renamed to match the doc.
- **`.env`:** `SUPABASE_SECRET_KEY` was missing and crashed startup; it is now set locally. Never commit `.env`.
- **`outbox` values are schema-constrained:** `001_schema.sql` allows only `category IN (booking, batch_suggest,
  breakdown, payment_due, weather_advisory)` and `status IN (queued, sent, failed)`. Breakdown and reassign alerts
  therefore use `category='breakdown'`, `status='queued'` (the plan's `reassign`/`pending` are not permitted and no
  schema change was made).
- **Business rules still to enforce in code:** billing-from-job-log, engine-hours accrual, `under_repair` cannot be
  assigned — all still to implement (Step 7 + the not-wired items above).
