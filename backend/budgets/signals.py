from budgets.services import ensure_default_tags


def create_default_tags(sender, instance, created, **kwargs):
    if created:
        ensure_default_tags(instance)
