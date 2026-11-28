from decimal import Decimal

from django.db.models import Sum
from rest_framework import serializers

from accounts.serializers import MemberSerializer
from budgets.models import BudgetAccount, BudgetTag, BudgetTransaction


class FlexibleDecimalField(serializers.DecimalField):
    """Acepta 32.13 y 32,13 (y cantidades con punto de miles)."""

    def to_internal_value(self, data):
        if isinstance(data, str):
            value = data.strip().replace("€", "").replace(" ", "")
            if "," in value and "." in value:
                value = value.replace(".", "").replace(",", ".")
            elif "," in value:
                value = value.replace(",", ".")
            data = value
        return super().to_internal_value(data)


class BudgetTagSerializer(serializers.ModelSerializer):
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = BudgetTag
        fields = ("id", "name", "color", "client_mutation_id")
        read_only_fields = ("id",)

    def create(self, validated_data):
        key = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        couple = validated_data.pop("couple", request.user.couple)
        if key:
            existing = BudgetTag.objects.filter(
                client_mutation_id=key, couple=couple
            ).first()
            if existing:
                self.replayed = True
                return existing
        self.replayed = False
        return BudgetTag.objects.create(
            couple=couple, client_mutation_id=key, **validated_data
        )

    def validate_name(self, value):
        value = " ".join(value.split()).strip()
        if not value:
            raise serializers.ValidationError("Escribe un nombre para la etiqueta.")
        request = self.context["request"]
        key = self.initial_data.get("client_mutation_id") if self.initial_data else None
        if key and BudgetTag.objects.filter(
            couple=request.user.couple, client_mutation_id=key
        ).exists():
            return value
        queryset = BudgetTag.objects.filter(
            couple=request.user.couple, name__iexact=value
        )
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("Ya existe una etiqueta con ese nombre.")
        return value


class BudgetAccountSerializer(serializers.ModelSerializer):
    balance = serializers.SerializerMethodField()
    income_total = serializers.SerializerMethodField()
    expense_total = serializers.SerializerMethodField()
    transaction_count = serializers.SerializerMethodField()
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = BudgetAccount
        fields = (
            "id",
            "name",
            "color",
            "balance",
            "income_total",
            "expense_total",
            "transaction_count",
            "client_mutation_id",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "balance",
            "income_total",
            "expense_total",
            "transaction_count",
            "created_at",
            "updated_at",
        )

    def create(self, validated_data):
        key = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        couple = validated_data.pop("couple", request.user.couple)
        if key:
            existing = BudgetAccount.objects.filter(
                client_mutation_id=key, couple=couple
            ).first()
            if existing:
                self.replayed = True
                return existing
        self.replayed = False
        return BudgetAccount.objects.create(
            couple=couple, client_mutation_id=key, **validated_data
        )

    def validate_name(self, value):
        value = " ".join(value.split()).strip()
        if not value:
            raise serializers.ValidationError("Escribe un nombre para la cuenta.")
        request = self.context["request"]
        key = self.initial_data.get("client_mutation_id") if self.initial_data else None
        if key and BudgetAccount.objects.filter(
            couple=request.user.couple, client_mutation_id=key
        ).exists():
            return value
        queryset = BudgetAccount.objects.filter(
            couple=request.user.couple, name__iexact=value
        )
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("Ya existe una cuenta con ese nombre.")
        return value

    def _total(self, obj, kind: str) -> Decimal:
        annotated = getattr(obj, f"{kind}_total", None)
        if annotated is not None:
            return annotated
        result = obj.transactions.filter(kind=kind).aggregate(total=Sum("amount"))
        return result["total"] or Decimal("0.00")

    def get_income_total(self, obj) -> str:
        return str(self._total(obj, "income"))

    def get_expense_total(self, obj) -> str:
        return str(self._total(obj, "expense"))

    def get_balance(self, obj) -> str:
        return str(self._total(obj, "income") - self._total(obj, "expense"))

    def get_transaction_count(self, obj) -> int:
        annotated = getattr(obj, "transaction_count", None)
        if annotated is not None:
            return annotated
        return obj.transactions.count()


class BudgetTransactionSerializer(serializers.ModelSerializer):
    account_id = serializers.PrimaryKeyRelatedField(
        source="account", queryset=BudgetAccount.objects.all(), write_only=True
    )
    tag_id = serializers.PrimaryKeyRelatedField(
        source="tag", queryset=BudgetTag.objects.all(), write_only=True
    )
    tag = BudgetTagSerializer(read_only=True)
    created_by = MemberSerializer(read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    amount = FlexibleDecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.01")
    )
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = BudgetTransaction
        fields = (
            "id",
            "account_id",
            "kind",
            "kind_label",
            "amount",
            "description",
            "tag",
            "tag_id",
            "client_mutation_id",
            "occurred_on",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "kind_label",
            "tag",
            "created_by",
            "created_at",
            "updated_at",
        )

    def create(self, validated_data):
        key = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        if key:
            existing = BudgetTransaction.objects.filter(
                client_mutation_id=key, account__couple=request.user.couple
            ).first()
            if existing:
                self.replayed = True
                return existing
        self.replayed = False
        if key:
            validated_data["client_mutation_id"] = key
        return super().create(validated_data)

    def validate(self, attrs):
        request = self.context["request"]
        account = attrs.get("account") or getattr(self.instance, "account", None)
        tag = attrs.get("tag") or getattr(self.instance, "tag", None)
        if account is None:
            raise serializers.ValidationError({"account_id": "Elige una cuenta."})
        if tag is None:
            raise serializers.ValidationError({"tag_id": "Elige una etiqueta."})
        if account.couple_id != request.user.couple_id:
            raise serializers.ValidationError({"account_id": "Cuenta no válida."})
        if tag.couple_id != request.user.couple_id:
            raise serializers.ValidationError({"tag_id": "Etiqueta no válida."})
        return attrs
