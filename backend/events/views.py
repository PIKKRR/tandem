from datetime import datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Exists, F, OuterRef, Q
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from events.models import (
    Event,
    EventOccurrence,
    OccurrenceParticipant,
    ParticipantStatus,
    ReminderRule,
)
from events.realtime import emit_event_deleted
from events.serializers import EventSerializer, OccurrenceSerializer
from events.services import complete_occurrence, snooze_occurrence


def parse_bound(value: str | None, *, end: bool) -> datetime | None:
    if not value:
        return None
    parsed = parse_datetime(value)
    if parsed is None:
        day = parse_date(value)
        if day:
            parsed = datetime.combine(day, time.max if end else time.min)
    if parsed is None:
        raise ValidationError({"detail": f"Fecha no válida: {value}"})
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, ZoneInfo(settings.TANDEM_TIME_ZONE))
    return parsed


class EventViewSet(viewsets.ModelViewSet):
    serializer_class = EventSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return Event.objects.none()
        queryset = (
            Event.objects.filter(couple=user.couple)
            .select_related("created_by", "couple")
            .prefetch_related("participants", "reminders")
            .order_by("-starts_at", "-id")
        )
        event_type = self.request.query_params.get("type")
        if event_type:
            queryset = queryset.filter(type=event_type)
        participant = self.request.query_params.get("participant")
        if participant:
            queryset = queryset.filter(participants__id=participant)
        query = self.request.query_params.get("q")
        if query:
            queryset = queryset.filter(
                Q(title__icontains=query) | Q(description__icontains=query)
            )
        active = self.request.query_params.get("active")
        if active in {"0", "false", "no"}:
            queryset = queryset.filter(is_active=False)
        elif active in {"1", "true", "yes"}:
            queryset = queryset.filter(is_active=True)
        return queryset.distinct()

    def perform_destroy(self, instance):
        couple_id = instance.couple_id
        event_id = instance.id
        instance.delete()
        transaction.on_commit(lambda: emit_event_deleted(couple_id, event_id))

    @action(detail=True, methods=["get"])
    def occurrences(self, request, pk=None):
        event = self.get_object()
        queryset = (
            EventOccurrence.objects.filter(event=event, is_cancelled=False)
            .select_related("event", "event__created_by")
            .prefetch_related(
                "participant_states__user", "event__reminders", "event__participants"
            )
            .order_by("starts_at")
        )
        return Response(
            OccurrenceSerializer(
                queryset, many=True, context={"request": request}
            ).data
        )


class OccurrenceViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = OccurrenceSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return EventOccurrence.objects.none()
        now = timezone.now()
        params = self.request.query_params
        status_filter = params.get("filter") or params.get("status") or "all"
        is_detail = self.action in {"retrieve", "complete", "uncomplete", "snooze"}

        if is_detail:
            from_dt = parse_bound(params.get("from"), end=False)
            to_dt = parse_bound(params.get("to"), end=True)
        else:
            from_dt = parse_bound(params.get("from"), end=False) or (
                now if status_filter == "upcoming" else now - timedelta(days=30)
            )
            to_dt = parse_bound(params.get("to"), end=True) or now + timedelta(days=90)

        filters = {
            "event__couple": user.couple,
            "is_cancelled": False,
        }
        if from_dt:
            filters["starts_at__gte"] = from_dt
        if to_dt:
            filters["starts_at__lte"] = to_dt

        queryset = (
            EventOccurrence.objects.filter(**filters)
            .select_related("event", "event__created_by")
            .prefetch_related(
                "participant_states__user",
                "event__participants",
                "event__reminders",
            )
            .annotate(
                state_count=Count("participant_states", distinct=True),
                completed_count=Count(
                    "participant_states",
                    filter=Q(participant_states__status=ParticipantStatus.COMPLETED),
                    distinct=True,
                ),
            )
        )

        if is_detail:
            return queryset.order_by("starts_at", "id")

        event_type = params.get("type")
        if event_type:
            queryset = queryset.filter(event__type=event_type)

        event_id = params.get("event")
        if event_id:
            queryset = queryset.filter(event_id=event_id)

        participant = params.get("participant")
        if participant:
            queryset = queryset.filter(
                Exists(
                    OccurrenceParticipant.objects.filter(
                        occurrence=OuterRef("pk"), user_id=participant
                    )
                )
            )

        query = params.get("q")
        if query:
            queryset = queryset.filter(
                Q(event__title__icontains=query)
                | Q(event__description__icontains=query)
            )

        if status_filter == "completed":
            queryset = queryset.filter(
                state_count__gt=0, completed_count=F("state_count")
            )
        elif status_filter == "snoozed":
            queryset = queryset.filter(
                Exists(
                    OccurrenceParticipant.objects.filter(
                        occurrence=OuterRef("pk"),
                        status=ParticipantStatus.SNOOZED,
                        snoozed_until__gt=now,
                    )
                )
            ).filter(
                Q(state_count=0) | ~Q(completed_count=F("state_count"))
            )
        elif status_filter in {"upcoming", "pending"}:
            if status_filter == "upcoming":
                queryset = queryset.filter(starts_at__gte=now)
            queryset = queryset.filter(
                Q(state_count=0) | ~Q(completed_count=F("state_count"))
            )

        return queryset.order_by("starts_at", "id")

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()[:2000]
        return Response(
            self.get_serializer(queryset, many=True).data
        )

    def _fresh(self, occurrence_id: int) -> EventOccurrence:
        return (
            EventOccurrence.objects.filter(
                pk=occurrence_id, event__couple=self.request.user.couple
            )
            .select_related("event", "event__created_by")
            .prefetch_related(
                "participant_states__user",
                "event__participants",
                "event__reminders",
            )
            .get()
        )

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        occurrence = self.get_object()
        completed = request.data.get("completed", True)
        if isinstance(completed, str):
            completed = completed.lower() in {"1", "true", "yes", "sí", "si"}
        try:
            complete_occurrence(occurrence, request.user, completed=bool(completed))
        except PermissionError as exc:
            raise PermissionDenied(str(exc)) from exc
        fresh = self._fresh(occurrence.id)
        return Response(self.get_serializer(fresh).data)

    @action(detail=True, methods=["post"])
    def uncomplete(self, request, pk=None):
        occurrence = self.get_object()
        try:
            complete_occurrence(occurrence, request.user, completed=False)
        except PermissionError as exc:
            raise PermissionDenied(str(exc)) from exc
        fresh = self._fresh(occurrence.id)
        return Response(self.get_serializer(fresh).data)

    @action(detail=True, methods=["post"])
    def snooze(self, request, pk=None):
        occurrence = self.get_object()
        minutes = request.data.get("minutes")
        until_raw = request.data.get("until")
        until = None
        if until_raw:
            until = parse_bound(until_raw, end=False)
        elif minutes is not None:
            try:
                minutes = int(minutes)
            except (TypeError, ValueError) as exc:
                raise ValidationError({"minutes": "Minutos no válidos."}) from exc
            if minutes < 1 or minutes > 10080:
                raise ValidationError(
                    {"minutes": "Elige entre 1 minuto y 7 días."}
                )
            until = timezone.now() + timedelta(minutes=minutes)
        if not until:
            raise ValidationError(
                {"detail": "Indica los minutos o la nueva hora del aviso."}
            )
        client_mutation_id = None
        raw_key = request.data.get("client_mutation_id")
        if raw_key:
            try:
                client_mutation_id = UUID(str(raw_key))
            except (TypeError, ValueError, AttributeError) as exc:
                raise ValidationError(
                    {"client_mutation_id": "Clave de idempotencia no válida."}
                ) from exc
        try:
            snooze_occurrence(
                occurrence,
                request.user,
                until=until,
                minutes=int(minutes or 0),
                client_mutation_id=client_mutation_id,
            )
        except PermissionError as exc:
            raise PermissionDenied(str(exc)) from exc
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        fresh = self._fresh(occurrence.id)
        return Response(self.get_serializer(fresh).data)


