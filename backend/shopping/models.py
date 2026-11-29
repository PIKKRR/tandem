from django.conf import settings
from django.db import models
from django.utils import timezone


class Supermarket(models.Model):
    couple = models.ForeignKey(
        "accounts.Couple", on_delete=models.CASCADE, related_name="supermarkets"
    )
    name = models.CharField(max_length=60)
    color = models.CharField(max_length=7, default="#0A84FF")
    client_mutation_id = models.UUIDField(
        null=True, blank=True, unique=True, editable=False
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("name",)
        verbose_name = "supermercado"
        verbose_name_plural = "supermercados"
        constraints = [
            models.UniqueConstraint(
                fields=["couple", "name"], name="unique_supermarket_per_couple"
            )
        ]

    def __str__(self) -> str:
        return self.name


class ShoppingList(models.Model):
    class Status(models.TextChoices):
        OPEN = "open", "Abierta"
        CLOSED = "closed", "Cerrada"

    couple = models.ForeignKey(
        "accounts.Couple", on_delete=models.CASCADE, related_name="shopping_lists"
    )
    supermarket = models.ForeignKey(
        Supermarket, on_delete=models.PROTECT, related_name="shopping_lists"
    )
    shopping_date = models.DateField(default=timezone.localdate)
    reflect_expense = models.BooleanField(default=False)
    budget_account = models.ForeignKey(
        "budgets.BudgetAccount",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="shopping_lists",
    )
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.OPEN
    )
    total_amount = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True
    )
    ticket = models.ImageField(upload_to="tickets/", null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    budget_transaction = models.OneToOneField(
        "budgets.BudgetTransaction",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="shopping_list",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="shopping_lists",
    )
    client_mutation_id = models.UUIDField(
        null=True, blank=True, unique=True, editable=False
    )
    last_edit_notified_at = models.DateTimeField(null=True, blank=True)
    last_edit_notified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-shopping_date", "-created_at")
        verbose_name = "lista de la compra"
        verbose_name_plural = "listas de la compra"
        indexes = [
            models.Index(fields=["couple", "status", "shopping_date"]),
        ]

    def __str__(self) -> str:
        return f"{self.supermarket.name} · {self.shopping_date:%d/%m/%Y}"

    @property
    def checked_count(self) -> int:
        return sum(1 for item in self.items.all() if item.checked)

    @property
    def all_checked(self) -> bool:
        items = list(self.items.all())
        return bool(items) and all(item.checked for item in items)

    @property
    def pending_close(self) -> bool:
        return self.status == self.Status.OPEN and self.all_checked


class ShoppingItem(models.Model):
    shopping_list = models.ForeignKey(
        ShoppingList, on_delete=models.CASCADE, related_name="items"
    )
    text = models.CharField(max_length=200)
    checked = models.BooleanField(default=False)
    checked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    checked_at = models.DateTimeField(null=True, blank=True)
    position = models.PositiveIntegerField(default=0)
    client_mutation_id = models.UUIDField(
        null=True, blank=True, unique=True, editable=False
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "producto"
        verbose_name_plural = "productos"

    def __str__(self) -> str:
        return self.text


class ShoppingTemplate(models.Model):
    couple = models.ForeignKey(
        "accounts.Couple", on_delete=models.CASCADE, related_name="shopping_templates"
    )
    name = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("name",)
        verbose_name = "plantilla de compra"
        verbose_name_plural = "plantillas de compra"
        constraints = [
            models.UniqueConstraint(
                fields=["couple", "name"], name="unique_shopping_template_per_couple"
            )
        ]

    def __str__(self) -> str:
        return self.name


class ShoppingTemplateItem(models.Model):
    template = models.ForeignKey(
        ShoppingTemplate, on_delete=models.CASCADE, related_name="items"
    )
    text = models.CharField(max_length=200)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ("position", "id")
        verbose_name = "producto de plantilla"
        verbose_name_plural = "productos de plantilla"

    def __str__(self) -> str:
        return self.text
