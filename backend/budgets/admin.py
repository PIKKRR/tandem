from django.contrib import admin

from budgets.models import BudgetAccount, BudgetTag, BudgetTransaction


@admin.register(BudgetAccount)
class BudgetAccountAdmin(admin.ModelAdmin):
    list_display = ("name", "couple", "color", "created_at")
    list_filter = ("couple",)
    search_fields = ("name",)


@admin.register(BudgetTag)
class BudgetTagAdmin(admin.ModelAdmin):
    list_display = ("name", "couple", "color")
    list_filter = ("couple",)
    search_fields = ("name",)


@admin.register(BudgetTransaction)
class BudgetTransactionAdmin(admin.ModelAdmin):
    list_display = ("account", "kind", "amount", "tag", "occurred_on", "created_by")
    list_filter = ("kind", "account__couple", "tag")
    search_fields = ("description", "account__name")
