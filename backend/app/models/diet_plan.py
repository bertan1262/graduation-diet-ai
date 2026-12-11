from datetime import datetime, timezone
from typing import Any, Dict

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class DietPlanRecord(Base):
    """
    PostgreSQL table (`diet_plans`) storing generated daily 6-slot clinical diet plans.
    At most one plan per user has `is_active = True` at any time.
    """

    __tablename__ = "diet_plans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    plan_json: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
