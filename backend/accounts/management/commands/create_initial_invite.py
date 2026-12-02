from django.conf import settings
from django.core.management.base import BaseCommand

from accounts.models import Couple


class Command(BaseCommand):
    help = "Crea un espacio vacío y un código de invitación de un solo uso."

    def add_arguments(self, parser):
        parser.add_argument(
            "--name",
            default="Nuestro espacio",
            help="Nombre del espacio compartido / shared space name.",
        )
        parser.add_argument(
            "--force-new",
            action="store_true",
            help="Crea un espacio nuevo aunque ya exista uno vacío.",
        )

    def handle(self, *args, **options):
        couple = None
        if not options["force_new"]:
            couple = Couple.objects.filter(members__isnull=True).first()

        if couple is None:
            couple = Couple.objects.create(name=options["name"])
        else:
            couple.name = options["name"]

        couple.invite_code = ""
        couple.invite_code_single_use = True
        couple.save()

        url = getattr(settings, "APP_BASE_URL", "").rstrip("/")
        self.stdout.write(self.style.SUCCESS("Espacio preparado / Space ready."))
        self.stdout.write(f"Nombre / Name: {couple.name}")
        self.stdout.write(
            self.style.SUCCESS(
                "Código de invitación de un solo uso / Single-use invite code: "
                f"{couple.invite_code}"
            )
        )
        if url:
            self.stdout.write(f"Abre la app en / Open the app at: {url}/register")
        self.stdout.write(
            "El primer registro usará este código. Después se renovará y podrás "
            "invitar a más personas desde Ajustes.\n"
            "The first sign-up will use this code. It will then rotate and you can "
            "invite more people from Settings."
        )
