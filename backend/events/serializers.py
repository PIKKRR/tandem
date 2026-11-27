from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from accounts.models import User
from accounts.serializers import MemberSerializer
from events.models import (
    Event,
    EventOccurrence,
    OccurrenceParticipant,
    ParticipantStatus,
    RecurrenceFrequency,
    ReminderRule,
)
from events.realtime import emit_event_changed
from events.recurrence import event_timezone
from events.services import (
    global_status,
    schedule_event_created_notification,
    sync_and_schedule,
)

WEEKDAY_LABELS = ["L", "M", "X", "J", "V", "S", "D"]


class ReminderRuleSerializer(serializers.ModelSerializer):
    label = serializers.CharField(read_only=True)

    class Meta:
        model = ReminderRule
        fields = ("id", "offset_minutes", "at_time", "is_active", "label")
        read_only_fields = ("id", "label")

    def validate_offset_minutes(self, value):
        if value < 0 or value > 10080:
            raise serializers.ValidationError("El aviso debe estar entre 0 y 7 días antes.")
        return value


class EventSerializer(serializers.ModelSerializer):
    participants = MemberSerializer(many=True, read_only=True)
    participant_ids = serializers.ListField(
        child=serializers.IntegerField(), write_only=True, required=False
    )
    reminders = ReminderRuleSerializer(many=True, required=False)
    created_by = MemberSerializer(read_only=True)
    type_label = serializers.SerializerMethodField()
    recurrence_label = serializers.SerializerMethodField()
    is_recurring = serializers.BooleanField(read_only=True)
    is_shared = serializers.BooleanField(read_only=True)
    couple_id = serializers.IntegerField(read_only=True)
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = Event
        fields = (
            "id",
            "couple_id",
            "title",
            "description",
            "type",
            "type_label",
            "location",
            "starts_at",
            "ends_at",
            "all_day",
            "timezone",
            "recurrence",
            "recurrence_label",
            "recurrence_interval",
            "recurrence_weekdays",
            "recurrence_end_date",
            "participants",
            "participant_ids",
            "reminders",
            "client_mutation_id",
            "created_by",
            "is_recurring",
            "is_shared",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "couple_id", "created_by", "created_at", "updated_at")

    def get_type_label(self, obj: Event) -> str:
        return obj.get_type_display()

    def get_recurrence_label(self, obj: Event) -> str:
        if obj.recurrence == RecurrenceFrequency.NONE:
            return "No se repite"
        if obj.recurrence == RecurrenceFrequency.WEEKLY and obj.recurrence_weekdays:
            days = " ".join(
                WEEKDAY_LABELS[int(day)]
                for day in sorted(set(obj.recurrence_weekdays))
                if str(day).isdigit() and 0 <= int(day) <= 6
            )
            return f"Semanal · {days}"
        label = obj.get_recurrence_display()
        if obj.recurrence_interval > 1:
            label += f" cada {obj.recurrence_interval}"
        return label

    def _couple(self):
        request = self.context["request"]
        if not request.user.couple_id:
            raise serializers.ValidationError("No perteneces a ningún espacio compartido.")
        return request.user.couple

    def validate(self, attrs):
        request = self.context["request"]
        couple = self._couple()
        participant_ids = attrs.get("participant_ids")
        if participant_ids is None:
            if self.instance is not None:
                participant_ids = list(
                    self.instance.participants.values_list("id", flat=True)
                )
            else:
                participant_ids = [request.user.id]
        participant_ids = list(dict.fromkeys(participant_ids))
        if not participant_ids:
            raise serializers.ValidationError(
                {"participant_ids": "Selecciona al menos a una persona."}
            )
        valid_ids = set(
            User.objects.filter(couple=couple, id__in=participant_ids).values_list(
                "id", flat=True
            )
        )
        if len(valid_ids) != len(participant_ids):
            raise serializers.ValidationError(
                {"participant_ids": "Todas las personas deben pertenecer a tu espacio."}
            )

        starts_at = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        ends_at = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        if ends_at and starts_at and ends_at <= starts_at:
            raise serializers.ValidationError(
                {"ends_at": "La hora de fin debe ser posterior al inicio."}
            )

        recurrence = attrs.get(
            "recurrence", getattr(self.instance, "recurrence", RecurrenceFrequency.NONE)
        )
        weekdays = attrs.get(
            "recurrence_weekdays",
            getattr(self.instance, "recurrence_weekdays", []) or [],
        )
        if recurrence == RecurrenceFrequency.WEEKLY:
            weekdays = [int(day) for day in weekdays if str(day).isdigit()]
            if not weekdays or any(day < 0 or day > 6 for day in weekdays):
                raise serializers.ValidationError(
                    {"recurrence_weekdays": "Elige al menos un día de la semana."}
                )
            attrs["recurrence_weekdays"] = sorted(set(weekdays))
        elif recurrence != RecurrenceFrequency.WEEKLY:
            attrs["recurrence_weekdays"] = []

        recurrence_end_date = attrs.get(
            "recurrence_end_date", getattr(self.instance, "recurrence_end_date", None)
        )
        if recurrence_end_date and starts_at:
            tz = event_timezone(
                self.instance
                or Event(
                    timezone=attrs.get(
                        "timezone", getattr(request.user, "timezone", settings.TANDEM_TIME_ZONE)
                    )
                )
            )
            if recurrence_end_date < starts_at.astimezone(tz).date():
                raise serializers.ValidationError(
                    {"recurrence_end_date": "La repetición no puede terminar antes de empezar."}
                )

        reminders = attrs.get("reminders")
        if reminders is not None:
            if len(reminders) > 5:
                raise serializers.ValidationError(
                    {"reminders": "Puedes configurar como máximo 5 avisos por evento."}
                )
            seen = set()
            for reminder in reminders:
                key = (reminder.get("offset_minutes", 0), reminder.get("at_time"))
                if key in seen:
                    raise serializers.ValidationError(
                        {"reminders": "Hay avisos duplicados."}
                    )
                seen.add(key)

        attrs["_participant_ids"] = participant_ids
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        reminder_data = validated_data.pop("reminders", [])
        validated_data.pop("participant_ids", None)
        participant_ids = validated_data.pop("_participant_ids", [])
        client_mutation_id = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        timezone_name = validated_data.pop(
            "timezone", request.user.timezone or settings.TANDEM_TIME_ZONE
        )

        if client_mutation_id:
            event, created = Event.objects.get_or_create(
                couple=request.user.couple,
                client_mutation_id=client_mutation_id,
                defaults={
                    "created_by": request.user,
                    "timezone": timezone_name,
                    **validated_data,
                },
            )
            if not created:
                # Reintento de una creación ya confirmada: no se duplica.
                return event
        else:
            event = Event.objects.create(
                couple=request.user.couple,
                created_by=request.user,
                timezone=timezone_name,
                **validated_data,
            )

        event.participants.set(participant_ids)
        for reminder in reminder_data:
            ReminderRule.objects.create(
                event=event,
                offset_minutes=reminder.get("offset_minutes", 0),
                at_time=reminder.get("at_time"),
                is_active=reminder.get("is_active", True),
            )
        sync_and_schedule(event)
        transaction.on_commit(lambda: emit_event_changed(event))
        transaction.on_commit(
            lambda: schedule_event_created_notification(event.id, request.user.id)
        )
        return event

    @transaction.atomic
    def update(self, instance, validated_data):
        reminder_data = validated_data.pop("reminders", None)
        validated_data.pop("participant_ids", None)
        participant_ids = validated_data.pop("_participant_ids", None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        if participant_ids is not None:
            instance.participants.set(participant_ids)
        if reminder_data is not None:
            instance.reminders.all().delete()
            for reminder in reminder_data:
                ReminderRule.objects.create(
                    event=instance,
                    offset_minutes=reminder.get("offset_minutes", 0),
                    at_time=reminder.get("at_time"),
                    is_active=reminder.get("is_active", True),
                )
        sync_and_schedule(instance)
        transaction.on_commit(lambda: emit_event_changed(instance))
        return instance


class ParticipantStateSerializer(serializers.ModelSerializer):
    user = MemberSerializer(read_only=True)
    effective_status = serializers.CharField(read_only=True)

    class Meta:
        model = OccurrenceParticipant
        fields = (
            "id",
            "user",
            "status",
            "effective_status",
            "completed_at",
            "snoozed_until",
        )


class OccurrenceSerializer(serializers.ModelSerializer):
    event_id = serializers.IntegerField(read_only=True)
    title = serializers.CharField(source="event.title", read_only=True)
    description = serializers.CharField(source="event.description", read_only=True)
    type = serializers.CharField(source="event.type", read_only=True)
    type_label = serializers.SerializerMethodField()
    location = serializers.CharField(source="event.location", read_only=True)
    all_day = serializers.BooleanField(source="event.all_day", read_only=True)
    recurrence = serializers.CharField(source="event.recurrence", read_only=True)
    recurrence_label = serializers.SerializerMethodField()
    is_recurring = serializers.BooleanField(source="event.is_recurring", read_only=True)
    is_shared = serializers.BooleanField(source="event.is_shared", read_only=True)
    participant_states = ParticipantStateSerializer(many=True, read_only=True)
    global_status = serializers.SerializerMethodField()
    my_status = serializers.SerializerMethodField()
    my_completed_at = serializers.SerializerMethodField()
    my_snoozed_until = serializers.SerializerMethodField()
    can_complete = serializers.SerializerMethodField()
    event_updated_at = serializers.DateTimeField(source="event.updated_at", read_only=True)
    reminders = ReminderRuleSerializer(source="event.reminders", many=True, read_only=True)

    class Meta:
        model = EventOccurrence
        fields = (
            "id",
            "event_id",
            "title",
            "description",
            "type",
            "type_label",
            "location",
            "starts_at",
            "ends_at",
            "all_day",
            "recurrence",
            "recurrence_label",
            "is_recurring",
            "is_shared",
            "participant_states",
            "global_status",
            "my_status",
            "my_completed_at",
            "my_snoozed_until",
            "can_complete",
            "event_updated_at",
            "reminders",
            "is_cancelled",
        )

    def get_type_label(self, obj: EventOccurrence) -> str:
        return obj.event.get_type_display()

    def get_recurrence_label(self, obj: EventOccurrence) -> str:
        if obj.event.recurrence == RecurrenceFrequency.NONE:
            return "No se repite"
        return obj.event.get_recurrence_display()

    def _my_state(self, obj: EventOccurrence):
        request = self.context.get("request")
        if not request:
            return None
        states = list(obj.participant_states.all())
        for state in states:
            if state.user_id == request.user.id:
                return state
        return None

    def get_global_status(self, obj: EventOccurrence) -> str:
        return global_status(obj)

    def get_my_status(self, obj: EventOccurrence) -> str:
        state = self._my_state(obj)
        return state.effective_status if state else "not_involved"

    def get_my_completed_at(self, obj: EventOccurrence):
        state = self._my_state(obj)
        return state.completed_at if state else None

    def get_my_snoozed_until(self, obj: EventOccurrence):
        state = self._my_state(obj)
        if (
            state
            and state.status == ParticipantStatus.SNOOZED
            and state.snoozed_until
            and state.snoozed_until > timezone.now()
        ):
            return state.snoozed_until
        return None

    def get_can_complete(self, obj: EventOccurrence) -> bool:
        return self._my_state(obj) is not None
