"""Apply server/sql/*.sql to the database in name order: schema, hardening, demo data.

Every file is safe to run again (IF NOT EXISTS / ON CONFLICT DO NOTHING), so this never wipes data.
The shared Supabase database is already set up; you only need this after someone adds a new SQL file.
Run from server/:  python seed.py
"""
from pathlib import Path

import psycopg

from app.config import settings


def main() -> None:
    url = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
    with psycopg.connect(url, autocommit=True) as conn:
        for path in sorted((Path(__file__).parent / "sql").glob("*.sql")):
            conn.execute(path.read_text(encoding="utf-8"))
            print("applied", path.name)


if __name__ == "__main__":
    main()
