from rest_framework.routers import DefaultRouter

from events.views import EventViewSet, OccurrenceViewSet

router = DefaultRouter()
router.register("events", EventViewSet, basename="event")
router.register("occurrences", OccurrenceViewSet, basename="occurrence")

urlpatterns = router.urls
