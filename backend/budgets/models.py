from decimal import Decimal

from django.conf import settings
from django.db import models
from django.utils import timezone


class BudgetTag(models.Model):
    """Etiqueta compartida para clasificar ingresos y gastos."""

    couple = models.ForeignKey(
        "accounts.Couple", on_delete=models.CASCADE, related_name="budget_tags"
    )
    name = models.CharField(max_length=40)
    color = models.CharField(max_length=7, default="#0A84FF")
    client_mutation_id = models.UUIDField(
        null=True, blank=True, unique=True, editable=False
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("name",)
        verbose_name = "etiqueta de gastos"
        verbose_name_plural = "etiquetas de gastos"
        constraints = [
            models.UniqueConstraint(
                fields=["couple", "name"], name="unique_budget_tag_per_couple"
            )
        ]

    def __str__(self) -> str:
        return self.name


class BudgetAccount(models.Model):
    """Sobre de dinero compartido: ingresos menos gastos."""

    couple = models.ForeignKey(
        "accounts.Couple", on_delete=models.CASCADE, related_name="budget_accounts"
    )
    name = models.CharField(max_length=60)
    color = models.CharField(max_length=7, default="#0A84FF")
    client_mutation_id = models.UUIDField(
        null=True, blank=True, unique=True, editable=False
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("name",)
        verbose_name = "cuenta de gastos"
        verbose_name_plural = "cuentas de gastos"
        constraints = [
            models.UniqueConstraint(
                fields=["couple", "name"], name="unique_budget_account_per_couple"
            )
        ]

    def __str__(self) -> str:
        return self.name


class BudgetTransaction(models.Model):
    class Kind(models.TextChoices):
        EXPENSE = "expense", "Gasto"
        INCOME = "income", "Ingreso"

    account = models.ForeignKey(
        BudgetAccount, on_delete=models.CASCADE, related_name="transactions"
    )
    tag = models.ForeignKey(
        BudgetTag, on_delete=models.PROTECT, related_name="transactions"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="budget_transactions",
    )
    kind = models.CharField(max_length=7, choices=Kind.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    description = models.TextField(blank=True)
    client_mutation_id = models.UUIDField(
        null=True, blank=True, unique=True, editable=False
    )
    occurred_on = models.DateField(default=timezone.localdate)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-occurred_on", "-created_at", "-id")
        verbose_name = "movimiento"
        verbose_name_plural = "movimientos"
        indexes = [
            models.Index(fields=["account", "occurred_on"]),
            models.Index(fields=["account", "kind"]),
        ]

    def __str__(self) -> str:
        sign = "+" if self.kind == self.Kind.INCOME else "-"
        return f"{sign}{self.amount} · {self.account.name}"

    @property
    def signed_amount(self) -> Decimal:
        if self.kind == self.Kind.INCOME:
            return self.amount
        return -self.amount
