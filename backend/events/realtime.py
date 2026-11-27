import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

logger = logging.getLogger(__name__)


def broadcast_couple(couple_id: int, payload: dict) -> None:
    """Envía un evento a todos los dispositivos conectados de la pareja."""

    layer = get_channel_layer()
    if not layer:
        return
    try:
        async_to_sync(layer.group_send)(
            f"couple_{couple_id}",
            {"type": "couple.event", "payload": payload},
        )
    except Exception as exc:  # noqa: BLE001 - Redis no debe tumbar la request
        logger.warning("No se pudo emitir el evento WebSocket: %s", exc)


def emit_event_changed(event) -> None:
    broadcast_couple(
        event.couple_id,
        {
            "type": "event.changed",
            "event_id": event.id,
            "updated_at": event.updated_at.isoformat() if event.updated_at else None,
        },
    )


def emit_event_deleted(couple_id: int, event_id: int) -> None:
    broadcast_couple(
        couple_id,
        {"type": "event.deleted", "event_id": event_id},
    )


def emit_occurrence_changed(occurrence, actor=None) -> None:
    broadcast_couple(
        occurrence.event.couple_id,
        {
            "type": "occurrence.changed",
            "occurrence_id": occurrence.id,
            "event_id": occurrence.event_id,
            "actor_id": actor.id if actor else None,
        },
    )
