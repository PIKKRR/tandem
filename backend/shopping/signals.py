from shopping.services import ensure_default_supermarkets


def create_default_supermarkets(sender, instance, created, **kwargs):
    if created:
        ensure_default_supermarkets(instance)
