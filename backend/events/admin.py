from django.contrib import admin

from events.models import (
    Event,
    EventOccurrence,
    OccurrenceParticipant,
    ReminderDelivery,
    ReminderRule,
    SnoozeLog,
)


class ReminderRuleInline(admin.TabularInline):
    model = ReminderRule
    extra = 1


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("title", "couple", "type", "starts_at", "recurrence", "is_active")
    list_filter = ("type", "recurrence", "is_active", "couple")
    search_fields = ("title", "description")
    date_hierarchy = "starts_at"
    filter_horizontal = ("participants",)
    inlines = (ReminderRuleInline,)


@admin.register(EventOccurrence)
class EventOccurrenceAdmin(admin.ModelAdmin):
    list_display = ("event", "starts_at", "is_cancelled")
    list_filter = ("is_cancelled", "event__type")
    search_fields = ("event__title",)
    date_hierarchy = "starts_at"
    raw_id_fields = ("event",)


@admin.register(OccurrenceParticipant)
class OccurrenceParticipantAdmin(admin.ModelAdmin):
    list_display = ("occurrence", "user", "status", "completed_at", "snoozed_until")
    list_filter = ("status",)
    search_fields = ("user__username", "occurrence__event__title")
    raw_id_fields = ("occurrence", "user")


@admin.register(ReminderDelivery)
class ReminderDeliveryAdmin(admin.ModelAdmin):
    list_display = ("occurrence", "user", "scheduled_at", "status", "is_snooze")
    list_filter = ("status", "is_snooze")
    search_fields = ("user__username", "occurrence__event__title")
    raw_id_fields = ("occurrence", "user", "rule")


@admin.register(ReminderRule)
class ReminderRuleAdmin(admin.ModelAdmin):
    list_display = ("event", "offset_minutes", "at_time", "is_active")
    list_filter = ("is_active",)
    raw_id_fields = ("event",)


@admin.register(SnoozeLog)
class SnoozeLogAdmin(admin.ModelAdmin):
    list_display = ("occurrence", "user", "until", "minutes", "created_at")
    raw_id_fields = ("occurrence", "user")
