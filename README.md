# Dharti Agri Rentals

See SPEC.md for the plan.

## Run the backend
```
docker compose up -d
cd server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env      (then change both secrets)
python seed.py
uvicorn app.main:app --reload
```
API docs: http://localhost:8000/docs

No Docker? Install PostgreSQL 16, create a database called `agri`, and set DATABASE_URL in server/.env.
