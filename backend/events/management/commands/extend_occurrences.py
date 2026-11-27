from django.core.management.base import BaseCommand

from events.services import extend_horizon


class Command(BaseCommand):
    help = "Materializa las próximas ocurrencias de las series recurrentes."

    def handle(self, *args, **options):
        count = extend_horizon()
        self.stdout.write(self.style.SUCCESS(f"Series extendidas: {count}"))
