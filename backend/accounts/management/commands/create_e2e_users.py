from django.core.management.base import BaseCommand

from accounts.models import Couple, User


class Command(BaseCommand):
    """Crea dos usuarios fijos para las pruebas E2E de Playwright.

    No debe ejecutarse en producción. Solo prepara un entorno local de pruebas.
    """

    help = "Crea los usuarios de prueba raquel/antonio para Playwright."

    def handle(self, *args, **options):
        couple, _ = Couple.objects.get_or_create(name="Raquel & Antonio")
        for username, display_name, color in (
            ("raquel", "Raquel", "#FF375F"),
            ("antonio", "Antonio", "#5E5CE6"),
        ):
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    "display_name": display_name,
                    "couple": couple,
                    "avatar_color": color,
                },
            )
            user.display_name = display_name
            user.couple = couple
            user.avatar_color = color
            user.set_password("tandem2026")
            user.save()
            self.stdout.write(
                self.style.SUCCESS(
                    f"{'Creado' if created else 'Actualizado'}: {username}"
                )
            )
        self.stdout.write("Usuarios E2E listos. Contraseña: tandem2026")
