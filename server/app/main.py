from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routers import (admin, agent_ws, auth, billing, bookings, catalog, dashboard, diesel,
                      farmer_app, farmers, fleet, jobs, requests, tools)

# No create_all: the schema lives in server/sql/*.sql and is applied to Supabase (python seed.py).
app = FastAPI(title="Dharti Agri Rentals")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                                                  "http://localhost:8081"],
                   allow_methods=["*"], allow_headers=["*"])
for module in (admin, auth, catalog, farmers, bookings, farmer_app, fleet, jobs, tools, billing,
               diesel, dashboard, requests, agent_ws):
    app.include_router(module.router)


@app.get("/health")
def health():
    return {"ok": True}
