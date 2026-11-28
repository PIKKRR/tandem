import logging
import threading

from django.db import close_old_connections

logger = logging.getLogger(__name__)

DEFAULT_TAGS = (
    ("Comida", "#FF9F0A"),
    ("Transporte", "#0A84FF"),
    ("Ocio", "#BF5AF2"),
    ("Casa", "#30D158"),
    ("Salud", "#FF375F"),
    ("Otros", "#8E8E93"),
)


def ensure_default_tags(couple) -> None:
    from budgets.models import BudgetTag

    for name, color in DEFAULT_TAGS:
        BudgetTag.objects.get_or_create(
            couple=couple, name=name, defaults={"color": color}
        )


def budget_transaction_payload(transaction, actor) -> dict:
    from accounts.push import notification_payload

    who = getattr(actor, "name", None) or getattr(actor, "username", "Alguien")
    kind = "gasto" if transaction.kind == "expense" else "ingreso"
    amount = f"{transaction.amount:.2f}".replace(".", ",")
    body = f"{who} ha añadido un {kind} de {amount} €"
    if transaction.description:
        body += f" · {transaction.description}"
    body += f" · {transaction.tag.name}"
    return notification_payload(
        title=f"Nuevo {kind} en {transaction.account.name}",
        body=body,
        url=f"/gastos?account={transaction.account_id}",
        tag=f"budget-{transaction.id}",
        actions=[],
    )


def notify_budget_transaction(transaction_id: int, actor_id: int | None = None) -> int:
    """Avisa al otro miembro de un ingreso o gasto nuevo."""

    from accounts.push import send_to_user
    from budgets.models import BudgetTransaction

    try:
        budget_transaction = BudgetTransaction.objects.select_related(
            "account", "account__couple", "tag", "created_by"
        ).get(pk=transaction_id)
    except BudgetTransaction.DoesNotExist:
        return 0

    couple = budget_transaction.account.couple
    recipients = couple.members.filter(is_active=True, push_enabled=True)
    if actor_id is not None:
        recipients = recipients.exclude(pk=actor_id)

    payload = budget_transaction_payload(
        budget_transaction, budget_transaction.created_by
    )
    sent = 0
    for recipient in recipients:
        sent += send_to_user(recipient, payload)
    return sent


def _notify_budget_transaction_worker(
    transaction_id: int, actor_id: int | None
) -> None:
    close_old_connections()
    try:
        notify_budget_transaction(transaction_id, actor_id)
    except Exception:  # noqa: BLE001 - un push nunca debe romper el movimiento
        logger.exception(
            "No se pudo notificar el movimiento de gastos %s", transaction_id
        )
    finally:
        close_old_connections()


def schedule_budget_transaction_notification(
    transaction_id: int, actor_id: int | None
) -> None:
    threading.Thread(
        target=_notify_budget_transaction_worker,
        args=(transaction_id, actor_id),
        name=f"tandem-push-budget-{transaction_id}",
        daemon=True,
    ).start()
