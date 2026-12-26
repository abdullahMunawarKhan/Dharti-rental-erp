"""End-to-end money checks (billing, refunds, diesel, fleet health, dashboard) against a RUNNING server.

Start the API first (uvicorn app.main:app ...), then from server/:

    PowerShell:  $env:SMOKE_TOKEN = "<owner/staff access token>"
                 python -m tests.money              # writes a few test rows, prints a cleanup note
                 python -m tests.money --dry-run    # read-only: every write is skipped

Environment:
    BASE_URL     server root (default http://127.0.0.1:8000)
    SMOKE_TOKEN  Supabase access token of an owner/staff user (required)

These checks touch real rows in the shared database (a diesel log, a tool rental + its invoice, and a
tool left in 'repair'). There is no delete endpoint, so every created id is printed at the end.
"""
import argparse
import os
import sys
from datetime import datetime, timedelta, timezone

import httpx

BASE_URL = os.getenv("BASE_URL", "http://127.0.0.1:8000")
TOKEN = os.getenv("SMOKE_TOKEN")

created: list[str] = []
skips: list[str] = []


def section(title: str) -> None:
    print(f"\n== {title} ==")


def ok(msg: str) -> None:
    print(f"  PASS  {msg}")


def skip(msg: str) -> None:
    skips.append(msg)
    print(f"  SKIP  {msg}")


def remember(msg: str) -> None:
    created.append(msg)
    print(f"  row   {msg}")


def get(api: httpx.Client, path: str, **params):
    r = api.get(path, params=params or None)
    assert r.status_code == 200, f"GET {path} -> {r.status_code}: {r.text}"
    return r.json()


def check_fleet(api: httpx.Client) -> list:
    section("Fleet & health")
    machines = get(api, "/machines")
    assert isinstance(machines, list), "GET /machines must return a list"
    ok(f"GET /machines 200 ({len(machines)} machines)")

    operators = get(api, "/operators")
    assert isinstance(operators, list), "GET /operators must return a list"
    ok(f"GET /operators 200 ({len(operators)} operators)")

    health = get(api, "/fleet/health")
    for key in ("open_breakdowns", "service_due", "low_stock_spares", "diesel_logs_recent"):
        assert key in health, f"/fleet/health is missing '{key}'"
    ok("GET /fleet/health 200 with open_breakdowns / service_due / low_stock_spares / diesel_logs_recent")
    return machines


def check_diesel(api: httpx.Client, machines: list, dry_run: bool) -> None:
    section("Diesel cost calculation")
    if not machines:
        skip("diesel: no machine to log against")
        return
    if dry_run:
        skip("diesel: dry-run, POST /diesel not sent")
        return

    machine = machines[0]
    litres = 1.5
    r = api.post("/diesel", json={"machine_id": machine["id"], "litres": litres})
    assert r.status_code == 201, f"POST /diesel -> {r.status_code}: {r.text}"
    body = r.json()
    price = body["price_per_litre_paise"]
    expected = round(litres * price)
    assert body["cost_paise"] == expected, \
        f"cost {body['cost_paise']} != round({litres} * {price}) = {expected}"
    ok(f"cost_paise == round({litres} L * {price} paise) == {expected}")
    remember(f"diesel_logs.id={body['log']['id']} (machine {machine['id']}, {litres} L)")


def check_tool_rental(api: httpx.Client, dry_run: bool) -> dict | None:
    section("Tool rental: deposit / refund / shortfall")
    if dry_run:
        skip("tool rental: dry-run, no rental created")
        return None

    tools = get(api, "/tools", status="available")
    farmers = get(api, "/farmers")
    if not tools:
        skip("tool rental: no available tool")
        return None
    if not farmers:
        skip("tool rental: no farmer to rent to")
        return None

    tool, farmer = tools[0], farmers[0]
    due_at = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    r = api.post("/tools/rentals", json={"tool_id": tool["id"], "farmer_id": farmer["id"],
                                         "deposit_paise": 100000, "due_at": due_at})
    assert r.status_code == 201, f"POST /tools/rentals -> {r.status_code}: {r.text}"
    rental = r.json()
    deposit = rental["deposit_paise"]
    remember(f"tool_rentals.id={rental['id']} (tool {tool['id']}, farmer {farmer['id']})")

    damage, late = 5000, 2000
    r = api.patch(f"/tools/rentals/{rental['id']}/return",
                  json={"damage_paise": damage, "late_charge_paise": late, "condition_in": "damaged"})
    assert r.status_code == 200, f"PATCH /tools/rentals/{rental['id']}/return -> {r.status_code}: {r.text}"
    res = r.json()

    refund = res["rental"]["refund_paise"]
    expected_refund = max(0, deposit - damage - late)
    assert refund == expected_refund, \
        f"refund {refund} != max(0, {deposit} - {damage} - {late}) = {expected_refund}"
    ok(f"refund_paise == max(0, deposit - damage - late) == {expected_refund}")

    amount = res["invoice"]["amount_paise"]
    expected_short = max(0, amount - deposit)
    assert res["shortfall_paise"] == expected_short, \
        f"shortfall {res['shortfall_paise']} != max(0, invoice.amount_paise - deposit) = {expected_short}"
    ok(f"shortfall_paise == max(0, invoice.amount_paise - deposit) == {expected_short}")

    assert res["tool_status"] == "repair", \
        f"a damaged return must flip the tool to 'repair', got '{res['tool_status']}'"
    ok("damaged return flipped tool_status to 'repair'")

    remember(f"invoices.id={res['invoice']['id']} (from tool rental, amount {amount} paise)")
    remember(f"tools.id={tool['id']} left in status 'repair'")
    return res["invoice"]


def check_overpay(api: httpx.Client, dry_run: bool) -> None:
    section("Overpayment guard (khata)")
    if dry_run:
        skip("overpayment: dry-run, no payment sent")
        return

    unpaid = get(api, "/invoices", unpaid="true")
    if not unpaid:
        skip("overpayment: no unpaid invoice to test against")
        return

    inv = unpaid[0]
    balance = inv["balance_paise"]
    assert balance > 0, "an invoice listed as unpaid must have balance_paise > 0"
    r = api.post("/payments", json={"invoice_id": inv["id"], "amount_paise": balance + 1, "method": "cash"})
    assert r.status_code == 409, f"overpaying balance+1 should be 409, got {r.status_code}: {r.text}"
    ok(f"invoice {inv['id']}: paying balance+1 ({balance + 1} paise) is refused with 409")


def check_dashboard(api: httpx.Client) -> None:
    section("Owner dashboard")
    dash = get(api, "/dashboard")
    for key in ("today", "totals", "by_machine", "by_village"):
        assert key in dash, f"/dashboard is missing '{key}'"
    ok("GET /dashboard 200 with today / totals / by_machine / by_village")

    for m in dash["by_machine"]:
        lhs = m["net_profit_paise"]
        rhs = m["income_paise"] - m["diesel_cost_paise"] - m["repair_cost_paise"]
        assert lhs == rhs, \
            f"machine {m['machine_id']}: net_profit {lhs} != income - diesel - repair = {rhs}"
    ok(f"net_profit_paise == income_paise - diesel_cost_paise - repair_cost_paise "
       f"for all {len(dash['by_machine'])} machines")


def main() -> int:
    parser = argparse.ArgumentParser(description="Money end-to-end checks against a running server.")
    parser.add_argument("--dry-run", action="store_true", help="read-only: skip every write")
    args = parser.parse_args()

    if not TOKEN:
        print("SMOKE_TOKEN is not set. Get a staff access token from Supabase Auth and set it first.")
        return 2

    print(f"target: {BASE_URL}{'  (dry-run: read-only)' if args.dry_run else ''}")
    headers = {"Authorization": f"Bearer {TOKEN}"}
    try:
        with httpx.Client(base_url=BASE_URL, headers=headers, timeout=30.0) as api:
            machines = check_fleet(api)
            check_diesel(api, machines, args.dry_run)
            check_tool_rental(api, args.dry_run)
            check_overpay(api, args.dry_run)
            check_dashboard(api)
    except httpx.HTTPError as e:
        print(f"\nconnection error: {e}")
        print("Is the server running, and is SMOKE_TOKEN a valid owner/staff token?")
        return 1

    print("\n== Cleanup note ==")
    if args.dry_run:
        print("  dry-run: no rows were created.")
    elif created:
        for line in created:
            print(f"  created  {line}")
        print("  No delete endpoint exists for these rows; remove them in Supabase if needed.")
    else:
        print("  no rows were created.")
    if skips:
        print("  skipped:")
        for s in skips:
            print(f"    - {s}")

    print("\nmoney test passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
