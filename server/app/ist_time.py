"""Authoritative live India Standard Time (IST / UTC+05:30), immune to OS clock changes.

The anchor is fetched from the HTTPS ``Date`` header of ``SUPABASE_URL`` (an NTP-synced
server clock, using zero database pool slots), with PostgreSQL's ``NOW()`` as fallback.
Elapsed time advances via ``time.monotonic()``, so changing the host machine's wall-clock
date or time never shifts booking validation.
"""
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import logging
import threading
import time
import urllib.error
import urllib.request

from sqlalchemy import text

from .config import settings
from .db import engine

log = logging.getLogger("agri.time")

IST = timezone(timedelta(hours=5, minutes=30))
_SYNC_INTERVAL_SECONDS = 300.0  # re-sync every 5 minutes
_lock = threading.Lock()
_anchor: tuple[float, float, str] | None = None  # (utc_epoch_seconds, monotonic_at_sync, source)


def _fetch_db_utc_epoch() -> float:
    with engine.connect() as conn:
        now_utc = conn.execute(text("SELECT NOW()")).scalar_one()
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)
    return now_utc.astimezone(timezone.utc).timestamp()


def _fetch_http_utc_epoch() -> float:
    req = urllib.request.Request(settings.supabase_url, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            header = resp.headers.get("Date")
    except urllib.error.HTTPError as err:
        # Supabase returns 404 for HEAD / but still sends an authoritative NTP-synced Date header.
        header = err.headers.get("Date") if err.headers else None
    if not header:
        raise ValueError("Missing Date header")
    dt = parsedate_to_datetime(header)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).timestamp()


def sync_live_time(force: bool = False) -> tuple[float, float, str]:
    """Ensure the monotonic anchor is populated and reasonably fresh."""
    global _anchor
    mono_now = time.monotonic()
    with _lock:
        if not force and _anchor is not None and (mono_now - _anchor[1]) < _SYNC_INTERVAL_SECONDS:
            return _anchor

    utc_epoch: float | None = None
    source = "fallback"

    # Prefer the HTTPS Date header from Supabase first so time sync never consumes a DB pool slot.
    try:
        utc_epoch = _fetch_http_utc_epoch()
        source = "http"
    except Exception as exc:
        log.warning("Could not sync live time from HTTPS Date header: %s", exc)
        try:
            utc_epoch = _fetch_db_utc_epoch()
            source = "db"
        except Exception as exc2:
            log.warning("Could not sync live time from database: %s", exc2)

    mono_after = time.monotonic()
    with _lock:
        if utc_epoch is not None:
            _anchor = (utc_epoch, mono_after, source)
            return _anchor
        if _anchor is not None:
            # Keep last known monotonic-anchored time rather than trusting a changed OS clock.
            return _anchor
        return (datetime.now(timezone.utc).timestamp(), mono_after, "system")


def live_now_utc() -> datetime:
    """Current authoritative UTC datetime (anchored via ``time.monotonic()``)."""
    utc_epoch, mono_at_sync, _source = sync_live_time()
    elapsed = max(0.0, time.monotonic() - mono_at_sync)
    return datetime.fromtimestamp(utc_epoch + elapsed, tz=timezone.utc)


def live_now_ist() -> datetime:
    """Current authoritative IST (GMT+05:30) datetime."""
    return live_now_utc().astimezone(IST)


def live_today_ist() -> date:
    """Today's authoritative date in IST (GMT+05:30)."""
    return live_now_ist().date()


def time_snapshot() -> dict:
    """JSON payload exposed by ``GET /time`` for frontend monotonic clock sync."""
    utc_epoch, mono_at_sync, source = sync_live_time()
    elapsed = max(0.0, time.monotonic() - mono_at_sync)
    now_utc = datetime.fromtimestamp(utc_epoch + elapsed, tz=timezone.utc)
    now_ist = now_utc.astimezone(IST)
    return {
        "epoch_ms": int(now_utc.timestamp() * 1000),
        "iso": now_ist.isoformat(),
        "utc_iso": now_utc.isoformat(),
        "date": now_ist.date().isoformat(),
        "time": now_ist.strftime("%H:%M"),
        "timezone": "Asia/Kolkata",
        "offset": "+05:30",
        "source": source,
    }
