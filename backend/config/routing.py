from django.urls import path

from accounts.consumers import CoupleConsumer

websocket_urlpatterns = [
    path("ws/telar/", CoupleConsumer.as_asgi()),
]
