from decimal import Decimal

from django.db import transaction
from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.deletion import ProtectedError
from django.db.models.functions import Coalesce
from rest_framework import viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated

from budgets.models import BudgetAccount, BudgetTag, BudgetTransaction
from budgets.serializers import (
    BudgetAccountSerializer,
    BudgetTagSerializer,
    BudgetTransactionSerializer,
)
from budgets.services import (
    schedule_budget_transaction_notification,
)
from events.realtime import broadcast_couple


MONEY_FIELD = DecimalField(max_digits=14, decimal_places=2)


def emit_budget_changed(couple_id: int, account_id: int | None = None) -> None:
    broadcast_couple(
        couple_id,
        {"type": "budget.changed", "account_id": account_id},
    )


class BudgetTagViewSet(viewsets.ModelViewSet):
    serializer_class = BudgetTagSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return BudgetTag.objects.none()
        return BudgetTag.objects.filter(couple=user.couple).order_by("name")

    def list(self, request, *args, **kwargs):
        from budgets.services import ensure_default_tags

        ensure_default_tags(request.user.couple)
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        tag = serializer.save(couple=self.request.user.couple)
        if getattr(serializer, "replayed", False):
            return tag
        transaction.on_commit(
            lambda: emit_budget_changed(self.request.user.couple_id, None)
        )
        return tag

    def perform_update(self, serializer):
        tag = serializer.save()
        transaction.on_commit(
            lambda: emit_budget_changed(self.request.user.couple_id, None)
        )
        return tag

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError as exc:
            raise ValidationError(
                {
                    "detail": "No puedes borrar una etiqueta que ya tiene movimientos."
                }
            ) from exc
        transaction.on_commit(
            lambda: emit_budget_changed(self.request.user.couple_id, None)
        )


class BudgetAccountViewSet(viewsets.ModelViewSet):
    serializer_class = BudgetAccountSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return BudgetAccount.objects.none()
        return (
            BudgetAccount.objects.filter(couple=user.couple)
            .annotate(
                income_total=Coalesce(
                    Sum(
                        "transactions__amount",
                        filter=Q(
                            transactions__kind=BudgetTransaction.Kind.INCOME
                        ),
                    ),
                    Value(Decimal("0.00")),
                    output_field=MONEY_FIELD,
                ),
                expense_total=Coalesce(
                    Sum(
                        "transactions__amount",
                        filter=Q(
                            transactions__kind=BudgetTransaction.Kind.EXPENSE
                        ),
                    ),
                    Value(Decimal("0.00")),
                    output_field=MONEY_FIELD,
                ),
                transaction_count=Count("transactions", distinct=True),
            )
            .order_by("name")
        )

    def perform_create(self, serializer):
        account = serializer.save(couple=self.request.user.couple)
        if getattr(serializer, "replayed", False):
            return account
        transaction.on_commit(
            lambda: emit_budget_changed(self.request.user.couple_id, account.id)
        )
        return account

    def perform_update(self, serializer):
        account = serializer.save()
        transaction.on_commit(
            lambda: emit_budget_changed(self.request.user.couple_id, account.id)
        )
        return account

    def perform_destroy(self, instance):
        couple_id = instance.couple_id
        account_id = instance.id
        instance.delete()
        transaction.on_commit(lambda: emit_budget_changed(couple_id, account_id))


class BudgetTransactionViewSet(viewsets.ModelViewSet):
    serializer_class = BudgetTransactionSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        if not user.couple_id:
            return BudgetTransaction.objects.none()
        queryset = BudgetTransaction.objects.filter(
            account__couple=user.couple
        ).select_related("account", "tag", "created_by")
        account_id = self.request.query_params.get("account")
        if account_id:
            queryset = queryset.filter(account_id=account_id)
        kind = self.request.query_params.get("kind")
        if kind in BudgetTransaction.Kind.values:
            queryset = queryset.filter(kind=kind)
        return queryset

    def perform_create(self, serializer):
        budget_transaction = serializer.save(created_by=self.request.user)
        if getattr(serializer, "replayed", False):
            return budget_transaction
        couple_id = budget_transaction.account.couple_id
        transaction.on_commit(
            lambda: emit_budget_changed(couple_id, budget_transaction.account_id)
        )
        transaction.on_commit(
            lambda: schedule_budget_transaction_notification(
                budget_transaction.id, self.request.user.id
            )
        )
        return budget_transaction

    def perform_update(self, serializer):
        budget_transaction = serializer.save()
        couple_id = budget_transaction.account.couple_id
        transaction.on_commit(
            lambda: emit_budget_changed(couple_id, budget_transaction.account_id)
        )
        return budget_transaction

    def perform_destroy(self, instance):
        couple_id = instance.account.couple_id
        account_id = instance.account_id
        instance.delete()
        transaction.on_commit(lambda: emit_budget_changed(couple_id, account_id))
