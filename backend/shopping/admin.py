from django.contrib import admin

from shopping.models import ShoppingItem, ShoppingList, Supermarket


@admin.register(Supermarket)
class SupermarketAdmin(admin.ModelAdmin):
    list_display = ("name", "couple", "color")


@admin.register(ShoppingList)
class ShoppingListAdmin(admin.ModelAdmin):
    list_display = ("supermarket", "shopping_date", "status", "total_amount", "couple")
    list_filter = ("status", "supermarket")
    search_fields = ("supermarket__name",)


@admin.register(ShoppingItem)
class ShoppingItemAdmin(admin.ModelAdmin):
    list_display = ("text", "shopping_list", "checked", "position")
    list_filter = ("checked",)
    search_fields = ("text",)
