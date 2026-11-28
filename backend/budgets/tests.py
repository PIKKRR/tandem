from decimal import Decimal
import uuid
from unittest.mock import patch

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Couple, User
from budgets.models import BudgetAccount, BudgetTag, BudgetTransaction
from budgets.services import notify_budget_transaction


class BudgetApiTests(APITestCase):
    def setUp(self):
        self.couple = Couple.objects.create(name="Raquel & Antonio")
        self.raquel = User.objects.create_user(
            username="raquel",
            password="tandem2026",
            display_name="Raquel",
            couple=self.couple,
        )
        self.antonio = User.objects.create_user(
            username="antonio",
            password="tandem2026",
            display_name="Antonio",
            couple=self.couple,
        )
        self.client.force_authenticate(self.raquel)
        self.tag = BudgetTag.objects.create(
            couple=self.couple, name="Cine", color="#BF5AF2"
        )
        self.account = BudgetAccount.objects.create(
            couple=self.couple, name="Ocio", color="#BF5AF2"
        )

    def _transaction(self, **overrides):
        payload = {
            "account_id": self.account.id,
            "tag_id": self.tag.id,
            "kind": "expense",
            "amount": "50.25",
            "description": "Cena",
            "occurred_on": "2026-11-28",
        }
        payload.update(overrides)
        return self.client.post(
            reverse("budget-transaction-list"), payload, format="json"
        )

    def test_account_balance_is_income_minus_expenses(self):
        self._transaction(kind="income", amount="300.50")
        self._transaction(kind="expense", amount="50.25")

        response = self.client.get(reverse("budget-account-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        account = response.data[0]
        self.assertEqual(Decimal(account["income_total"]), Decimal("300.50"))
        self.assertEqual(Decimal(account["expense_total"]), Decimal("50.25"))
        self.assertEqual(Decimal(account["balance"]), Decimal("250.25"))
        self.assertEqual(account["transaction_count"], 2)

    def test_amount_accepts_comma_and_dot(self):
        comma = self._transaction(amount="32,13")
        dot = self._transaction(amount="32.13")

        self.assertEqual(comma.status_code, status.HTTP_201_CREATED, comma.data)
        self.assertEqual(dot.status_code, status.HTTP_201_CREATED, dot.data)
        self.assertEqual(Decimal(comma.data["amount"]), Decimal("32.13"))
        self.assertEqual(Decimal(dot.data["amount"]), Decimal("32.13"))

    def test_amount_and_tag_are_required(self):
        response = self.client.post(
            reverse("budget-transaction-list"),
            {"account_id": self.account.id, "kind": "expense"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("amount", response.data)
        self.assertIn("tag_id", response.data)

    def test_cannot_use_tag_from_another_couple(self):
        other = Couple.objects.create(name="Otra")
        foreign_tag = BudgetTag.objects.create(
            couple=other, name="Ajena", color="#FF375F"
        )

        response = self._transaction(tag_id=foreign_tag.id)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("tag_id", response.data)

    def test_tag_with_transactions_cannot_be_deleted(self):
        self._transaction()

        response = self.client.delete(
            reverse("budget-tag-detail", args=[self.tag.id])
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(BudgetTag.objects.filter(pk=self.tag.id).exists())

    @patch("budgets.views.schedule_budget_transaction_notification")
    def test_transaction_is_idempotent_with_client_key(self, schedule):
        key = str(uuid.uuid4())

        with self.captureOnCommitCallbacks(execute=True):
            first = self._transaction(client_mutation_id=key)
            second = self._transaction(client_mutation_id=key)

        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.data)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(
            BudgetTransaction.objects.filter(client_mutation_id=key).count(), 1
        )
        schedule.assert_called_once()

    def test_account_is_idempotent_with_client_key(self):
        key = str(uuid.uuid4())
        payload = {
            "name": "Gasolina",
            "color": "#0A84FF",
            "client_mutation_id": key,
        }

        first = self.client.post(
            reverse("budget-account-list"), payload, format="json"
        )
        second = self.client.post(
            reverse("budget-account-list"), payload, format="json"
        )

        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.data)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(
            BudgetAccount.objects.filter(client_mutation_id=key).count(), 1
        )

    @patch("budgets.views.schedule_budget_transaction_notification")
    def test_creating_transaction_schedules_push(self, schedule):
        with self.captureOnCommitCallbacks(execute=True):
            response = self._transaction()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        schedule.assert_called_once_with(response.data["id"], self.raquel.id)

    @patch("accounts.push.send_to_user", return_value=1)
    def test_transaction_notification_targets_partner(self, send_to_user):
        response = self._transaction(kind="income", amount="300.50")
        transaction = BudgetTransaction.objects.get(pk=response.data["id"])

        sent = notify_budget_transaction(transaction.id, self.raquel.id)

        self.assertEqual(sent, 1)
        send_to_user.assert_called_once()
        recipient, payload = send_to_user.call_args.args
        self.assertEqual(recipient, self.antonio)
        self.assertIn("Raquel", payload["body"])
        self.assertIn("ingreso", payload["body"])
        self.assertIn("300,50", payload["body"])
        self.assertIn("Ocio", payload["title"])

    def test_tag_defaults_exist_for_new_couple(self):
        names = set(
            BudgetTag.objects.filter(couple=self.couple).values_list(
                "name", flat=True
            )
        )
        for expected in {"Comida", "Transporte", "Ocio", "Casa", "Salud", "Otros"}:
            self.assertIn(expected, names)
