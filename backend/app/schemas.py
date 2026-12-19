from __future__ import annotations

import re
from datetime import date as Date
from typing import Literal
from zoneinfo import ZoneInfo, available_timezones

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

FLOW = ("spotting", "light", "medium", "heavy")
SYMPTOMS = (
    "cramps",
    "headache",
    "migraine",
    "bloating",
    "breast_tenderness",
    "acne",
    "backache",
    "fatigue",
    "nausea",
    "cravings",
    "insomnia",
    "dizziness",
    "diarrhea",
    "constipation",
    "hot_flashes",
    "joint_pain",
    "ovulation_pain",
)
MOODS = (
    "happy",
    "calm",
    "energetic",
    "sensitive",
    "sad",
    "anxious",
    "irritable",
    "stressed",
    "mood_swings",
    "libido_high",
    "libido_low",
)
ENERGY = ("low", "normal", "high")
MUCUS = ("dry", "sticky", "creamy", "watery", "egg_white")
SEX = ("protected", "unprotected")
OVULATION_TEST = ("negative", "positive")
PREGNANCY_TEST = ("negative", "positive", "faint")

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_TZ = None


def _timezones() -> set[str]:
    global _TZ
    if _TZ is None:
        _TZ = available_timezones()
    return _TZ


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PeriodIn(Strict):
    start_date: Date
    end_date: Date | None = None

    @model_validator(mode="after")
    def _order(self) -> PeriodIn:
        if self.end_date is not None:
            if self.end_date < self.start_date:
                raise ValueError("end_date must be on or after start_date")
            if (self.end_date - self.start_date).days > 20:
                raise ValueError("a period cannot last more than 21 days")
        if self.start_date.year < 1900:
            raise ValueError("start_date out of range")
        return self


class PeriodsIn(Strict):
    """The complete list of periods, as edited on the calendar."""

    periods: list[PeriodIn] = Field(max_length=2000)


class PeriodOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    start_date: Date
    end_date: Date | None


class DayLogIn(Strict):
    flow: Literal[FLOW] | None = None  # type: ignore[valid-type]
    symptoms: list[Literal[SYMPTOMS]] = Field(default_factory=list, max_length=len(SYMPTOMS))  # type: ignore[valid-type]
    moods: list[Literal[MOODS]] = Field(default_factory=list, max_length=len(MOODS))  # type: ignore[valid-type]
    energy: Literal[ENERGY] | None = None  # type: ignore[valid-type]
    mucus: Literal[MUCUS] | None = None  # type: ignore[valid-type]
    temperature: float | None = Field(default=None, ge=34.0, le=43.0, description="°C")
    temp_disturbed: bool | None = None
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    weight: float | None = Field(default=None, ge=20, le=400, description="kg")
    sex: Literal[SEX] | None = None  # type: ignore[valid-type]
    ovulation_test: Literal[OVULATION_TEST] | None = None  # type: ignore[valid-type]
    pregnancy_test: Literal[PREGNANCY_TEST] | None = None  # type: ignore[valid-type]
    pill_taken: bool | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("symptoms", "moods")
    @classmethod
    def _dedupe(cls, v: list[str]) -> list[str]:
        return sorted(set(v))


class DayLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    date: Date
    flow: str | None
    symptoms: list[str]
    moods: list[str]
    energy: str | None
    mucus: str | None
    temperature: float | None
    temp_disturbed: bool | None
    sleep_hours: float | None
    weight: float | None
    sex: str | None
    ovulation_test: str | None
    pregnancy_test: str | None
    pill_taken: bool | None
    notes: str | None


class SettingsIn(Strict):
    locale: Literal["fr", "en"] | None = None
    timezone: str | None = Field(default=None, max_length=64)
    theme: Literal["system", "light", "dark"] | None = None
    goal: Literal["track", "conceive", "avoid"] | None = None
    cycle_length: int | None = Field(default=None, ge=15, le=90)
    period_length: int | None = Field(default=None, ge=1, le=15)
    luteal_length: int | None = Field(default=None, ge=8, le=20)
    temp_unit: Literal["C", "F"] | None = None
    track_pill: bool | None = None
    hormonal_contraception: bool | None = None
    onboarded: bool | None = None
    tracks_cycle: bool | None = None
    notify_time: str | None = None
    notify_period_upcoming: bool | None = None
    period_upcoming_days: int | None = Field(default=None, ge=1, le=7)
    notify_period_late: bool | None = None
    notify_fertile: bool | None = None
    notify_pill: bool | None = None
    pill_time: str | None = None
    notify_daily_log: bool | None = None
    daily_log_time: str | None = None
    discreet_notifications: bool | None = None
    email_notifications: bool | None = None

    @field_validator("notify_time", "pill_time", "daily_log_time")
    @classmethod
    def _time(cls, v: str | None) -> str | None:
        if v is not None and not _TIME.match(v):
            raise ValueError("time must be HH:MM")
        return v

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str | None) -> str | None:
        if v is not None:
            if v not in _timezones():
                raise ValueError("unknown timezone")
            ZoneInfo(v)
        return v


class SettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    locale: str
    timezone: str
    theme: str
    goal: str
    cycle_length: int
    period_length: int
    luteal_length: int
    temp_unit: str
    track_pill: bool
    hormonal_contraception: bool
    onboarded: bool
    tracks_cycle: bool
    notify_time: str
    notify_period_upcoming: bool
    period_upcoming_days: int
    notify_period_late: bool
    notify_fertile: bool
    notify_pill: bool
    pill_time: str
    notify_daily_log: bool
    daily_log_time: str
    discreet_notifications: bool
    email_notifications: bool


class MeOut(BaseModel):
    id: str
    email: str | None
    name: str | None
    settings: SettingsOut
    email_available: bool


class PushSubscriptionIn(Strict):
    endpoint: str = Field(max_length=1024)
    keys: dict[str, str]

    @field_validator("endpoint")
    @classmethod
    def _https(cls, v: str) -> str:
        if not v.startswith("https://"):
            raise ValueError("push endpoint must be https")
        return v

    @field_validator("keys")
    @classmethod
    def _keys(cls, v: dict[str, str]) -> dict[str, str]:
        if set(v) != {"p256dh", "auth"} or any(len(x) > 255 or not x for x in v.values()):
            raise ValueError("keys must contain p256dh and auth")
        return v


class PushEndpointIn(Strict):
    endpoint: str = Field(max_length=1024)


class ShareAcceptIn(Strict):
    token: str = Field(min_length=20, max_length=128)


class SharePatchIn(Strict):
    notify: bool


class SharedSettings(BaseModel):
    """What a viewer needs to display the owner's data the way the owner sees it."""

    model_config = ConfigDict(from_attributes=True)
    goal: str
    cycle_length: int
    period_length: int
    temp_unit: str
    track_pill: bool
    hormonal_contraception: bool
