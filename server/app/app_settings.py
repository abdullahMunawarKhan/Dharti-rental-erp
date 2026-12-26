"""Rates, charges and thresholds from the app_settings table (the owner can change them)."""
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AppSetting


def setting(db: Session, key: str) -> Decimal:
    value = db.scalar(select(AppSetting.value_num).where(AppSetting.key == key))
    if value is None:
        raise KeyError(f"app_settings has no '{key}'")
    return value


def all_settings(db: Session) -> dict[str, Decimal]:
    return dict(db.execute(select(AppSetting.key, AppSetting.value_num)).all())
