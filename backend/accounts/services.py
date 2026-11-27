from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction

from accounts.models import Couple, PushSubscription
from events.realtime import broadcast_couple


def couple_payload(couple) -> dict:
    return {
        "id": couple.id,
        "name": couple.name,
        "invite_code": couple.invite_code,
    }


def notify_couple(couple, payload: dict) -> None:
    transaction.on_commit(lambda: broadcast_couple(couple.id, payload))


def subscriptions_for(user):
    return PushSubscription.objects.filter(user=user, active=True)


def upsert_subscription(user, endpoint: str, p256dh: str, auth: str, user_agent: str = ""):
    subscription, _ = PushSubscription.objects.update_or_create(
        endpoint=endpoint,
        defaults={
            "user": user,
            "p256dh": p256dh,
            "auth": auth,
            "user_agent": user_agent[:300],
            "active": True,
            "last_error": "",
        },
    )
    return subscription


def get_couple_or_none(user):
    return getattr(user, "couple", None)


def set_user_couple(user, couple):
    user.couple = couple
    user.save(update_fields=["couple"])
    return user


def safe_create_couple(name: str) -> Couple:
    for _ in range(5):
        try:
            with transaction.atomic():
                return Couple.objects.create(name=name)
        except IntegrityError:
            continue
    raise IntegrityError("No se pudo generar un código de invitación único")


__all__ = [
    "apps",
    "get_user_model",
    "couple_payload",
    "notify_couple",
    "subscriptions_for",
    "upsert_subscription",
    "get_couple_or_none",
    "set_user_couple",
    "safe_create_couple",
]
