from django.apps import AppConfig
from django.db.models.signals import post_save


class BudgetsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "budgets"
    verbose_name = "Cuentas de gastos"

    def ready(self):
        from accounts.models import Couple

        from budgets.signals import create_default_tags

        post_save.connect(
            create_default_tags,
            sender=Couple,
            dispatch_uid="budgets.create_default_tags",
        )
