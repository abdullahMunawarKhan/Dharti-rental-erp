# web/: Dharti web app (owner and staff)

React + Vite (JavaScript) + Tailwind v4 + supabase-js. Currently holds the landing page.

```
cd web
npm install
npm run dev        http://localhost:5173
```

`web/.env.local` (git-ignored): `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
Only the publishable key goes here, never the secret key.

What to build and why: see `docs/sanskar.md` and `SPEC.md`.
