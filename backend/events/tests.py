from datetime import timedelta
import uuid
from unittest.mock import patch

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Couple, User
from events.models import (
    Event,
    EventOccurrence,
    OccurrenceParticipant,
    ParticipantStatus,
    ReminderDelivery,
    SnoozeLog,
)
from events.services import (
    complete_occurrence,
    dispatch_due_deliveries,
    notify_event_created,
    notify_occurrence_status,
    snooze_occurrence,
)


class EventApiTests(APITestCase):
    def setUp(self):
        self.couple = Couple.objects.create(name="Raquel & Antonio")
        self.raquel = User.objects.create_user(
            username="raquel",
            password="tandem2026",
            display_name="Raquel",
            couple=self.couple,
            avatar_color="#FF375F",
        )
        self.antonio = User.objects.create_user(
            username="antonio",
            password="tandem2026",
            display_name="Antonio",
            couple=self.couple,
            avatar_color="#5E5CE6",
        )
        self.client.force_authenticate(self.raquel)

    def _create_shared_event(self, **overrides):
        starts = timezone.now() + timedelta(days=1, hours=2)
        payload = {
            "title": "Medicación compartida",
            "description": "Una pastilla cada uno",
            "type": "medication",
            "starts_at": starts.isoformat(),
            "ends_at": (starts + timedelta(minutes=30)).isoformat(),
            "participant_ids": [self.raquel.id, self.antonio.id],
            "recurrence": "weekly",
            "recurrence_weekdays": [0, 2, 4],
            "recurrence_end_date": (starts + timedelta(days=21)).date().isoformat(),
            "timezone": "Europe/Madrid",
            "reminders": [
                {"offset_minutes": 60},
                {"offset_minutes": 1440, "at_time": "09:00:00"},
            ],
        }
        payload.update(overrides)
        return self.client.post(reverse("event-list"), payload, format="json")

    def test_create_event_materializes_occurrences_and_reminders(self):
        response = self._create_shared_event()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        event = Event.objects.get(pk=response.data["id"])
        occurrences = EventOccurrence.objects.filter(event=event, is_cancelled=False)
        self.assertGreater(occurrences.count(), 0)
        self.assertLessEqual(occurrences.count(), 10)
        for occurrence in occurrences:
            self.assertEqual(occurrence.participant_states.count(), 2)
            self.assertTrue(
                occurrence.starts_at.astimezone(
                    timezone.get_current_timezone()
                ).weekday()
                in {0, 2, 4}
            )
        self.assertTrue(
            ReminderDelivery.objects.filter(
                occurrence__event=event, status="pending"
            ).exists()
        )

    @patch("events.serializers.schedule_event_created_notification")
    def test_create_event_schedules_partner_notification(self, schedule):
        with self.captureOnCommitCallbacks(execute=True):
            response = self._create_shared_event()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        schedule.assert_called_once_with(response.data["id"], self.raquel.id)

    def test_create_event_is_idempotent_with_client_key(self):
        key = str(uuid.uuid4())

        first = self._create_shared_event(client_mutation_id=key)
        second = self._create_shared_event(client_mutation_id=key)

        self.assertEqual(first.status_code, status.HTTP_201_CREATED, first.data)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED, second.data)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(Event.objects.filter(client_mutation_id=key).count(), 1)
        self.assertGreater(
            EventOccurrence.objects.filter(event_id=first.data["id"]).count(), 0
        )

    @patch("accounts.push.send_to_user", return_value=1)
    def test_event_created_notification_targets_partner(self, send_to_user):
        response = self._create_shared_event()
        event = Event.objects.get(pk=response.data["id"])

        sent = notify_event_created(event.id, self.raquel.id)

        self.assertEqual(sent, 1)
        send_to_user.assert_called_once()
        recipient, payload = send_to_user.call_args.args
        self.assertEqual(recipient, self.antonio)
        self.assertIn("Raquel", payload["title"])
        self.assertIn("Medicación compartida", payload["body"])
        self.assertEqual(payload["data"]["url"], f"/events/{event.id}")

    @patch("events.services.schedule_occurrence_status_notification")
    def test_complete_schedules_notification_for_partner(self, schedule):
        response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=response.data["id"])
            .order_by("starts_at")
            .first()
        )
        with self.captureOnCommitCallbacks(execute=True):
            complete_occurrence(occurrence, self.raquel)
            complete_occurrence(occurrence, self.raquel)

        schedule.assert_called_once_with(occurrence.id, self.raquel.id, "completed")

    @patch("events.services.schedule_occurrence_status_notification")
    def test_snooze_is_idempotent_with_client_key(self, schedule):
        response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=response.data["id"])
            .order_by("starts_at")
            .first()
        )
        until = timezone.now() + timedelta(hours=2)
        key = uuid.uuid4()

        with self.captureOnCommitCallbacks(execute=True):
            snooze_occurrence(occurrence, self.raquel, until, 120, key)
            snooze_occurrence(occurrence, self.raquel, until, 120, key)

        self.assertEqual(
            SnoozeLog.objects.filter(
                occurrence=occurrence, client_mutation_id=key
            ).count(),
            1,
        )
        self.assertEqual(
            ReminderDelivery.objects.filter(
                occurrence=occurrence, is_snooze=True
            ).count(),
            1,
        )
        schedule.assert_called_once_with(
            occurrence.id, self.raquel.id, "snoozed", until
        )

    @patch("accounts.push.send_to_user", return_value=1)
    def test_completion_notification_targets_pending_partner(self, send_to_user):
        response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=response.data["id"])
            .order_by("starts_at")
            .first()
        )
        complete_occurrence(occurrence, self.raquel)

        sent = notify_occurrence_status(occurrence.id, self.raquel.id, "completed")

        self.assertEqual(sent, 1)
        send_to_user.assert_called_once()
        recipient, payload = send_to_user.call_args.args
        self.assertEqual(recipient, self.antonio)
        self.assertIn("Raquel", payload["body"])
        self.assertIn("completado", payload["body"])
        self.assertEqual(payload["data"]["occurrenceId"], occurrence.id)

    @patch("accounts.push.send_to_user", return_value=1)
    def test_snooze_notification_targets_pending_partner(self, send_to_user):
        response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=response.data["id"])
            .order_by("starts_at")
            .first()
        )
        until = timezone.now() + timedelta(hours=2)
        snooze_occurrence(occurrence, self.raquel, until, minutes=120)

        sent = notify_occurrence_status(
            occurrence.id, self.raquel.id, "snoozed", until
        )

        self.assertEqual(sent, 1)
        send_to_user.assert_called_once()
        recipient, payload = send_to_user.call_args.args
        self.assertEqual(recipient, self.antonio)
        self.assertIn("Raquel", payload["body"])
        self.assertIn("pospuesto", payload["body"])
        self.assertIn("action=snooze", payload["data"]["url"])

    @patch("accounts.push.send_to_user", return_value=1)
    def test_individual_completion_does_not_notify_partner(self, send_to_user):
        starts = timezone.now() + timedelta(days=1)
        response = self.client.post(
            reverse("event-list"),
            {
                "title": "Cita individual",
                "type": "appointment",
                "starts_at": starts.isoformat(),
                "participant_ids": [self.raquel.id],
                "recurrence": "none",
            },
            format="json",
        )
        occurrence = EventOccurrence.objects.get(
            event_id=response.data["id"], is_cancelled=False
        )
        complete_occurrence(occurrence, self.raquel)

        sent = notify_occurrence_status(occurrence.id, self.raquel.id, "completed")

        self.assertEqual(sent, 0)
        send_to_user.assert_not_called()

    def test_occurrence_list_filters_shared_status(self):
        create_response = self._create_shared_event()
        event_id = create_response.data["id"]
        occurrence = (
            EventOccurrence.objects.filter(event_id=event_id, is_cancelled=False)
            .order_by("starts_at")
            .first()
        )
        url = reverse("occurrence-list")
        response = self.client.get(
            url,
            {
                "from": (timezone.now() - timedelta(days=1)).isoformat(),
                "to": (timezone.now() + timedelta(days=40)).isoformat(),
                "filter": "upcoming",
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in response.data]
        self.assertIn(occurrence.id, ids)

    def test_shared_completion_requires_both_people(self):
        create_response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=create_response.data["id"])
            .order_by("starts_at")
            .first()
        )
        url = reverse("occurrence-complete", args=[occurrence.id])

        response = self.client.post(url, {"completed": True}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["global_status"], "in_progress")
        self.assertEqual(response.data["my_status"], "completed")
        states = {
            state["user"]["username"]: state["status"]
            for state in response.data["participant_states"]
        }
        self.assertEqual(states["raquel"], "completed")
        self.assertEqual(states["antonio"], "pending")

        self.client.force_authenticate(self.antonio)
        response = self.client.post(url, {"completed": True}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["global_status"], "completed")

    def test_shared_completion_requires_every_member(self):
        carol = User.objects.create_user(
            username="carol",
            password="tandem2026",
            display_name="Carol",
            couple=self.couple,
            avatar_color="#0A84FF",
        )
        create_response = self._create_shared_event(
            participant_ids=[self.raquel.id, self.antonio.id, carol.id]
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        occurrence = (
            EventOccurrence.objects.filter(event_id=create_response.data["id"])
            .order_by("starts_at")
            .first()
        )
        self.assertEqual(occurrence.participant_states.count(), 3)
        url = reverse("occurrence-complete", args=[occurrence.id])

        for user in (self.raquel, self.antonio):
            self.client.force_authenticate(user)
            response = self.client.post(url, {"completed": True}, format="json")
            self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
            self.assertEqual(response.data["global_status"], "in_progress")

        self.client.force_authenticate(carol)
        response = self.client.post(url, {"completed": True}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["global_status"], "completed")

    def test_individual_event_completes_with_one_person(self):
        starts = timezone.now() + timedelta(days=1)
        response = self.client.post(
            reverse("event-list"),
            {
                "title": "Cita individual",
                "type": "appointment",
                "starts_at": starts.isoformat(),
                "participant_ids": [self.raquel.id],
                "recurrence": "none",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        occurrence = EventOccurrence.objects.get(
            event_id=response.data["id"], is_cancelled=False
        )
        response = self.client.post(
            reverse("occurrence-complete", args=[occurrence.id]),
            {"completed": True},
            format="json",
        )
        self.assertEqual(response.data["global_status"], "completed")

    def test_snooze_keeps_original_time_and_creates_new_delivery(self):
        create_response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=create_response.data["id"])
            .order_by("starts_at")
            .first()
        )
        original_start = occurrence.starts_at
        response = self.client.post(
            reverse("occurrence-snooze", args=[occurrence.id]),
            {"minutes": 15},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        occurrence.refresh_from_db()
        self.assertEqual(occurrence.starts_at, original_start)
        state = OccurrenceParticipant.objects.get(
            occurrence=occurrence, user=self.raquel
        )
        self.assertEqual(state.status, ParticipantStatus.SNOOZED)
        self.assertIsNotNone(state.snoozed_until)
        self.assertTrue(
            occurrence.deliveries.filter(
                user=self.raquel, is_snooze=True, status="pending"
            ).exists()
        )
        self.assertEqual(response.data["my_status"], "snoozed")
        self.assertTrue(response.data["my_snoozed_until"])

    def test_cannot_complete_event_of_another_couple(self):
        other_couple = Couple.objects.create(name="Otra pareja")
        other_user = User.objects.create_user(
            username="otra",
            password="tandem2026",
            display_name="Otra",
            couple=other_couple,
        )
        other_event = Event.objects.create(
            couple=other_couple,
            created_by=other_user,
            title="Privado",
            starts_at=timezone.now() + timedelta(days=1),
        )
        other_event.participants.set([other_user])
        from events.services import sync_and_schedule

        sync_and_schedule(other_event)
        occurrence = other_event.occurrences.get(is_cancelled=False)
        response = self.client.get(
            reverse("occurrence-detail", args=[occurrence.id])
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_participant_cannot_complete(self):
        other_couple = Couple.objects.create(name="Otra pareja")
        other_user = User.objects.create_user(
            username="otra2",
            password="tandem2026",
            display_name="Otra",
            couple=other_couple,
        )
        starts = timezone.now() + timedelta(days=1)
        event = Event.objects.create(
            couple=self.couple,
            created_by=self.raquel,
            title="Solo Antonio",
            starts_at=starts,
        )
        event.participants.set([self.antonio])
        from events.services import sync_and_schedule

        sync_and_schedule(event)
        occurrence = event.occurrences.get(is_cancelled=False)
        response = self.client.post(
            reverse("occurrence-complete", args=[occurrence.id]),
            {"completed": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_update_event_propagates_and_cancels_stale_future_occurrences(self):
        create_response = self._create_shared_event()
        event = Event.objects.get(pk=create_response.data["id"])
        new_start = timezone.now() + timedelta(days=2, hours=1)
        response = self.client.patch(
            reverse("event-detail", args=[event.id]),
            {
                "starts_at": new_start.isoformat(),
                "ends_at": (new_start + timedelta(minutes=30)).isoformat(),
                "recurrence": "daily",
                "recurrence_end_date": (
                    new_start + timedelta(days=3)
                ).date().isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertTrue(
            EventOccurrence.objects.filter(
                event=event, is_cancelled=False, starts_at__gte=new_start
            ).exists()
        )

    def test_delete_event(self):
        create_response = self._create_shared_event()
        event_id = create_response.data["id"]
        response = self.client.delete(reverse("event-detail", args=[event_id]))
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Event.objects.filter(pk=event_id).exists())

    def test_scheduler_sends_due_reminder(self):
        create_response = self._create_shared_event()
        occurrence = (
            EventOccurrence.objects.filter(event_id=create_response.data["id"])
            .order_by("starts_at")
            .first()
        )
        delivery = ReminderDelivery.objects.create(
            occurrence=occurrence,
            user=self.raquel,
            scheduled_at=timezone.now() - timedelta(minutes=1),
            status="pending",
        )
        with patch("accounts.push.send_to_user", return_value=1) as sender:
            processed = dispatch_due_deliveries()
        self.assertGreaterEqual(processed, 1)
        sender.assert_called()
        delivery.refresh_from_db()
        self.assertEqual(delivery.status, "sent")
        self.assertIsNotNone(delivery.sent_at)
