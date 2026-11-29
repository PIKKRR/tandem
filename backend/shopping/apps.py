from django.apps import AppConfig
from django.db.models.signals import post_save


class ShoppingConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "shopping"
    verbose_name = "Compra"

    def ready(self):
        from accounts.models import Couple

        from shopping.signals import create_default_supermarkets

        post_save.connect(
            create_default_supermarkets,
            sender=Couple,
            dispatch_uid="shopping.create_default_supermarkets",
        )
