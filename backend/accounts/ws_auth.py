from urllib.parse import parse_qs

from asgiref.sync import sync_to_async
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import AccessToken

User = get_user_model()


class JwtAuthMiddleware:
    """Autentica WebSockets con el access token de SimpleJWT en ?token=."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        scope = dict(scope)
        scope["user"] = await self._get_user(scope)
        return await self.inner(scope, receive, send)

    async def _get_user(self, scope):
        query = parse_qs(scope.get("query_string", b"").decode())
        raw_token = (query.get("token") or [None])[0]
        if not raw_token:
            return AnonymousUser()
        try:
            token = AccessToken(raw_token)
        except (InvalidToken, TokenError):
            return AnonymousUser()
        user_id = token.get("user_id")
        if not user_id:
            return AnonymousUser()
        user = await sync_to_async(
            lambda: User.objects.select_related("couple")
            .filter(pk=user_id, is_active=True)
            .first()
        )()
        return user or AnonymousUser()
