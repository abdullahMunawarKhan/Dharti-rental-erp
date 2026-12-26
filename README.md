# Dharti Agri Rentals

See SPEC.md for the plan, docs/ for each person's brief.

## Run the backend (FastAPI on the shared Supabase project)
```
cd server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env        then fill in the real values (Sarthak shares them privately; never commit .env)
uvicorn app.main:app --reload
```
API docs: http://localhost:8000/docs. In Swagger, call `POST /auth/login` (demo staff `9000000002` / `demo1234`),
then "Authorize" with the returned token.

- The database is the shared Supabase project: **never drop it**. The schema is in `server/sql/` (applied in name
  order by `python seed.py`, which is safe to re-run). Change a table with a new numbered SQL file.
- Check everything still works: `python -m tests.smoke` (creates its own test data and deletes it afterwards).
