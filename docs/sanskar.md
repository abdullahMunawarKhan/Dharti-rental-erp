# Sanskar: the web app (for the rental business)

You build `web/`: the app the owner and staff use to run Dharti's business. It replaces the paper diary, the
machine schedule and the khata. Farmers have their own mobile app (Sarthak builds it).

Read first: `SPEC.md` and the problem statement linked at its top (Notion, including its subpages).

Who else is working:
- **Abdullah:** FastAPI routes for jobs, billing, payments, tools, Fleet Health and the dashboard.
- **Sarthak:** Supabase setup (schema, login, RLS, realtime), server core (farmers, bookings, schedule, calls),
  voice agent, mobile app.

---

## 0. Decisions already made, and why (do not undo these)

These were discussed and agreed on 26 Dec. If you or your AI assistant think one of them is wrong, ask Sarthak
first instead of changing it.

| Decision | Why |
|---|---|
| **Supabase for login, database and live updates.** One new project for this app (never Unveil's). | The web app and the mobile app must show the **same data, live**: a phone call's booking appears on your screen without a refresh, and a farmer sees staff's confirmation instantly. |
| **Login is Supabase Auth.** Users type phone + password; the app signs in with `phone@dharti.app` as the email. | SMS OTP in India needs DLT registration, which is not possible during the hackathon. Email login with a phone-shaped email needs no SMS. |
| **All writes go through FastAPI** (`VITE_API_URL`), never `supabase.from(...).insert/update/delete`. | Booking, billing and refund rules must be correct and live in one place (the server), not be repeated in the web and mobile apps. The database refuses direct writes anyway (RLS has read rules only). |
| **Reads go through FastAPI; Supabase Realtime only tells you *when* to refetch.** | The API returns ready-made values (dues, refunds, profit). Realtime gives the "live" feel. RLS makes sure each user only receives rows they may see. |
| **Only the publishable (anon) key in the web app.** | It is public by design. The secret key would let anyone do anything; it stays on the server. |
| **Operators have no login for now.** Staff record job start/finish, diesel and breakdowns on the operator's behalf. Operator screens come later. | Saves time for the hackathon. |
| **Money arrives in paise** (integers). ₹1,000 = `100000`. | No rounding errors. You divide by 100 only for display. |
| **JavaScript, not TypeScript.** | Abdullah already created the Vite app in JavaScript with Tailwind v4, supabase-js, react-router and lucide-react. Keep that setup. |

## 1. Set up

Repo: https://github.com/abdullahMunawarKhan/Dharti-rental-erp. The Vite app currently sits at the repo root;
it is being moved into `web/` next to `server/`, `voice/`, `android/` and `docs/`. After that:

```
cd web
npm install
npm run dev                              http://localhost:5173 (the server already allows this origin)
```

`web/.env.local` (never committed; `*.local` is git-ignored):
```
VITE_API_URL=http://localhost:8000
VITE_SUPABASE_URL=...                    from Sarthak
VITE_SUPABASE_PUBLISHABLE_KEY=...        the publishable (anon) key only
```

Backend, to build against it locally:
```
cd server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env                   then fill in the Supabase values Sarthak sends you privately
uvicorn app.main:app --reload
```
All endpoints with request/response shapes: http://localhost:8000/docs. Don't run `seed.py`: the shared database
is seeded once. Never commit `.env`.

The server already runs on Supabase. Two ways to log in, both give the same token: supabase-js (below, preferred,
it refreshes the token) or `POST /auth/login` `{phone, password}` → `{token, role, name}`.

## 2. Things every screen must follow

- **Login.** `supabase.auth.signInWithPassword({ email: phone + "@dharti.app", password })`, then `GET /auth/me`
  returns `{name, role}`. Show menu items by role (owner, staff). Accounts are created by the server, so there is no
  sign-up screen. Demo logins (password `demo1234`): owner `9000000001`, staff `9000000002`.
- **API calls** go to FastAPI with `Authorization: Bearer <session.access_token>` (from
  `supabase.auth.getSession()`; supabase-js refreshes it). 401 → back to login.
- **Live updates (Supabase Realtime).** Subscribe to the tables a screen shows, refetch from the API on an event:
  ```js
  supabase.channel("bookings").on("postgres_changes",
    { event: "*", schema: "public", table: "bookings" },
    () => refetchBookings()).subscribe();
  ```
  Live tables: bookings, calls, job_logs, invoices, payments, machines, breakdowns, tools, tool_rentals, outbox.
- **Money in paise.** Divide by 100 and show as `₹1,000`.
- **Times** are ISO with timezone. Send India time, e.g. `2027-06-10T06:00:00+05:30`.
- **Errors:** the server sends `{"detail": "message"}`. Show it. A 409 on confirm means
  "That machine or operator is already booked at this time": show it clearly, it is a feature in the demo.
- **Mobile friendly:** staff use this in the yard on their phones. Every screen must work at 360px width.
- Booking status colours: `draft` grey, `awaiting_farmer` amber, `confirmed` blue, `in_progress` purple,
  `done` / `billed` green, `cancelled` red.

## 3. Screens, in build order

"Ready" = the endpoint exists today. For the rest, build against hard-coded sample data shaped like the planned
response, then plug in the real endpoint when it lands. Confirm the shape with its backend owner.

| # | Screen | Endpoints | Backend owner | Ready? |
|---|---|---|---|---|
| 1 | Login | Supabase Auth, `GET /auth/me` | Sarthak | ✅ |
| 2 | Farmers: list, add, fields | `GET /farmers`, `GET /farmers/{id}`, `POST /farmers`, `POST /farmers/{id}/fields`, `GET /villages` | Sarthak | ✅ |
| 3 | Bookings queue + confirm | `GET /bookings`, `POST /bookings`, `POST /bookings/{id}/confirm`, `GET /machines`, `GET /operators` | Sarthak / Abdullah | bookings ✅, machines/operators soon |
| 4 | Schedule by date | `GET /schedule?date=YYYY-MM-DD` | Sarthak | ✅ |
| 5 | Calls ("call back needed") | `GET /calls`, `POST /calls/{id}/callback` | Sarthak | no |
| 6 | Job log (staff records for the operator) | `POST /jobs/{id}/start`, `/finish`, `/farmer-confirm` | Abdullah | no |
| 7 | Khata: invoices and payments | `GET /invoices`, `POST /payments` | Abdullah | no |
| 8 | Tool rentals | `GET /tools`, `POST /tools/{id}/checkout`, `/return` | Abdullah | no |
| 9 | Diesel entry | `POST /diesel` | Abdullah | no |
| 10 | Fleet Health | `GET /fleet/health`, `POST /machines/{id}/breakdown`, `POST /breakdowns/{id}/reassign`, `GET /spares` | Abdullah | no |
| 11 | Owner dashboard | `GET /dashboard` | Abdullah | no |
| 12 | Propose change, smart batching card | `POST /bookings/{id}/propose`, `GET /bookings/{id}/batch-suggestion` | Sarthak | no |
| 13 | Settings (rates, late charge, diesel price) | `GET /settings`, `PUT /settings/{key}` (owner) | Sarthak | ✅ |

### Details

**3. Bookings queue (most important screen).** List bookings oldest first (fair order by request time).
Show farmer, village, service, preferred date, source (`call`, `missed_call`, `app`, `staff`), status. For call
bookings, `details` holds what the caller said (village, field size, crop, notes): show it. New drafts must
appear **live**. "Confirm" opens a form: start date and time, estimated hours, operator, machine, implement:

| service | machine (`machine_id`) | implement (`implement_id`) |
|---|---|---|
| rotavator | a tractor | a rotavator |
| seed_drill | a tractor | a seed_drill |
| harvester | a harvester | none |
| straw_reaper | a tractor | a straw_reaper |
| small_tool | handled on the Tool rentals screen | |

Grey out machines whose status is `under_repair`.

**4. Schedule.** A day view: one row per machine (or operator), bookings as blocks across the day, including the
travel time before the job. This replaces the paper diary, so make it readable at a glance.

**5. Calls.** Every call to the AI agent, including calls that ended early ("call back needed"). Show phone,
farmer name if known, time, and the transcript when expanded. A "Call back" button starts an outbound AI call.

**6. Job log.** Staff record for the operator: today's jobs. Start (hour-meter reading), Finish (end reading,
acres worked, photo with `<input type="file" accept="image/*" capture>`), Farmer confirm. A red
**Report breakdown** button per machine (screen 10's endpoint). Large buttons, phone first.

**7. Khata.** Invoices per farmer with amount, paid, due. Filter "unpaid". Record a payment (cash / UPI).
Farmer total due at the top.

**8. Tool rentals.** Check out a sprayer or pump to a farmer with a return date (deposit ₹1,000). On return: enter
damage; show the server's numbers, **refund = deposit − late charge − damage**.

**10. Fleet Health tab: four widgets**
1. **Breakdown queue (red):** active breakdowns with the waiting farmers and a one-click
   "Reassign queue to [other machine] & notify farmers". After reassign, show the Hindi message preview.
2. **Service due tracker:** machines sorted by hours to next service; overdue in red ("Harvester #1: 80 hrs overdue").
3. **Spare parts:** stock list with low-stock warnings ("Belt stock: 0").
4. **Diesel anomaly feed:** jobs that burned far more litres per hour than normal.

**11. Owner dashboard.** Income and dues per machine and per village, net profit per machine, today's counts
(drafts waiting, jobs running, machines under repair). Bar charts are enough.

**12. Propose change.** Staff change a farmer's request (date, machine). The booking becomes `awaiting_farmer`
until the farmer accepts or rejects in the mobile app (you see it update live). **Smart batching card** on a new
request: "Tractor #2 + Seed Drill #1 is in Village X tomorrow (done 11 AM). Ask farmer to wait 1 day?" with a
**Suggest tomorrow slot** button.

## 4. Done when
The full demo runs in your app without touching Swagger:
1. A phone call shows up as a draft in the bookings queue **live, without a refresh**, with what the caller said.
2. Confirming two overlapping bookings on the same tractor: the second shows the "already booked" error.
3. Staff record the job start and finish on a phone-sized screen; the bill appears in the khata with the right amount.
4. A payment is recorded and the due drops.
5. The dashboard shows income per machine and village.
6. Fleet Health 30-second demo: "Report breakdown" on Harvester #1 → red alert, "Belt stock: 0", 3 farmers
   waiting → "Reassign to Harvester #2 & notify" → schedule updates live, Hindi alert preview appears.

## 5. Git
Work on your own branch, commit from your own account, open pull requests into `main`. Never commit `.env*`
files or `node_modules/`.
