import logging
import threading
from datetime import UTC, datetime, timedelta

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils import timezone

from events.models import (
    DeliveryStatus,
    Event,
    EventOccurrence,
    EventType,
    OccurrenceParticipant,
    ParticipantStatus,
    ReminderDelivery,
    ReminderRule,
    SnoozeLog,
)
from events.realtime import emit_occurrence_changed
from events.recurrence import (
    event_timezone,
    occurrence_end,
    desired_starts,
)

logger = logging.getLogger(__name__)

STATUS_COMPLETED = ParticipantStatus.COMPLETED
STATUS_PENDING = ParticipantStatus.PENDING
STATUS_SNOOZED = ParticipantStatus.SNOOZED


def _participant_ids(event: Event) -> list[int]:
    return list(event.participants.values_list("id", flat=True))


def ensure_participant_states(occurrence: EventOccurrence) -> None:
    participant_ids = _participant_ids(occurrence.event)
    existing = {state.user_id: state for state in occurrence.participant_states.all()}

    for user_id in participant_ids:
        if user_id not in existing:
            OccurrenceParticipant.objects.create(
                occurrence=occurrence, user_id=user_id
            )

    for user_id, state in existing.items():
        if user_id not in participant_ids:
            state.delete()


def sync_event_occurrences(
    event: Event, now: datetime | None = None
) -> list[EventOccurrence]:
    """Materializa/actualiza las ocurrencias futuras sin destruir el historial."""

    now = now or timezone.now()
    starts = desired_starts(event, now=now)
    desired = set(starts)
    existing = {
        occurrence.starts_at: occurrence
        for occurrence in event.occurrences.all()
    }

    occurrences: list[EventOccurrence] = []
    for start in starts:
        occurrence = existing.pop(start, None)
        if occurrence is None:
            occurrence = EventOccurrence.objects.create(
                event=event,
                starts_at=start,
                ends_at=occurrence_end(event, start),
            )
        else:
            if occurrence.is_cancelled:
                occurrence.is_cancelled = False
            occurrence.ends_at = occurrence_end(event, start)
            occurrence.save(update_fields=["ends_at", "is_cancelled", "updated_at"])
        ensure_participant_states(occurrence)
        occurrences.append(occurrence)

    # Las fechas que ya no pertenecen a la serie se cancelan, nunca se borran:
    # así se conserva el historial de una edición colaborativa.
    for start, occurrence in existing.items():
        if occurrence.is_cancelled:
            continue
        if start > now and not occurrence.has_actions():
            occurrence.is_cancelled = True
            occurrence.save(update_fields=["is_cancelled", "updated_at"])

    # Limpia estados/avisos de personas que ya no participan.
    participant_ids = _participant_ids(event)
    OccurrenceParticipant.objects.filter(
        occurrence__event=event, occurrence__starts_at__gte=now
    ).exclude(user_id__in=participant_ids).delete()
    ReminderDelivery.objects.filter(
        occurrence__event=event,
        status=DeliveryStatus.PENDING,
        is_snooze=False,
    ).exclude(user_id__in=participant_ids).delete()

    return occurrences


def compute_scheduled_at(occurrence: EventOccurrence, rule: ReminderRule) -> datetime:
    event = occurrence.event
    scheduled = occurrence.starts_at - timedelta(minutes=rule.offset_minutes)
    if rule.at_time:
        tz = event_timezone(event)
        local = scheduled.astimezone(tz)
        scheduled = datetime.combine(local.date(), rule.at_time, tzinfo=tz)
        scheduled = scheduled.astimezone(UTC)
    return scheduled


def rebuild_deliveries(event: Event, now: datetime | None = None) -> int:
    """Regenera los avisos futuros de la serie tras editarla."""

    now = now or timezone.now()
    rules = list(event.reminders.filter(is_active=True))
    participant_ids = _participant_ids(event)
    created = 0

    ReminderDelivery.objects.filter(
        occurrence__event=event,
        status=DeliveryStatus.PENDING,
        is_snooze=False,
    ).delete()

    if not rules or not participant_ids:
        return 0

    occurrences = (
        event.occurrences.filter(is_cancelled=False, starts_at__gt=now)
        .prefetch_related("participant_states")
        .order_by("starts_at")
    )

    deliveries: list[ReminderDelivery] = []
    for occurrence in occurrences:
        for state in occurrence.participant_states.all():
            if state.user_id not in participant_ids or state.status == STATUS_COMPLETED:
                continue
            for rule in rules:
                scheduled = compute_scheduled_at(occurrence, rule)
                if scheduled <= now + timedelta(seconds=5):
                    continue
                deliveries.append(
                    ReminderDelivery(
                        occurrence=occurrence,
                        user_id=state.user_id,
                        rule=rule,
                        scheduled_at=scheduled,
                        status=DeliveryStatus.PENDING,
                    )
                )
                created += 1
    if deliveries:
        ReminderDelivery.objects.bulk_create(deliveries, batch_size=500)
    return created


def sync_and_schedule(event: Event) -> list[EventOccurrence]:
    occurrences = sync_event_occurrences(event)
    rebuild_deliveries(event)
    return occurrences


def event_created_payload(event: Event, actor) -> dict:
    tz = event_timezone(event)
    local = event.starts_at.astimezone(tz)
    if event.all_day:
        when = f"el {local:%d/%m/%Y}"
    else:
        when = f"el {local:%d/%m/%Y} a las {local:%H:%M}"
    creator = getattr(actor, "name", None) or getattr(actor, "username", "Alguien")
    body = f"«{event.title}» · {when}"
    if event.location:
        body += f" · {event.location}"
    return {
        "title": f"Nuevo evento de {creator}",
        "body": body,
        "icon": settings.PUSH_ICON,
        "badge": settings.PUSH_BADGE,
        "tag": f"event-created-{event.id}",
        "renotify": True,
        "requireInteraction": False,
        "data": {"url": f"/events/{event.id}", "eventId": event.id},
    }


def notify_event_created(event_id: int, actor_id: int | None = None) -> int:
    """Avisa por push al otro miembro de la pareja de que hay un evento nuevo."""

    from accounts.push import send_to_user

    try:
        event = Event.objects.select_related("couple", "created_by").get(pk=event_id)
    except Event.DoesNotExist:
        return 0

    recipients = event.couple.members.filter(is_active=True, push_enabled=True)
    if actor_id is not None:
        recipients = recipients.exclude(pk=actor_id)

    payload = event_created_payload(event, event.created_by)
    sent = 0
    for recipient in recipients:
        sent += send_to_user(recipient, payload)
    return sent


def _notify_event_created_worker(event_id: int, actor_id: int | None) -> None:
    close_old_connections()
    try:
        notify_event_created(event_id, actor_id)
    except Exception:  # noqa: BLE001 - un push nunca debe romper la creación
        logger.exception("No se pudo notificar la creación del evento %s", event_id)
    finally:
        close_old_connections()


def schedule_event_created_notification(event_id: int, actor_id: int | None) -> None:
    """Lanza el envío en segundo plano para no retrasar la respuesta al crear."""

    threading.Thread(
        target=_notify_event_created_worker,
        args=(event_id, actor_id),
        name=f"tandem-push-event-{event_id}",
        daemon=True,
    ).start()


def global_status(occurrence: EventOccurrence, now: datetime | None = None) -> str:
    now = now or timezone.now()
    states = list(occurrence.participant_states.all())
    if not states:
        return "pending"
    if all(state.status == STATUS_COMPLETED for state in states):
        return "completed"
    if any(
        state.status == STATUS_COMPLETED
        or (
            state.status == STATUS_SNOOZED
            and state.snoozed_until
            and state.snoozed_until > now
        )
        for state in states
    ):
        return "in_progress"
    if occurrence.starts_at <= now and (
        occurrence.ends_at is None or occurrence.ends_at >= now
    ):
        return "in_progress"
    return "pending"


def _state_for(occurrence: EventOccurrence, user) -> OccurrenceParticipant:
    state = occurrence.participant_states.select_for_update().filter(user=user).first()
    if not state:
        raise PermissionError("No participas en este evento.")
    return state


def cancel_pending_deliveries(
    occurrence: EventOccurrence, user=None, only_snooze: bool = False
) -> None:
    queryset = occurrence.deliveries.filter(status=DeliveryStatus.PENDING)
    if user is not None:
        queryset = queryset.filter(user=user)
    if only_snooze:
        queryset = queryset.filter(is_snooze=True)
    queryset.update(status=DeliveryStatus.CANCELLED)


def complete_occurrence(
    occurrence: EventOccurrence, user, completed: bool = True
) -> EventOccurrence:
    with transaction.atomic():
        state = _state_for(occurrence, user)
        if completed:
            state.status = STATUS_COMPLETED
            state.completed_at = timezone.now()
            state.snoozed_until = None
            state.save(
                update_fields=["status", "completed_at", "snoozed_until", "updated_at"]
            )
            cancel_pending_deliveries(occurrence, user=user)
            states = list(
                occurrence.participant_states.select_for_update().all()
            )
            if all(item.status == STATUS_COMPLETED for item in states):
                cancel_pending_deliveries(occurrence)
        else:
            state.status = STATUS_PENDING
            state.completed_at = None
            state.save(update_fields=["status", "completed_at", "updated_at"])

        transaction.on_commit(lambda: emit_occurrence_changed(occurrence, user))
    return occurrence


def snooze_occurrence(
    occurrence: EventOccurrence,
    user,
    until: datetime,
    minutes: int = 0,
) -> EventOccurrence:
    if until <= timezone.now():
        raise ValueError("La nueva hora debe estar en el futuro.")
    with transaction.atomic():
        state = _state_for(occurrence, user)
        state.status = STATUS_SNOOZED
        state.snoozed_until = until
        state.completed_at = None
        state.save(
            update_fields=["status", "snoozed_until", "completed_at", "updated_at"]
        )
        SnoozeLog.objects.create(
            occurrence=occurrence,
            user=user,
            until=until,
            minutes=minutes,
        )
        cancel_pending_deliveries(occurrence, user=user, only_snooze=True)
        ReminderDelivery.objects.create(
            occurrence=occurrence,
            user=user,
            rule=None,
            scheduled_at=until,
            is_snooze=True,
            status=DeliveryStatus.PENDING,
        )
        transaction.on_commit(lambda: emit_occurrence_changed(occurrence, user))
    return occurrence


def refresh_expired_snoozes(now: datetime | None = None) -> int:
    now = now or timezone.now()
    return OccurrenceParticipant.objects.filter(
        status=STATUS_SNOOZED, snoozed_until__lte=now
    ).update(status=STATUS_PENDING, snoozed_until=None)


def pending_delivery_payload(delivery: ReminderDelivery) -> dict:
    from accounts.push import notification_payload

    occurrence = delivery.occurrence
    event = occurrence.event
    tz = event_timezone(event)
    local_time = occurrence.starts_at.astimezone(tz)
    type_label = dict(EventType.choices).get(event.type, "Evento")
    when = local_time.strftime("%H:%M") if not event.all_day else "todo el día"
    prefix = "Pospuesto · " if delivery.is_snooze else ""
    body = f"{prefix}{type_label} · {when}"
    if event.location:
        body += f" · {event.location}"
    return notification_payload(
        title=event.title,
        body=body,
        url=f"/agenda?occurrence={occurrence.id}&action=snooze",
        occurrence_id=occurrence.id,
        event_id=event.id,
        tag=f"occ-{occurrence.id}-{delivery.user_id}",
    )


def dispatch_due_deliveries(limit: int = 100) -> int:
    """Envía los avisos vencidos. Devuelve cuántos se procesaron."""

    from accounts.push import send_to_user

    now = timezone.now()
    due = list(
        ReminderDelivery.objects.filter(status=DeliveryStatus.PENDING, scheduled_at__lte=now)
        .select_related("occurrence__event", "user")
        .order_by("scheduled_at")[:limit]
    )
    processed = 0
    for delivery in due:
        occurrence = delivery.occurrence
        event = occurrence.event
        state = occurrence.participant_states.filter(user=delivery.user).first()

        if (
            occurrence.is_cancelled
            or not event.is_active
            or (state and state.status == STATUS_COMPLETED)
            or not delivery.user.push_enabled
        ):
            delivery.status = DeliveryStatus.SKIPPED
            delivery.sent_at = now
            delivery.save(update_fields=["status", "sent_at"])
            processed += 1
            continue

        sent = send_to_user(delivery.user, pending_delivery_payload(delivery))
        if sent:
            delivery.status = DeliveryStatus.SENT
            delivery.sent_at = now
            delivery.error = ""
        else:
            delivery.status = DeliveryStatus.SKIPPED
            delivery.sent_at = now
            delivery.error = "Sin dispositivos suscritos o push deshabilitado."
        delivery.save(update_fields=["status", "sent_at", "error"])
        processed += 1
    return processed


def extend_horizon() -> int:
    count = 0
    for event in Event.objects.filter(
        is_active=True, recurrence__in=["daily", "weekly", "monthly", "yearly"]
    ).prefetch_related("participants"):
        sync_event_occurrences(event)
        rebuild_deliveries(event)
        count += 1
    return count


def snooze_until_from_minutes(minutes: int) -> datetime:
    return timezone.now() + timedelta(minutes=minutes)
