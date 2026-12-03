import io
import uuid
from decimal import Decimal, InvalidOperation

from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from budgets.models import BudgetTransaction
from events.realtime import broadcast_couple
from shopping.models import (
    ShoppingItem,
    ShoppingList,
    ShoppingTemplate,
    Supermarket,
)
from shopping.serializers import (
    ShoppingItemSerializer,
    ShoppingListSerializer,
    ShoppingTemplateSerializer,
    SupermarketSerializer,
)
from shopping.services import (
    list_label,
    notify_shopping_list_created,
    notify_shopping_list_deleted,
    notify_shopping_list_edited,
    schedule,
    sync_budget_expense,
)

Image.MAX_IMAGE_PIXELS = 25_000_000
MAX_TICKET_BYTES = 10 * 1024 * 1024


def validated_ticket(upload):
    """Valida, limita y re-codifica el ticket para evitar XSS y archivos enormes."""

    if upload.size > MAX_TICKET_BYTES:
        raise ValidationError(
            {"ticket": "La foto del ticket no puede superar 10 MB."}
        )
    try:
        image = Image.open(upload)
        image.verify()
        upload.seek(0)
        image = Image.open(upload)
        image = ImageOps.exif_transpose(image)
        image.thumbnail((2000, 2000), Image.Resampling.LANCZOS)
        output = io.BytesIO()
        image.convert("RGB").save(output, format="WEBP", quality=85, method=6)
    except (
        Image.DecompressionBombError,
        UnidentifiedImageError,
        OSError,
        ValueError,
    ) as exc:
        raise ValidationError(
            {"ticket": "El archivo no es una imagen válida."}
        ) from exc
    return ContentFile(
        output.getvalue(), name=f"ticket_{uuid.uuid4().hex[:16]}.webp"
    )


def emit_shopping_changed(couple_id: int, list_id: int | None = None) -> None:
    broadcast_couple(
        couple_id,
        {"type": "shopping.changed", "list_id": list_id},
    )


def parse_bool(value) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in {"1", "true", "yes", "on", "sí", "si"}


def parse_amount(raw) -> Decimal | None:
    if raw is None or raw == "":
        return None
    value = str(raw).strip().replace("€", "").replace(" ", "")
    if "," in value and "." in value:
        value = value.replace(".", "").replace(",", ".")
    else:
        value = value.replace(",", ".")
    try:
        amount = Decimal(value)
    except (InvalidOperation, ValueError) as exc:
        raise ValidationError({"total_amount": "Importe no válido."}) from exc
    if amount <= 0:
        raise ValidationError({"total_amount": "El importe debe ser mayor que cero."})
    return amount.quantize(Decimal("0.01"))


class SupermarketViewSet(viewsets.ModelViewSet):
    serializer_class = SupermarketSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return Supermarket.objects.none()
        return Supermarket.objects.filter(couple=user.couple).order_by("name")

    def list(self, request, *args, **kwargs):
        from shopping.services import ensure_default_supermarkets

        ensure_default_supermarkets(request.user.couple)
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        supermarket = serializer.save(couple=self.request.user.couple)
        if getattr(serializer, "replayed", False):
            return supermarket
        transaction.on_commit(
            lambda: emit_shopping_changed(self.request.user.couple_id, None)
        )
        return supermarket

    def perform_update(self, serializer):
        supermarket = serializer.save()
        transaction.on_commit(
            lambda: emit_shopping_changed(self.request.user.couple_id, None)
        )
        return supermarket

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError as exc:
            raise ValidationError(
                {"detail": "No puedes borrar un supermercado que ya tiene listas."}
            ) from exc
        transaction.on_commit(
            lambda: emit_shopping_changed(self.request.user.couple_id, None)
        )


class ShoppingTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = ShoppingTemplateSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return ShoppingTemplate.objects.none()
        return (
            ShoppingTemplate.objects.filter(couple=user.couple)
            .prefetch_related("items")
            .order_by("name")
        )

    def perform_create(self, serializer):
        serializer.save(couple=self.request.user.couple)
        transaction.on_commit(
            lambda: emit_shopping_changed(self.request.user.couple_id, None)
        )

    def perform_update(self, serializer):
        serializer.save()
        transaction.on_commit(
            lambda: emit_shopping_changed(self.request.user.couple_id, None)
        )

    def perform_destroy(self, instance):
        couple_id = instance.couple_id
        instance.delete()
        transaction.on_commit(lambda: emit_shopping_changed(couple_id, None))


class ShoppingListViewSet(viewsets.ModelViewSet):
    serializer_class = ShoppingListSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return ShoppingList.objects.none()
        queryset = (
            ShoppingList.objects.filter(couple=user.couple)
            .select_related("supermarket", "budget_account", "created_by")
            .prefetch_related("items__checked_by")
        )
        status_filter = self.request.query_params.get("status")
        if status_filter in ShoppingList.Status.values:
            queryset = queryset.filter(status=status_filter)
        if self.request.query_params.get("closed") in {"1", "true", "yes"}:
            queryset = queryset.filter(status=ShoppingList.Status.CLOSED)
        supermarket = self.request.query_params.get("supermarket")
        if supermarket:
            queryset = queryset.filter(supermarket_id=supermarket)
        if self.request.query_params.get("closed") in {"1", "true", "yes"}:
            return queryset.order_by("-closed_at", "-id")
        return queryset.order_by("-shopping_date", "-created_at")

    def perform_create(self, serializer):
        shopping_list = serializer.save(couple=self.request.user.couple)
        if getattr(serializer, "replayed", False):
            return shopping_list
        template_id = self.request.data.get("template_id")
        if template_id:
            template = (
                ShoppingTemplate.objects.filter(
                    pk=template_id, couple=self.request.user.couple
                )
                .prefetch_related("items")
                .first()
            )
            if template:
                ShoppingItem.objects.bulk_create(
                    [
                        ShoppingItem(
                            shopping_list=shopping_list,
                            text=item.text,
                            position=item.position,
                        )
                        for item in template.items.all()
                    ]
                )
        transaction.on_commit(
            lambda: emit_shopping_changed(
                self.request.user.couple_id, shopping_list.id
            )
        )
        transaction.on_commit(
            lambda: schedule(
                notify_shopping_list_created,
                shopping_list.id,
                self.request.user.id,
            )
        )
        return shopping_list

    def perform_update(self, serializer):
        previous = {
            "supermarket_id": serializer.instance.supermarket_id,
            "shopping_date": serializer.instance.shopping_date,
            "reflect_expense": serializer.instance.reflect_expense,
            "budget_account_id": serializer.instance.budget_account_id,
        }
        shopping_list = serializer.save()
        changed = any(
            previous[key] != getattr(shopping_list, key)
            for key in previous
        )
        if changed:
            transaction.on_commit(
                lambda: emit_shopping_changed(
                    self.request.user.couple_id, shopping_list.id
                )
            )
            transaction.on_commit(
                lambda: schedule(
                    notify_shopping_list_edited,
                    shopping_list.id,
                    self.request.user.id,
                )
            )
        return shopping_list

    def perform_destroy(self, instance):
        couple_id = instance.couple_id
        list_id = instance.id
        label = list_label(instance)
        if instance.budget_transaction_id:
            BudgetTransaction.objects.filter(pk=instance.budget_transaction_id).delete()
        if instance.ticket:
            instance.ticket.delete(save=False)
        instance.delete()
        transaction.on_commit(
            lambda: emit_shopping_changed(couple_id, list_id)
        )
        transaction.on_commit(
            lambda: schedule(
                notify_shopping_list_deleted,
                couple_id,
                label,
                self.request.user.id,
            )
        )

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        shopping_list = self.get_object()
        if shopping_list.status == ShoppingList.Status.CLOSED:
            raise ValidationError({"detail": "Esta compra ya está cerrada."})
        items = list(shopping_list.items.all())
        if not items:
            raise ValidationError(
                {"detail": "Añade al menos un producto antes de cerrar."}
            )
        if not all(item.checked for item in items):
            raise ValidationError(
                {"detail": "Marca todos los productos antes de cerrar la compra."}
            )
        amount = parse_amount(request.data.get("total_amount"))
        if amount is None:
            raise ValidationError({"total_amount": "Introduce el importe gastado."})

        shopping_list.total_amount = amount
        if request.FILES.get("ticket"):
            shopping_list.ticket = validated_ticket(request.FILES["ticket"])
        shopping_list.status = ShoppingList.Status.CLOSED
        shopping_list.closed_at = timezone.now()
        shopping_list.save()
        sync_budget_expense(shopping_list, request.user)
        transaction.on_commit(
            lambda: emit_shopping_changed(request.user.couple_id, shopping_list.id)
        )
        return Response(
            self.get_serializer(self.get_queryset().get(pk=shopping_list.pk)).data
        )

    @action(detail=True, methods=["patch"], url_path="purchase")
    def update_purchase(self, request, pk=None):
        shopping_list = self.get_object()
        if shopping_list.status != ShoppingList.Status.CLOSED:
            raise ValidationError({"detail": "La compra todavía no está cerrada."})
        amount = parse_amount(request.data.get("total_amount"))
        if amount is not None:
            shopping_list.total_amount = amount

        reflect = parse_bool(request.data.get("reflect_expense"))
        if reflect is not None:
            shopping_list.reflect_expense = reflect

        raw_account = request.data.get("budget_account_id")
        if raw_account is not None:
            if str(raw_account) in {"", "0", "null", "None"}:
                shopping_list.budget_account = None
            else:
                from budgets.models import BudgetAccount

                account = BudgetAccount.objects.filter(
                    pk=raw_account, couple=request.user.couple
                ).first()
                if not account:
                    raise ValidationError(
                        {"budget_account_id": "Cuenta no válida."}
                    )
                shopping_list.budget_account = account

        if shopping_list.reflect_expense and not shopping_list.budget_account_id:
            raise ValidationError(
                {"budget_account_id": "Elige una cuenta para reflejar el gasto."}
            )

        if request.data.get("remove_ticket") in {"1", "true", "yes"}:
            if shopping_list.ticket:
                shopping_list.ticket.delete(save=False)
            shopping_list.ticket = None
        if request.FILES.get("ticket"):
            if shopping_list.ticket:
                shopping_list.ticket.delete(save=False)
            shopping_list.ticket = validated_ticket(request.FILES["ticket"])
        shopping_list.save()
        sync_budget_expense(shopping_list, request.user)
        transaction.on_commit(
            lambda: emit_shopping_changed(request.user.couple_id, shopping_list.id)
        )
        return Response(
            self.get_serializer(self.get_queryset().get(pk=shopping_list.pk)).data
        )


class ShoppingItemViewSet(viewsets.ModelViewSet):
    serializer_class = ShoppingItemSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return ShoppingItem.objects.none()
        queryset = ShoppingItem.objects.filter(
            shopping_list__couple=user.couple
        ).select_related("shopping_list", "checked_by")
        list_id = self.request.query_params.get("list")
        if list_id:
            queryset = queryset.filter(shopping_list_id=list_id)
        return queryset

    def perform_create(self, serializer):
        item = serializer.save()
        if getattr(serializer, "replayed", False):
            return item
        transaction.on_commit(
            lambda: emit_shopping_changed(
                item.shopping_list.couple_id, item.shopping_list_id
            )
        )
        transaction.on_commit(
            lambda: schedule(
                notify_shopping_list_edited,
                item.shopping_list_id,
                self.request.user.id,
            )
        )
        return item

    def perform_update(self, serializer):
        previous_text = serializer.instance.text
        was_checked = serializer.instance.checked
        item = serializer.save()
        if item.checked and not was_checked:
            item.checked_by = self.request.user
            item.checked_at = timezone.now()
            item.save(update_fields=["checked_by", "checked_at", "updated_at"])
        elif not item.checked and was_checked:
            item.checked_by = None
            item.checked_at = None
            item.save(update_fields=["checked_by", "checked_at", "updated_at"])
        if item.checked != was_checked or item.text != previous_text:
            transaction.on_commit(
                lambda: emit_shopping_changed(
                    item.shopping_list.couple_id, item.shopping_list_id
                )
            )
        if item.text != previous_text:
            transaction.on_commit(
                lambda: schedule(
                    notify_shopping_list_edited,
                    item.shopping_list_id,
                    self.request.user.id,
                )
            )
        return item

    def perform_destroy(self, instance):
        couple_id = instance.shopping_list.couple_id
        list_id = instance.shopping_list_id
        instance.delete()
        transaction.on_commit(
            lambda: emit_shopping_changed(couple_id, list_id)
        )
        transaction.on_commit(
            lambda: schedule(
                notify_shopping_list_edited, list_id, self.request.user.id
            )
        )
