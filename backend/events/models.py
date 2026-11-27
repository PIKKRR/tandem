from datetime import timedelta

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


class EventType(models.TextChoices):
    MEDICATION = "medication", "Medicamento"
    APPOINTMENT = "appointment", "Cita"
    OTHER = "other", "Otro"


class RecurrenceFrequency(models.TextChoices):
    NONE = "none", "No se repite"
    DAILY = "daily", "Diario"
    WEEKLY = "weekly", "Semanal"
    MONTHLY = "monthly", "Mensual"
    YEARLY = "yearly", "Anual"


class ParticipantStatus(models.TextChoices):
    PENDING = "pending", "Pendiente"
    COMPLETED = "completed", "Completado"
    SNOOZED = "snoozed", "Pospuesto"


class DeliveryStatus(models.TextChoices):
    PENDING = "pending", "Pendiente"
    SENT = "sent", "Enviado"
    SKIPPED = "skipped", "Omitido"
    FAILED = "failed", "Fallido"
    CANCELLED = "cancelled", "Cancelado"


class Event(models.Model):
    """Plantilla de la serie de eventos."""

    couple = models.ForeignKey(
        "accounts.Couple", on_delete=models.CASCADE, related_name="events"
    )
    client_mutation_id = models.UUIDField(
        null=True,
        blank=True,
        unique=True,
        editable=False,
        help_text="Clave de idempotencia enviada por el cliente al crear el evento.",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_events",
    )
    participants = models.ManyToManyField(
        settings.AUTH_USER_MODEL, related_name="events"
    )
    title = models.CharField(max_length=140)
    description = models.TextField(blank=True)
    type = models.CharField(
        max_length=20, choices=EventType.choices, default=EventType.OTHER
    )
    location = models.CharField(max_length=180, blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(null=True, blank=True)
    all_day = models.BooleanField(default=False)
    timezone = models.CharField(
        max_length=64, default=settings.TANDEM_TIME_ZONE
    )
    recurrence = models.CharField(
        max_length=12,
        choices=RecurrenceFrequency.choices,
        default=RecurrenceFrequency.NONE,
    )
    recurrence_interval = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(12)],
    )
    # 0 = lunes … 6 = domingo, como en la UI.
    recurrence_weekdays = models.JSONField(default=list, blank=True)
    recurrence_end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "evento"
        verbose_name_plural = "eventos"
        ordering = ("starts_at", "id")
        indexes = [
            models.Index(fields=["couple", "starts_at"]),
            models.Index(fields=["couple", "is_active"]),
        ]

    def __str__(self) -> str:
        return self.title

    @property
    def is_recurring(self) -> bool:
        return self.recurrence != RecurrenceFrequency.NONE

    @property
    def is_shared(self) -> bool:
        return self.participants.count() > 1

    @property
    def duration(self) -> timedelta:
        if not self.ends_at:
            return timedelta(0)
        return self.ends_at - self.starts_at


class EventOccurrence(models.Model):
    """Una fecha concreta materializada de una serie."""

    event = models.ForeignKey(
        Event, on_delete=models.CASCADE, related_name="occurrences"
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(null=True, blank=True)
    is_cancelled = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "ocurrencia"
        verbose_name_plural = "ocurrencias"
        ordering = ("starts_at", "id")
        constraints = [
            models.UniqueConstraint(
                fields=["event", "starts_at"], name="unique_event_occurrence"
            )
        ]
        indexes = [
            models.Index(fields=["starts_at", "is_cancelled"]),
            models.Index(fields=["event", "starts_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.event.title} · {self.starts_at:%Y-%m-%d %H:%M}"

    def has_actions(self) -> bool:
        if self.participant_states.exclude(status=ParticipantStatus.PENDING).exists():
            return True
        if self.snoozes.exists():
            return True
        return self.deliveries.filter(status=DeliveryStatus.SENT).exists()

    def participants(self):
        return self.participant_states.select_related("user").order_by("user__id")


class OccurrenceParticipant(models.Model):
    """Estado individual de una persona en una ocurrencia."""

    occurrence = models.ForeignKey(
        EventOccurrence, on_delete=models.CASCADE, related_name="participant_states"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="occurrence_states",
    )
    status = models.CharField(
        max_length=12,
        choices=ParticipantStatus.choices,
        default=ParticipantStatus.PENDING,
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    snoozed_until = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "estado de participante"
        verbose_name_plural = "estados de participante"
        constraints = [
            models.UniqueConstraint(
                fields=["occurrence", "user"], name="unique_occurrence_participant"
            )
        ]
        indexes = [
            models.Index(fields=["user", "status"]),
            models.Index(fields=["occurrence", "status"]),
            models.Index(fields=["status", "snoozed_until"]),
        ]

    def __str__(self) -> str:
        return f"{self.user} · {self.occurrence} · {self.get_status_display()}"

    @property
    def effective_status(self) -> str:
        if self.status == ParticipantStatus.COMPLETED:
            return ParticipantStatus.COMPLETED
        if (
            self.status == ParticipantStatus.SNOOZED
            and self.snoozed_until
            and self.snoozed_until > timezone.now()
        ):
            return ParticipantStatus.SNOOZED
        return ParticipantStatus.PENDING


class ReminderRule(models.Model):
    """Regla de aviso asociada a una serie (puede haber varias)."""

    event = models.ForeignKey(
        Event, on_delete=models.CASCADE, related_name="reminders"
    )
    offset_minutes = models.PositiveIntegerField(
        default=0, validators=[MinValueValidator(0), MaxValueValidator(10080)]
    )
    at_time = models.TimeField(
        null=True,
        blank=True,
        help_text="Si se indica, el aviso se envía a esta hora local del día calculado.",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "recordatorio"
        verbose_name_plural = "recordatorios"
        ordering = ("-offset_minutes", "id")

    def __str__(self) -> str:
        return self.label

    @property
    def label(self) -> str:
        if self.offset_minutes == 0:
            base = "A la hora"
        elif self.offset_minutes % 1440 == 0:
            days = self.offset_minutes // 1440
            base = "1 día antes" if days == 1 else f"{days} días antes"
        elif self.offset_minutes % 60 == 0:
            hours = self.offset_minutes // 60
            base = "1 hora antes" if hours == 1 else f"{hours} horas antes"
        else:
            base = f"{self.offset_minutes} min antes"
        if self.at_time:
            base += f" a las {self.at_time.strftime('%H:%M')}"
        return base


class ReminderDelivery(models.Model):
    """Aviso concreto que el scheduler enviará (o ya envió)."""

    occurrence = models.ForeignKey(
        EventOccurrence, on_delete=models.CASCADE, related_name="deliveries"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reminder_deliveries",
    )
    rule = models.ForeignKey(
        ReminderRule,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="deliveries",
    )
    scheduled_at = models.DateTimeField()
    sent_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=12,
        choices=DeliveryStatus.choices,
        default=DeliveryStatus.PENDING,
    )
    is_snooze = models.BooleanField(default=False)
    error = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "aviso"
        verbose_name_plural = "avisos"
        ordering = ("scheduled_at", "id")
        indexes = [
            models.Index(fields=["status", "scheduled_at"]),
            models.Index(fields=["user", "occurrence", "status"]),
        ]

    def __str__(self) -> str:
        return f"{self.user} · {self.occurrence} · {self.scheduled_at:%d/%m %H:%M}"


class SnoozeLog(models.Model):
    occurrence = models.ForeignKey(
        EventOccurrence, on_delete=models.CASCADE, related_name="snoozes"
    )
    client_mutation_id = models.UUIDField(
        null=True,
        blank=True,
        unique=True,
        editable=False,
        help_text="Clave de idempotencia enviada por el cliente al posponer.",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="snoozes"
    )
    until = models.DateTimeField()
    minutes = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "posposición"
        verbose_name_plural = "posposiciones"
        ordering = ("-created_at",)

    def __str__(self) -> str:
        return f"{self.user} → {self.until:%d/%m %H:%M}"
