from django.urls import path

from accounts.consumers import CoupleConsumer

websocket_urlpatterns = [
    path("ws/tandem/", CoupleConsumer.as_asgi()),
]
