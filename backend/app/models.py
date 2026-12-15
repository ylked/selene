import uuid
from datetime import UTC, date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


def new_id() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    sub: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    email: Mapped[str | None] = mapped_column(String(320))
    name: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    settings: Mapped["UserSettings"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )


class AuthSession(Base):
    __tablename__ = "sessions"

    # sha256 of the opaque token stored in the cookie; the raw token is never persisted
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    user_agent: Mapped[str | None] = mapped_column(String(255))


class UserSettings(Base):
    __tablename__ = "user_settings"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    locale: Mapped[str] = mapped_column(String(5), default="fr")
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/Zurich")
    theme: Mapped[str] = mapped_column(String(8), default="system")
    goal: Mapped[str] = mapped_column(String(16), default="track")  # track | conceive | avoid
    cycle_length: Mapped[int] = mapped_column(Integer, default=28)
    period_length: Mapped[int] = mapped_column(Integer, default=5)
    luteal_length: Mapped[int] = mapped_column(Integer, default=14)
    temp_unit: Mapped[str] = mapped_column(String(1), default="C")
    track_pill: Mapped[bool] = mapped_column(Boolean, default=False)
    hormonal_contraception: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    onboarded: Mapped[bool] = mapped_column(Boolean, default=False)
    # False for someone who only follows a partner's shared cycle (no own tracking, no own reminders)
    tracks_cycle: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())

    notify_time: Mapped[str] = mapped_column(String(5), default="09:00")
    notify_period_upcoming: Mapped[bool] = mapped_column(Boolean, default=True)
    period_upcoming_days: Mapped[int] = mapped_column(Integer, default=2)
    notify_period_late: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_fertile: Mapped[bool] = mapped_column(Boolean, default=False)
    notify_pill: Mapped[bool] = mapped_column(Boolean, default=False)
    pill_time: Mapped[str] = mapped_column(String(5), default="21:00")
    notify_daily_log: Mapped[bool] = mapped_column(Boolean, default=False)
    daily_log_time: Mapped[str] = mapped_column(String(5), default="20:00")
    discreet_notifications: Mapped[bool] = mapped_column(Boolean, default=False)
    email_notifications: Mapped[bool] = mapped_column(Boolean, default=False)

    user: Mapped[User] = relationship(back_populates="settings")


class Period(Base):
    __tablename__ = "periods"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (UniqueConstraint("user_id", "start_date", name="uq_period_user_start"),)


class DayLog(Base):
    __tablename__ = "day_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    date: Mapped[date] = mapped_column(Date)
    flow: Mapped[str | None] = mapped_column(String(16))
    symptoms: Mapped[list] = mapped_column(JSON, default=list)
    moods: Mapped[list] = mapped_column(JSON, default=list)
    energy: Mapped[str | None] = mapped_column(String(16))
    mucus: Mapped[str | None] = mapped_column(String(16))
    temperature: Mapped[float | None] = mapped_column(Float)  # always stored in °C
    temp_disturbed: Mapped[bool | None] = mapped_column(Boolean)  # illness, alcohol, late/short sleep...
    sleep_hours: Mapped[float | None] = mapped_column(Float)
    weight: Mapped[float | None] = mapped_column(Float)
    sex: Mapped[str | None] = mapped_column(String(16))
    ovulation_test: Mapped[str | None] = mapped_column(String(16))
    pregnancy_test: Mapped[str | None] = mapped_column(String(16))
    pill_taken: Mapped[bool | None] = mapped_column(Boolean)
    notes: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    __table_args__ = (UniqueConstraint("user_id", "date", name="uq_daylog_user_date"),)


class PushSubscription(Base):
    __tablename__ = "push_subscriptions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(1024), unique=True)
    p256dh: Mapped[str] = mapped_column(String(255))
    auth: Mapped[str] = mapped_column(String(255))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_success: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class NotificationLog(Base):
    __tablename__ = "notification_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(64))
    ref_date: Mapped[date] = mapped_column(Date)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (UniqueConstraint("user_id", "kind", "ref_date", name="uq_notif_once"),)


class Share(Base):
    """Read-only access to the owner's whole tracking. Starts as an invite (token_hash set, viewer empty);
    accepting it binds the viewer and burns the token."""

    __tablename__ = "shares"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    viewer_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str | None] = mapped_column(String(64), unique=True)  # sha256 of the invite token
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))  # invite expiry
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notify: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())  # viewer's reminders

    owner: Mapped[User] = relationship(foreign_keys=[owner_id])
    viewer: Mapped[User | None] = relationship(foreign_keys=[viewer_id])

    __table_args__ = (UniqueConstraint("owner_id", "viewer_id", name="uq_share_owner_viewer"),)


class AppConfig(Base):
    __tablename__ = "app_config"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
