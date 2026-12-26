from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from .db import Base, engine
from .routers import agent_ws, auth, bookings, farmers


@asynccontextmanager
async def lifespan(app: FastAPI):
    with engine.begin() as conn:  # no migrations in the hackathon: drop the DB to change a table
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS btree_gist"))
        Base.metadata.create_all(conn)
    yield


app = FastAPI(title="Dharti Agri Rentals", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"],
                   allow_headers=["*"])
for module in (auth, farmers, bookings, agent_ws):
    app.include_router(module.router)


@app.get("/health")
def health():
    return {"ok": True}
