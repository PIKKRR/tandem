from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from accounts.models import Couple, PushSubscription, User


@admin.register(User)
class TandemUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        (
            "Tandem",
            {
                "fields": (
                    "display_name",
                    "couple",
                    "avatar_color",
                    "timezone",
                    "push_enabled",
                )
            },
        ),
    )
    list_display = ("username", "display_name", "couple", "is_staff", "is_active")
    list_filter = ("couple", "is_staff", "is_active")
    search_fields = ("username", "display_name", "email")


@admin.register(Couple)
class CoupleAdmin(admin.ModelAdmin):
    list_display = ("name", "invite_code", "created_at")
    search_fields = ("name", "invite_code")
    readonly_fields = ("created_at", "updated_at")


@admin.register(PushSubscription)
class PushSubscriptionAdmin(admin.ModelAdmin):
    list_display = ("user", "active", "created_at", "last_seen_at")
    list_filter = ("active",)
    search_fields = ("user__username", "endpoint")
    readonly_fields = ("created_at", "last_seen_at")
