from decimal import Decimal

from rest_framework import serializers

from accounts.serializers import MemberSerializer
from budgets.models import BudgetAccount
from shopping.models import (
    ShoppingItem,
    ShoppingList,
    ShoppingTemplate,
    ShoppingTemplateItem,
    Supermarket,
)


class SupermarketSerializer(serializers.ModelSerializer):
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = Supermarket
        fields = ("id", "name", "color", "client_mutation_id")
        read_only_fields = ("id",)

    def validate_name(self, value):
        value = " ".join(value.split()).strip()
        if not value:
            raise serializers.ValidationError("Escribe un nombre.")
        request = self.context["request"]
        key = self.initial_data.get("client_mutation_id") if self.initial_data else None
        if key and Supermarket.objects.filter(
            couple=request.user.couple, client_mutation_id=key
        ).exists():
            return value
        queryset = Supermarket.objects.filter(
            couple=request.user.couple, name__iexact=value
        )
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("Ya existe ese supermercado.")
        return value

    def create(self, validated_data):
        key = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        couple = validated_data.pop("couple", request.user.couple)
        if key:
            existing = Supermarket.objects.filter(
                client_mutation_id=key, couple=couple
            ).first()
            if existing:
                self.replayed = True
                return existing
        self.replayed = False
        return Supermarket.objects.create(
            couple=couple, client_mutation_id=key, **validated_data
        )


class ShoppingTemplateItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShoppingTemplateItem
        fields = ("id", "text", "position")
        read_only_fields = ("id",)


class ShoppingTemplateSerializer(serializers.ModelSerializer):
    items = ShoppingTemplateItemSerializer(many=True, required=False)

    class Meta:
        model = ShoppingTemplate
        fields = ("id", "name", "items", "created_at", "updated_at")
        read_only_fields = ("id", "created_at", "updated_at")

    def validate_name(self, value):
        value = " ".join(value.split()).strip()
        if not value:
            raise serializers.ValidationError("Escribe un nombre.")
        request = self.context["request"]
        queryset = ShoppingTemplate.objects.filter(
            couple=request.user.couple, name__iexact=value
        )
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("Ya existe una plantilla con ese nombre.")
        return value

    def create(self, validated_data):
        items = validated_data.pop("items", [])
        request = self.context["request"]
        couple = validated_data.pop("couple", request.user.couple)
        template = ShoppingTemplate.objects.create(couple=couple, **validated_data)
        for index, item in enumerate(items):
            ShoppingTemplateItem.objects.create(
                template=template,
                text=item["text"],
                position=item.get("position", index),
            )
        return template

    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        instance.name = validated_data.get("name", instance.name)
        instance.save()
        if items is not None:
            instance.items.all().delete()
            for index, item in enumerate(items):
                ShoppingTemplateItem.objects.create(
                    template=instance,
                    text=item["text"],
                    position=item.get("position", index),
                )
        return instance


class ShoppingItemSerializer(serializers.ModelSerializer):
    shopping_list_id = serializers.PrimaryKeyRelatedField(
        source="shopping_list",
        queryset=ShoppingList.objects.all(),
        write_only=True,
    )
    checked_by = MemberSerializer(read_only=True)
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = ShoppingItem
        fields = (
            "id",
            "shopping_list_id",
            "text",
            "checked",
            "checked_by",
            "checked_at",
            "position",
            "client_mutation_id",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "checked_by",
            "checked_at",
            "created_at",
            "updated_at",
        )

    def validate_text(self, value):
        value = " ".join(value.split()).strip()
        if not value:
            raise serializers.ValidationError("Escribe un producto.")
        return value

    def validate(self, attrs):
        request = self.context["request"]
        shopping_list = attrs.get("shopping_list") or getattr(
            self.instance, "shopping_list", None
        )
        if shopping_list is None:
            raise serializers.ValidationError(
                {"shopping_list_id": "Elige una lista."}
            )
        if shopping_list.couple_id != request.user.couple_id:
            raise serializers.ValidationError(
                {"shopping_list_id": "Lista no válida."}
            )
        return attrs

    def create(self, validated_data):
        key = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        if key:
            existing = ShoppingItem.objects.filter(
                client_mutation_id=key,
                shopping_list__couple=request.user.couple,
            ).first()
            if existing:
                self.replayed = True
                return existing
        self.replayed = False
        if key:
            validated_data["client_mutation_id"] = key
        return super().create(validated_data)


class ShoppingListSerializer(serializers.ModelSerializer):
    supermarket = SupermarketSerializer(read_only=True)
    supermarket_id = serializers.PrimaryKeyRelatedField(
        source="supermarket",
        queryset=Supermarket.objects.all(),
        write_only=True,
    )
    budget_account_id = serializers.PrimaryKeyRelatedField(
        source="budget_account",
        queryset=BudgetAccount.objects.all(),
        write_only=True,
        allow_null=True,
        required=False,
    )
    budget_account = serializers.SerializerMethodField()
    items = ShoppingItemSerializer(many=True, read_only=True)
    created_by = MemberSerializer(read_only=True)
    ticket_url = serializers.SerializerMethodField()
    checked_count = serializers.SerializerMethodField()
    item_count = serializers.SerializerMethodField()
    pending_close = serializers.SerializerMethodField()
    client_mutation_id = serializers.UUIDField(
        write_only=True, required=False, allow_null=True
    )

    class Meta:
        model = ShoppingList
        fields = (
            "id",
            "supermarket",
            "supermarket_id",
            "shopping_date",
            "reflect_expense",
            "budget_account",
            "budget_account_id",
            "status",
            "total_amount",
            "ticket_url",
            "closed_at",
            "items",
            "created_by",
            "checked_count",
            "item_count",
            "pending_close",
            "client_mutation_id",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "supermarket",
            "budget_account",
            "status",
            "total_amount",
            "ticket_url",
            "closed_at",
            "items",
            "created_by",
            "checked_count",
            "item_count",
            "pending_close",
            "created_at",
            "updated_at",
        )

    def validate(self, attrs):
        request = self.context["request"]
        supermarket = attrs.get("supermarket") or getattr(
            self.instance, "supermarket", None
        )
        if supermarket and supermarket.couple_id != request.user.couple_id:
            raise serializers.ValidationError(
                {"supermarket_id": "Supermercado no válido."}
            )
        account = attrs.get("budget_account") or getattr(
            self.instance, "budget_account", None
        )
        if account and account.couple_id != request.user.couple_id:
            raise serializers.ValidationError(
                {"budget_account_id": "Cuenta no válida."}
            )
        reflect = attrs.get(
            "reflect_expense",
            getattr(self.instance, "reflect_expense", False),
        )
        if reflect and not account:
            raise serializers.ValidationError(
                {"budget_account_id": "Elige una cuenta para reflejar el gasto."}
            )
        return attrs

    def create(self, validated_data):
        key = validated_data.pop("client_mutation_id", None)
        request = self.context["request"]
        couple = validated_data.pop("couple", request.user.couple)
        if key:
            existing = ShoppingList.objects.filter(
                client_mutation_id=key, couple=couple
            ).first()
            if existing:
                self.replayed = True
                return existing
        self.replayed = False
        return ShoppingList.objects.create(
            couple=couple, created_by=request.user, client_mutation_id=key, **validated_data
        )

    def get_budget_account(self, obj):
        if not obj.budget_account:
            return None
        return {
            "id": obj.budget_account.id,
            "name": obj.budget_account.name,
            "color": obj.budget_account.color,
        }

    def get_ticket_url(self, obj):
        return obj.ticket.url if obj.ticket else None

    def get_checked_count(self, obj) -> int:
        return sum(1 for item in obj.items.all() if item.checked)

    def get_item_count(self, obj) -> int:
        return len(obj.items.all())

    def get_pending_close(self, obj) -> bool:
        items = list(obj.items.all())
        return obj.status == ShoppingList.Status.OPEN and bool(items) and all(
            item.checked for item in items
        )
