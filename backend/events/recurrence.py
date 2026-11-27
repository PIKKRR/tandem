from datetime import UTC, datetime, time, timedelta
from itertools import islice
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import (
    DAILY,
    FR,
    MO,
    MONTHLY,
    SA,
    SU,
    TH,
    TU,
    WE,
    WEEKLY,
    YEARLY,
    rrule,
)
from django.conf import settings
from django.utils import timezone

from events.models import Event, RecurrenceFrequency

FREQUENCIES = {
    RecurrenceFrequency.DAILY: DAILY,
    RecurrenceFrequency.WEEKLY: WEEKLY,
    RecurrenceFrequency.MONTHLY: MONTHLY,
    RecurrenceFrequency.YEARLY: YEARLY,
}
WEEKDAYS = [MO, TU, WE, TH, FR, SA, SU]
MAX_OCCURRENCES = 800
PAST_HORIZON_DAYS = 30


def event_timezone(event: Event) -> ZoneInfo:
    try:
        return ZoneInfo(event.timezone or settings.TANDEM_TIME_ZONE)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo(settings.TANDEM_TIME_ZONE)


def local_start(event: Event) -> datetime:
    return event.starts_at.astimezone(event_timezone(event))


def occurrence_end(event: Event, start: datetime) -> datetime | None:
    duration = event.duration
    if duration.total_seconds() <= 0:
        return None
    return start + duration


def desired_starts(event: Event, now: datetime | None = None) -> list[datetime]:
    """Calcula las ocurrencias materializables de una serie.

    Se guardan 30 días de pasado (para la agenda "Todos") y el horizonte
    configurado de futuro. El scheduler extiende el horizonte periódicamente.
    """

    now = now or timezone.now()
    if not event.is_recurring:
        return [event.starts_at]

    tz = event_timezone(event)
    start_local = event.starts_at.astimezone(tz)
    horizon_end = now + timedelta(days=settings.OCCURRENCE_HORIZON_DAYS)
    horizon_local = horizon_end.astimezone(tz)
    earliest = (now - timedelta(days=PAST_HORIZON_DAYS)).astimezone(tz)

    until_date = horizon_local.date()
    if event.recurrence_end_date:
        if event.recurrence_end_date < start_local.date():
            return []
        until_date = min(until_date, event.recurrence_end_date)

    if until_date < earliest.date():
        return []
    if start_local.date() > until_date:
        # Serie que empieza más allá del horizonte: al menos dejamos la primera.
        return [event.starts_at]

    until_dt = datetime.combine(until_date, time.max, tzinfo=tz)
    freq = FREQUENCIES.get(event.recurrence)
    if not freq:
        return [event.starts_at]

    kwargs = {
        "dtstart": start_local,
        "interval": max(1, event.recurrence_interval),
        "until": until_dt,
    }
    if event.recurrence == RecurrenceFrequency.WEEKLY:
        indexes = [
            int(day)
            for day in (event.recurrence_weekdays or [])
            if str(day).isdigit() and 0 <= int(day) <= 6
        ]
        if indexes:
            kwargs["byweekday"] = [WEEKDAYS[index] for index in sorted(set(indexes))]
    elif event.recurrence == RecurrenceFrequency.MONTHLY:
        kwargs["bymonthday"] = start_local.day
    elif event.recurrence == RecurrenceFrequency.YEARLY:
        kwargs["bymonth"] = start_local.month
        kwargs["bymonthday"] = start_local.day

    rule = rrule(freq, **kwargs)
    earliest_dt = datetime.combine(earliest.date(), time.min, tzinfo=tz)
    starts: list[datetime] = []
    for current in islice(
        rule.between(earliest_dt, until_dt, inc=True), MAX_OCCURRENCES
    ):
        starts.append(current.astimezone(UTC))

    if not starts and event.starts_at >= earliest:
        starts.append(event.starts_at)
    return starts
