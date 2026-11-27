import os
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import Couple, User
from events.models import Event, EventType, RecurrenceFrequency, ReminderRule
from events.services import sync_and_schedule


class Command(BaseCommand):
    help = "Crea el espacio de Raquel y Antonio con eventos de ejemplo."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset-events",
            action="store_true",
            help="Borra los eventos del espacio demo antes de crearlos.",
        )
        parser.add_argument(
            "--reset-passwords",
            action="store_true",
            help="Vuelve a poner la contraseña de SEED_PASSWORD a Raquel y Antonio.",
        )
        parser.add_argument(
            "--with-events",
            action="store_true",
            help="Crea también los eventos de ejemplo (por defecto no crea ninguno).",
        )

    def handle(self, *args, **options):
        tz = ZoneInfo(settings.TANDEM_TIME_ZONE)
        password = os.getenv("SEED_PASSWORD", "change-me-seed-password")
        couple_name = os.getenv("SEED_COUPLE_NAME", "Raquel & Antonio")

        couple, _ = Couple.objects.get_or_create(name=couple_name)
        couple.name = couple_name
        couple.save()

        people = [
            (
                os.getenv("SEED_USER_A_USERNAME", "raquel"),
                os.getenv("SEED_USER_A_NAME", "Raquel"),
                "#FF375F",
            ),
            (
                os.getenv("SEED_USER_B_USERNAME", "antonio"),
                os.getenv("SEED_USER_B_NAME", "Antonio"),
                "#5E5CE6",
            ),
        ]

        users = []
        for username, display_name, color in people:
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    "display_name": display_name,
                    "couple": couple,
                    "avatar_color": color,
                    "timezone": settings.TANDEM_TIME_ZONE,
                },
            )
            # El seeder debe poder ejecutarse en cada arranque sin pisar
            # el perfil que cada persona haya personalizado en Ajustes.
            if created:
                user.display_name = display_name
                user.couple = couple
                user.avatar_color = color
                user.timezone = settings.TANDEM_TIME_ZONE
                user.push_enabled = True
            elif not user.couple:
                user.couple = couple
            if created or options["reset_passwords"]:
                user.set_password(password)
            user.save()
            users.append(user)
            if created:
                self.stdout.write(self.style.SUCCESS(f"Creado usuario {username}"))
            else:
                self.stdout.write(f"Mantenido usuario {username}")

        raquel, antonio = users

        if options["reset_events"]:
            Event.objects.filter(couple=couple).delete()
            self.stdout.write(self.style.WARNING("Eventos demo anteriores borrados."))

        if options["with_events"] and not couple.events.exists():
            now = timezone.localtime(timezone.now(), tz)
            today = now.date()
            medication_start = datetime.combine(today, time(9, 0), tzinfo=tz)
            if medication_start <= now:
                medication_start += timedelta(days=1)

            medication = Event.objects.create(
                couple=couple,
                created_by=raquel,
                title="Medicación de la mañana",
                description="Pastilla con el desayuno.",
                type=EventType.MEDICATION,
                starts_at=medication_start,
                all_day=False,
                timezone=settings.TANDEM_TIME_ZONE,
                recurrence=RecurrenceFrequency.DAILY,
                recurrence_end_date=today + timedelta(days=30),
            )
            medication.participants.set([raquel, antonio])
            ReminderRule.objects.create(event=medication, offset_minutes=0)
            ReminderRule.objects.create(event=medication, offset_minutes=15)
            sync_and_schedule(medication)

            appointment_start = datetime.combine(
                today + timedelta(days=4), time(17, 30), tzinfo=tz
            )
            appointment = Event.objects.create(
                couple=couple,
                created_by=antonio,
                title="Revisión en el centro de salud",
                description="Llevar la tarjeta sanitaria y los resultados.",
                type=EventType.APPOINTMENT,
                location="Centro de salud",
                starts_at=appointment_start,
                ends_at=appointment_start + timedelta(minutes=45),
                timezone=settings.TANDEM_TIME_ZONE,
            )
            appointment.participants.set([raquel])
            ReminderRule.objects.create(event=appointment, offset_minutes=60)
            sync_and_schedule(appointment)

            days_until_saturday = (5 - today.weekday()) % 7 or 7
            dinner_start = datetime.combine(
                today + timedelta(days=days_until_saturday), time(21, 0), tzinfo=tz
            )
            dinner = Event.objects.create(
                couple=couple,
                created_by=raquel,
                title="Cena los dos",
                description="Reservar mesa en el italiano.",
                type=EventType.OTHER,
                starts_at=dinner_start,
                ends_at=dinner_start + timedelta(hours=2),
                timezone=settings.TANDEM_TIME_ZONE,
            )
            dinner.participants.set([raquel, antonio])
            ReminderRule.objects.create(
                event=dinner, offset_minutes=1440, at_time=time(9, 0)
            )
            sync_and_schedule(dinner)

            self.stdout.write(self.style.SUCCESS("Eventos demo creados."))
        elif options["with_events"]:
            self.stdout.write("El espacio ya tiene eventos; no se duplican.")
        else:
            self.stdout.write("Seeder sin eventos: el espacio se queda como está.")

        self.stdout.write("")
        self.stdout.write(self.style.SUCCESS("Tandem listo"))
        self.stdout.write(f"  Invitación: {couple.invite_code}")
        self.stdout.write(f"  Usuario 1: {raquel.username}")
        self.stdout.write(f"  Usuario 2: {antonio.username}")
        if options["reset_passwords"]:
            self.stdout.write(f"  Contraseña restablecida: {password}")
