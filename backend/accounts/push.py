import json
import logging
from functools import lru_cache

from django.conf import settings
from py_vapid import Vapid
from pywebpush import WebPushException, webpush

from accounts.i18n import tr, user_language
from accounts.models import PushSubscription

logger = logging.getLogger(__name__)


def _private_key() -> str:
    key = (settings.VAPID_PRIVATE_KEY or "").strip()
    if key.startswith('"') and key.endswith('"'):
        key = key[1:-1]
    # Docker Compose / Windows pueden entregar \r\n o el escape literal \n.
    return key.replace("\\n", "\n").replace("\r\n", "\n").replace("\r", "\n")


@lru_cache(maxsize=1)
def _vapid() -> Vapid:
    """pywebpush 2.x espera un Vapid o una clave DER, no el PEM en crudo."""
    return Vapid.from_pem(_private_key().encode("utf-8"))


def send_to_subscription(subscription: PushSubscription, payload: dict) -> bool:
    if not settings.PUSH_ENABLED:
        return False
    try:
        webpush(
            subscription_info=subscription.as_webpush_info,
            data=json.dumps(payload, ensure_ascii=False),
            vapid_private_key=_vapid(),
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=settings.PUSH_TTL,
            timeout=15,
        )
        subscription.last_error = ""
        subscription.save(update_fields=["last_error", "last_seen_at"])
        return True
    except WebPushException as exc:
        status_code = getattr(exc.response, "status_code", None)
        if status_code in (404, 410):
            subscription.active = False
            logger.info("Suscripción push caducada, desactivada: %s", subscription.pk)
        subscription.last_error = str(exc)[:500]
        subscription.save(update_fields=["active", "last_error", "last_seen_at"])
        return False
    except Exception as exc:  # noqa: BLE001 - nunca debe tumbar al scheduler
        logger.warning("Error enviando push a %s: %s", subscription.pk, exc)
        subscription.last_error = str(exc)[:500]
        subscription.save(update_fields=["last_error", "last_seen_at"])
        return False


def send_to_user(user, payload: dict) -> int:
    if not settings.PUSH_ENABLED:
        return 0
    sent = 0
    for subscription in PushSubscription.objects.filter(user=user, active=True):
        if send_to_subscription(subscription, payload):
            sent += 1
    return sent


def notification_payload(
    *,
    title: str,
    body: str,
    url: str,
    occurrence_id: int | None = None,
    event_id: int | None = None,
    tag: str | None = None,
    actions: list[dict] | None = None,
    language: str | None = "es",
) -> dict:
    if actions is None:
        actions = [
            {"action": "snooze", "title": tr(language, "Posponer", "Snooze")},
            {"action": "complete", "title": tr(language, "Completar", "Complete")},
        ]
    data = {
        "url": url,
        "occurrenceId": occurrence_id,
        "eventId": event_id,
        "actions": actions,
    }
    return {
        "title": title,
        "body": body,
        "icon": settings.PUSH_ICON,
        "badge": settings.PUSH_BADGE,
        "tag": tag or (f"occurrence-{occurrence_id}" if occurrence_id else "tandem"),
        "renotify": True,
        "requireInteraction": False,
        "data": data,
    }


def send_test_notification(user) -> int:
    language = user_language(user)
    payload = notification_payload(
        title=tr(language, "Tandem funciona", "Tandem is working"),
        body=tr(
            language,
            f"Hola {user.name}, las notificaciones están listas.",
            f"Hi {user.name}, notifications are ready.",
        ),
        url="/settings?push=ok",
        tag="tandem-test",
        language=language,
    )
    return send_to_user(user, payload)
