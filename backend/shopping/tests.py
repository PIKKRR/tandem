import uuid
from decimal import Decimal
from io import BytesIO
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Couple, User
from budgets.models import BudgetAccount, BudgetTransaction
from shopping.models import ShoppingItem, ShoppingList, Supermarket
from shopping.services import (
    notify_shopping_list_created,
    notify_shopping_list_edited,
)


class ShoppingApiTests(APITestCase):
    def setUp(self):
        self.couple = Couple.objects.create(name="Raquel & Antonio")
        self.raquel = User.objects.create_user(
            username="raquel",
            password="telar2026",
            display_name="Raquel",
            couple=self.couple,
        )
        self.antonio = User.objects.create_user(
            username="antonio",
            password="telar2026",
            display_name="Antonio",
            couple=self.couple,
        )
        self.client.force_authenticate(self.raquel)
        self.supermarket = Supermarket.objects.get(
            couple=self.couple, name="Mercadona"
        )
        self.account = BudgetAccount.objects.create(
            couple=self.couple, name="Compra", color="#0A84FF"
        )

    def _list(self, **overrides):
        payload = {
            "supermarket_id": self.supermarket.id,
            "shopping_date": "2026-11-29",
            "reflect_expense": True,
            "budget_account_id": self.account.id,
        }
        payload.update(overrides)
        return self.client.post(
            reverse("shopping-list-list"), payload, format="json"
        )

    def _item(self, list_id, text, position=0):
        return self.client.post(
            reverse("shopping-item-list"),
            {
                "shopping_list_id": list_id,
                "text": text,
                "position": position,
            },
            format="json",
        )

    def _check(self, item_id, checked=True):
        return self.client.patch(
            reverse("shopping-item-detail", args=[item_id]),
            {"checked": checked},
            format="json",
        )

    def _close(self, list_id, amount="42,50"):
        return self.client.post(
            reverse("shopping-list-close", args=[list_id]),
            {"total_amount": amount},
            format="json",
        )

    def test_create_list_items_check_and_close_with_expense(self):
        created = self._list()
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        list_id = created.data["id"]
        first = self._item(list_id, "Tomates", 0)
        second = self._item(list_id, "Queso", 1)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.data)

        self._check(first.data["id"])
        response = self._close(list_id)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self._check(second.data["id"])
        response = self._close(list_id)
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["status"], "closed")
        self.assertEqual(Decimal(response.data["total_amount"]), Decimal("42.50"))

        shopping_list = ShoppingList.objects.get(pk=list_id)
        self.assertIsNotNone(shopping_list.budget_transaction_id)
        transaction = shopping_list.budget_transaction
        self.assertEqual(transaction.account, self.account)
        self.assertEqual(transaction.amount, Decimal("42.50"))
        self.assertEqual(transaction.tag.name, "Supermercado")
        self.assertEqual(transaction.kind, BudgetTransaction.Kind.EXPENSE)

    def test_close_rejects_a_non_image_ticket(self):
        created = self._list()
        list_id = created.data["id"]
        item = self._item(list_id, "Leche")
        self._check(item.data["id"])
        upload = SimpleUploadedFile(
            "ticket.html",
            b"<script>alert('xss')</script>",
            content_type="text/html",
        )
        response = self.client.post(
            reverse("shopping-list-close", args=[list_id]),
            {"total_amount": "10,00", "ticket": upload},
            format="multipart",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        shopping_list = ShoppingList.objects.get(pk=list_id)
        self.assertEqual(shopping_list.status, ShoppingList.Status.OPEN)
        self.assertFalse(shopping_list.ticket)

    def test_close_reencodes_a_valid_ticket_as_webp(self):
        created = self._list()
        list_id = created.data["id"]
        item = self._item(list_id, "Leche")
        self._check(item.data["id"])
        buffer = BytesIO()
        Image.new("RGB", (120, 80), (240, 80, 120)).save(buffer, format="PNG")
        upload = SimpleUploadedFile(
            "ticket.png",
            buffer.getvalue(),
            content_type="image/png",
        )
        response = self.client.post(
            reverse("shopping-list-close", args=[list_id]),
            {"total_amount": "10,00", "ticket": upload},
            format="multipart",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        shopping_list = ShoppingList.objects.get(pk=list_id)
        self.assertEqual(shopping_list.status, ShoppingList.Status.CLOSED)
        self.assertTrue(shopping_list.ticket.name.endswith(".webp"))

    def test_close_requires_all_products_checked(self):
        created = self._list()
        self._item(created.data["id"], "Leche")
        response = self._close(created.data["id"])
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Marca todos", str(response.data))

    def test_closed_purchase_can_start_or_stop_reflecting_expense(self):
        created = self._list(
            reflect_expense=False, budget_account_id=None
        )
        list_id = created.data["id"]
        item = self._item(list_id, "Pan")
        self._check(item.data["id"])
        self._close(list_id, "10,00")
        self.assertIsNone(
            ShoppingList.objects.get(pk=list_id).budget_transaction_id
        )

        response = self.client.patch(
            reverse("shopping-list-update-purchase", args=[list_id]),
            {
                "total_amount": "15,75",
                "reflect_expense": True,
                "budget_account_id": self.account.id,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        shopping_list = ShoppingList.objects.get(pk=list_id)
        self.assertTrue(shopping_list.reflect_expense)
        self.assertIsNotNone(shopping_list.budget_transaction_id)
        self.assertEqual(
            shopping_list.budget_transaction.amount, Decimal("15.75")
        )

        response = self.client.patch(
            reverse("shopping-list-update-purchase", args=[list_id]),
            {"reflect_expense": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        shopping_list.refresh_from_db()
        self.assertFalse(shopping_list.reflect_expense)
        self.assertIsNone(shopping_list.budget_transaction_id)

    def test_edit_closed_purchase_updates_expense(self):
        created = self._list()
        list_id = created.data["id"]
        item = self._item(list_id, "Pan")
        self._check(item.data["id"])
        self._close(list_id, "10,00")

        response = self.client.patch(
            reverse("shopping-list-update-purchase", args=[list_id]),
            {"total_amount": "15,75"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        shopping_list = ShoppingList.objects.get(pk=list_id)
        self.assertEqual(shopping_list.total_amount, Decimal("15.75"))
        shopping_list.budget_transaction.refresh_from_db()
        self.assertEqual(
            shopping_list.budget_transaction.amount, Decimal("15.75")
        )

    def test_template_can_seed_a_new_list(self):
        template = self.client.post(
            reverse("shopping-template-list"),
            {
                "name": "Compra semanal",
                "items": [
                    {"text": "Leche", "position": 0},
                    {"text": "Pan", "position": 1},
                    {"text": "Huevos", "position": 2},
                ],
            },
            format="json",
        )
        self.assertEqual(template.status_code, status.HTTP_201_CREATED, template.data)

        created = self._list(template_id=template.data["id"])

        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        items = ShoppingItem.objects.filter(
            shopping_list_id=created.data["id"]
        ).order_by("position")
        self.assertEqual(
            list(items.values_list("text", flat=True)),
            ["Leche", "Pan", "Huevos"],
        )

    def test_closed_purchase_products_can_be_edited(self):
        created = self._list()
        list_id = created.data["id"]
        item = self._item(list_id, "Pan")
        self._check(item.data["id"])
        self._close(list_id, "10,00")

        added = self._item(list_id, "Leche", 1)
        self.assertEqual(added.status_code, status.HTTP_201_CREATED, added.data)
        response = self.client.patch(
            reverse("shopping-item-detail", args=[added.data["id"]]),
            {"text": "Leche entera"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(
            ShoppingItem.objects.get(pk=added.data["id"]).text, "Leche entera"
        )

    def test_delete_purchase_removes_linked_expense(self):
        created = self._list()
        list_id = created.data["id"]
        item = self._item(list_id, "Pan")
        self._check(item.data["id"])
        self._close(list_id, "10,00")
        transaction_id = ShoppingList.objects.get(pk=list_id).budget_transaction_id

        response = self.client.delete(
            reverse("shopping-list-detail", args=[list_id])
        )
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(BudgetTransaction.objects.filter(pk=transaction_id).exists())

    def test_list_and_item_creation_are_idempotent(self):
        list_key = str(uuid.uuid4())
        first = self._list(client_mutation_id=list_key)
        second = self._list(client_mutation_id=list_key)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(
            ShoppingList.objects.filter(client_mutation_id=list_key).count(), 1
        )

        item_key = str(uuid.uuid4())
        item_payload = {
            "shopping_list_id": first.data["id"],
            "text": "Arroz",
            "client_mutation_id": item_key,
        }
        a = self.client.post(
            reverse("shopping-item-list"), item_payload, format="json"
        )
        b = self.client.post(
            reverse("shopping-item-list"), item_payload, format="json"
        )
        self.assertEqual(a.data["id"], b.data["id"])
        self.assertEqual(
            ShoppingItem.objects.filter(client_mutation_id=item_key).count(), 1
        )

    def test_supermarket_in_use_cannot_be_deleted(self):
        self._list()
        response = self.client.delete(
            reverse("supermarket-detail", args=[self.supermarket.id])
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("accounts.push.send_to_user", return_value=1)
    def test_list_created_and_edited_notifications(self, send_to_user):
        created = self._list()
        list_id = created.data["id"]

        sent = notify_shopping_list_created(list_id, self.raquel.id)
        self.assertEqual(sent, 1)
        _, payload = send_to_user.call_args.args
        self.assertIn("Mercadona", payload["body"])

        send_to_user.reset_mock()
        sent = notify_shopping_list_edited(list_id, self.raquel.id)
        self.assertEqual(sent, 1)
        _, payload = send_to_user.call_args.args
        self.assertIn("editado", payload["body"])
        self.assertIn("29/11/2026", payload["body"])

    def test_default_supermarkets_exist(self):
        names = set(
            Supermarket.objects.filter(couple=self.couple).values_list(
                "name", flat=True
            )
        )
        self.assertIn("Mercadona", names)
        self.assertIn("Carrefour", names)
        self.assertIn("Otros", names)
