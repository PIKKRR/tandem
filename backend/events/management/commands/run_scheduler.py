import logging
import time

from django.core.management.base import BaseCommand
from django.utils import timezone

from events.services import (
    dispatch_due_deliveries,
    extend_horizon,
    refresh_expired_snoozes,
)

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Bucle de recordatorios: envía push y extiende las recurrencias."

    def add_arguments(self, parser):
        parser.add_argument(
            "--interval",
            type=int,
            default=30,
            help="Segundos entre comprobaciones (por defecto 30).",
        )
        parser.add_argument(
            "--once",
            action="store_true",
            help="Ejecuta una sola pasada y termina (útil para pruebas).",
        )

    def handle(self, *args, **options):
        interval = max(5, options["interval"])
        once = options["once"]
        last_extend = None

        self.stdout.write(self.style.SUCCESS("Scheduler de Tandem iniciado."))
        while True:
            try:
                expired = refresh_expired_snoozes()
                if expired:
                    logger.info("Pospuestos caducados: %s", expired)

                processed = dispatch_due_deliveries()
                if processed:
                    logger.info("Avisos procesados: %s", processed)

                now = timezone.now()
                if last_extend is None or (now - last_extend).total_seconds() >= 21600:
                    events = extend_horizon()
                    logger.info("Horizonte extendido para %s series", events)
                    last_extend = now
            except Exception:  # noqa: BLE001 - el scheduler debe seguir vivo
                logger.exception("Error en el ciclo del scheduler")

            if once:
                break
            time.sleep(interval)
