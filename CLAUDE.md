# Dharti Agri Rentals: handoff

Odoo x FLUX hackathon finale, 26-27 Dec 2026. Team of three: Sarthak (voice/AI, server core,
mobile farmer app; the person working in this repo), Abdullah (job/billing/tools/Fleet Health backend),
Sanskar (web app). Read SPEC.md and README.md first.
Problem statement and team notes: the Notion page linked at the top of SPEC.md.
Task briefs: docs/abdullah.md, docs/sanskar.md.
Judges have confirmed that reusing Unveil (C:\Dev\Unveil) is allowed.

## Rules
- Never add Claude or Claude Code as a commit co-author. No Co-Authored-By line.
- Never print or commit `.env*` files or keys.
- The Android APK is completely new. Do not reuse Unveil's app.
- Database, login, live updates and photos: a NEW Supabase project made for this app (SPEC.md 1a).
  Never use Unveil's Supabase project. Never drop the shared database: schema changes go in server/sql/.
- The Supabase secret (service role) key and DB password go only in server/.env. Apps get the publishable key only.

## Done
- server/: login with roles, farmers, draft and confirm bookings, double-booking blocked by PostgreSQL,
  /agent/ws for the voice agent, seed.py. `python -m tests.smoke` passed on an empty seeded database
  (tested in a cloud Linux workspace, not yet on this laptop).
- voice/agent.py: rewritten for farmer booking (save_booking, end_call). It imports and its tools build.
  Not yet tried on a real call.
- voice/.env.local and server/.env are filled with keys and a shared AGENT_LINK_SECRET.
- reference/ (git-ignored): Unveil's bridge.py, guard.py, instructions.py, brain.py.

- Supabase project htuhrqjbbcpedeoyspbv (Supabase MCP in .mcp.json): server/sql/001_schema, 002_hardening and
  010_seed_demo applied. RLS, realtime, job-photos bucket, 40 villages, fleet, operators, tools, spares, demo
  logins (owner/staff 9000000001/2 demo1234; farmers 9000000201/2 PIN 123456) and the Fleet Health demo state.
  Logins and RLS tested over the public API. Security advisor: clean.
- GitHub: https://github.com/abdullahMunawarKhan/Dharti-rental-erp, work on branch `sarthak`.

- Server on Supabase (26 Dec): server/.env filled (DATABASE_URL session pooler, SUPABASE_URL, SUPABASE_SECRET_KEY).
  security.py verifies Supabase tokens via JWKS (ES256, 60 s leeway: this laptop's clock lags) and reads the role
  from profiles. Routes: /auth/login|me|farmer-signup, /villages, /settings, /farmers (+fields), /bookings
  (+confirm with travel time and under-repair check), /schedule, /agent/ws (calls + drafts, callback_needed).
  No create_all; seed.py applies server/sql/*.sql. `python -m tests.smoke` passes on Supabase and cleans up.
  Supabase region is Tokyo (ap-northeast-1): each DB round trip from India is slow.

## Not done
1. Run the voice agent on this laptop (see voice/README.md) against the server. Do not overwrite server/.env.
2. Point the phone number: LiveKit Cloud dashboard -> SIP dispatch rule "Unveil calls" -> agent name
   `agri-booking`. NOT switched yet. Do not run Unveil's livekit-sip.sh again. Then make a test call.
3. Open a PR from `sarthak` into `main` (schema files). On main, 13 dashboard files sit in root src/
   instead of web/src/, so the web app does not build; Abdullah's dashboard calls /admin/* and /manager/*
   endpoints that differ from SPEC.md section 9.
4. Job logs, diesel, billing, payments, tool rentals, Fleet Health (breakdowns, repairs, spares,
   diesel anomalies), dashboard API. Owner: Abdullah.
5. web/ = app for the rental business (owner, staff, operator). Owner: Sanskar.
   android/ = app for farmers, then operator screens. Owner: Sarthak. React Native + Expo suggested.
   Both apps accept every role. See SPEC.md sections 5 and 6.
6. `/me/*` endpoints for the mobile app (farmer login itself is done: /auth/farmer-signup). Owner: Sarthak.
7. New booking status `awaiting_farmer` (staff proposed a change; farmer accepts or rejects).
8. Smart batching suggestion (needs `villages.cluster_id`) and outbound callbacks for missed calls (adapt guard.py).
9. Village names in 010_seed_demo.sql are a demo list; replace with Dharti's real 40 when known.
10. If time: weather and government advisories per village.
11. Oracle deploy (later): check free memory and disk first. Server address and SSH key: see CLAUDE.local.md
   (not in Git). Unveil is not important now, so its resources may be used for this app.

## Known gaps in the skeleton
- Village from a call is kept in booking details only; no Village or Field rows are created yet.
- small_tool calls create a draft, but bookings.py cannot confirm it. Build tool rentals for that.
- No migrations yet: create_all only adds missing tables. On the shared Supabase database, never drop;
  use re-runnable SQL files in server/sql/ (to be added).
