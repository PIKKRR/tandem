import logging
import threading
from datetime import timedelta

from django.db import close_old_connections
from django.utils import timezone

logger = logging.getLogger(__name__)

DEFAULT_SUPERMARKETS = (
    ("Mercadona", "#30D158"),
    ("Carrefour", "#0A84FF"),
    ("Lidl", "#FFD60A"),
    ("Aldi", "#5E5CE6"),
    ("Dia", "#FF375F"),
    ("Eroski", "#64D2FF"),
    ("Alcampo", "#FF9F0A"),
    ("Otros", "#8E8E93"),
)


def ensure_default_supermarkets(couple) -> None:
    from shopping.models import Supermarket

    for name, color in DEFAULT_SUPERMARKETS:
        Supermarket.objects.get_or_create(
            couple=couple, name=name, defaults={"color": color}
        )


def list_label(shopping_list, language: str = "es") -> str:
    from accounts.i18n import localized_name

    connector = "on" if language == "en" else "del"
    return (
        f"{localized_name(language, shopping_list.supermarket.name)} {connector} "
        f"{shopping_list.shopping_date:%d/%m/%Y}"
    )


def _recipients(shopping_list, actor_id: int | None):
    queryset = shopping_list.couple.members.filter(
        is_active=True, push_enabled=True
    )
    if actor_id is not None:
        queryset = queryset.exclude(pk=actor_id)
    return queryset


def _payload(
    title: str, body: str, url: str, tag: str, language: str = "es"
) -> dict:
    from accounts.push import notification_payload

    return notification_payload(
        title=title,
        body=body,
        url=url,
        tag=tag,
        actions=[],
        language=language,
    )


def notify_shopping_list_created(list_id: int, actor_id: int | None = None) -> int:
    from accounts.push import send_to_user
    from shopping.models import ShoppingList

    try:
        shopping_list = ShoppingList.objects.select_related(
            "couple", "supermarket", "created_by"
        ).get(pk=list_id)
    except ShoppingList.DoesNotExist:
        return 0
    from accounts.i18n import tr, user_language

    actor = shopping_list.created_by
    sent = 0
    for recipient in _recipients(shopping_list, actor_id):
        language = user_language(recipient)
        who = (
            getattr(actor, "name", None)
            or getattr(actor, "username", None)
            or tr(language, "Alguien", "Someone")
        )
        payload = _payload(
            tr(language, "Nueva lista de la compra", "New shopping list"),
            tr(
                language,
                f"{who} ha creado la lista de {list_label(shopping_list, language)}",
                f"{who} created {list_label(shopping_list, language)}",
            ),
            f"/compra/{shopping_list.id}",
            f"shopping-created-{shopping_list.id}",
            language,
        )
        sent += send_to_user(recipient, payload)
    return sent


def notify_shopping_list_edited(list_id: int, actor_id: int | None = None) -> int:
    from accounts.push import send_to_user
    from shopping.models import ShoppingList

    try:
        shopping_list = ShoppingList.objects.select_related(
            "couple", "supermarket"
        ).get(pk=list_id)
    except ShoppingList.DoesNotExist:
        return 0

    now = timezone.now()
    if (
        shopping_list.last_edit_notified_at
        and shopping_list.last_edit_notified_by_id == actor_id
        and now - shopping_list.last_edit_notified_at < timedelta(seconds=60)
    ):
        return 0
    shopping_list.last_edit_notified_at = now
    shopping_list.last_edit_notified_by_id = actor_id
    shopping_list.save(
        update_fields=["last_edit_notified_at", "last_edit_notified_by", "updated_at"]
    )

    from accounts.i18n import tr, user_language

    actor = shopping_list.couple.members.filter(pk=actor_id).first()
    sent = 0
    for recipient in _recipients(shopping_list, actor_id):
        language = user_language(recipient)
        who = (
            getattr(actor, "name", None)
            or getattr(actor, "username", None)
            or tr(language, "Alguien", "Someone")
        )
        payload = _payload(
            tr(language, "Lista de la compra editada", "Shopping list updated"),
            tr(
                language,
                f"{who} ha editado la lista de {list_label(shopping_list, language)}",
                f"{who} updated {list_label(shopping_list, language)}",
            ),
            f"/compra/{shopping_list.id}",
            f"shopping-edited-{shopping_list.id}",
            language,
        )
        sent += send_to_user(recipient, payload)
    return sent


def notify_shopping_list_deleted(
    couple_id: int,
    label: str,
    actor_id: int | None = None,
) -> int:
    from accounts.models import Couple
    from accounts.push import send_to_user

    couple = Couple.objects.filter(pk=couple_id).first()
    if not couple:
        return 0
    from accounts.i18n import tr, user_language

    actor = couple.members.filter(pk=actor_id).first()
    recipients = couple.members.filter(is_active=True, push_enabled=True)
    if actor_id is not None:
        recipients = recipients.exclude(pk=actor_id)
    sent = 0
    for recipient in recipients:
        language = user_language(recipient)
        who = (
            getattr(actor, "name", None)
            or getattr(actor, "username", None)
            or tr(language, "Alguien", "Someone")
        )
        payload = _payload(
            tr(language, "Lista de la compra eliminada", "Shopping list deleted"),
            tr(
                language,
                f"{who} ha borrado la lista de {label}",
                f"{who} deleted the list {label}",
            ),
            "/compra",
            "shopping-deleted",
            language,
        )
        sent += send_to_user(recipient, payload)
    return sent


def _worker(target, args) -> None:
    close_old_connections()
    try:
        target(*args)
    except Exception:  # noqa: BLE001 - un push nunca debe romper la compra
        logger.exception("No se pudo enviar una notificación de la compra")
    finally:
        close_old_connections()


def schedule(target, *args) -> None:
    threading.Thread(
        target=_worker,
        args=(target, args),
        name="tandem-push-shopping",
        daemon=True,
    ).start()


def get_shopping_tag(couple):
    from budgets.models import BudgetTag

    tag, _ = BudgetTag.objects.get_or_create(
        couple=couple,
        name="Supermercado",
        defaults={"color": "#30D158"},
    )
    return tag


def sync_budget_expense(shopping_list, actor=None):
    """Crea/actualiza/elimina el gasto vinculado a una compra cerrada."""

    from budgets.models import BudgetTransaction

    should_track = (
        shopping_list.reflect_expense
        and shopping_list.budget_account_id
        and shopping_list.total_amount is not None
    )

    if not should_track:
        if shopping_list.budget_transaction_id:
            BudgetTransaction.objects.filter(
                pk=shopping_list.budget_transaction_id
            ).delete()
            shopping_list.budget_transaction = None
            shopping_list.save(update_fields=["budget_transaction", "updated_at"])
        return None

    from accounts.i18n import localized_name, tr, user_language

    language = user_language(actor or shopping_list.created_by)
    supermarket = localized_name(language, shopping_list.supermarket.name)
    description = tr(
        language,
        f"Compra en {supermarket} · {shopping_list.shopping_date:%d/%m/%Y}",
        f"Shopping at {supermarket} · {shopping_list.shopping_date:%d/%m/%Y}",
    )
    tag = get_shopping_tag(shopping_list.couple)

    if shopping_list.budget_transaction_id:
        transaction = shopping_list.budget_transaction
        transaction.account = shopping_list.budget_account
        transaction.tag = tag
        transaction.amount = shopping_list.total_amount
        transaction.description = description
        transaction.occurred_on = shopping_list.shopping_date
        transaction.save(
            update_fields=[
                "account",
                "tag",
                "amount",
                "description",
                "occurred_on",
                "updated_at",
            ]
        )
        return transaction

    transaction = BudgetTransaction.objects.create(
        account=shopping_list.budget_account,
        tag=tag,
        created_by=actor or shopping_list.created_by,
        kind=BudgetTransaction.Kind.EXPENSE,
        amount=shopping_list.total_amount,
        description=description,
        occurred_on=shopping_list.shopping_date,
    )
    shopping_list.budget_transaction = transaction
    shopping_list.save(update_fields=["budget_transaction", "updated_at"])
    return transaction
