import io
import uuid
from urllib.parse import urlparse

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from accounts.models import PushSubscription
from accounts.serializers import (
    CoupleSerializer,
    MeUpdateSerializer,
    MemberSerializer,
    PasswordChangeSerializer,
    RegisterSerializer,
    TelarTokenObtainPairSerializer,
    UserSerializer,
)
from accounts.services import notify_couple, upsert_subscription
from accounts.push import send_test_notification

User = get_user_model()
Image.MAX_IMAGE_PIXELS = 25_000_000

# Solo los servicios push que usan los navegadores habituales. Evita que una
# suscripción manipulada convierta el envío de push en un SSRF interno.
ALLOWED_PUSH_HOST_SUFFIXES = (
    "fcm.googleapis.com",
    "googleapis.com",
    "push.services.mozilla.com",
    "notify.windows.com",
    "push.apple.com",
)


def valid_push_endpoint(endpoint: str) -> bool:
    parsed = urlparse(endpoint)
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    host = parsed.hostname.lower().rstrip(".")
    return any(
        host == suffix or host.endswith(f".{suffix}")
        for suffix in ALLOWED_PUSH_HOST_SUFFIXES
    )


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    serializer_class = TelarTokenObtainPairSerializer


class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.save()
        couple = data["user"].get("couple") if isinstance(data["user"], dict) else None
        if couple:
            notify_couple(
                User.objects.get(pk=data["user"]["id"]).couple,
                {"type": "couple.changed"},
            )
        return Response(data, status=status.HTTP_201_CREATED)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = MeUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh = request.data.get("refresh")
        if refresh:
            try:
                RefreshToken(refresh).blacklist()
            except TokenError:
                pass
        return Response(status=status.HTTP_204_NO_CONTENT)


class AvatarView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get("avatar")
        if not upload:
            return Response(
                {"detail": "Adjunta una imagen en el campo avatar."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if upload.size > 5 * 1024 * 1024:
            return Response(
                {"detail": "La imagen no puede superar 5 MB."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            image = Image.open(upload)
            image.verify()
            upload.seek(0)
            image = Image.open(upload)
            image = ImageOps.exif_transpose(image)
            image = ImageOps.fit(
                image.convert("RGB"),
                (512, 512),
                method=Image.Resampling.LANCZOS,
                centering=(0.5, 0.5),
            )
            output = io.BytesIO()
            image.save(output, format="WEBP", quality=86, method=6)
        except (
            Image.DecompressionBombError,
            UnidentifiedImageError,
            OSError,
            ValueError,
        ):
            return Response(
                {"detail": "El archivo no es una imagen válida."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        old_avatar = request.user.avatar
        filename = f"user_{request.user.id}_{uuid.uuid4().hex[:10]}.webp"
        request.user.avatar.save(
            filename, ContentFile(output.getvalue()), save=True
        )
        if old_avatar and old_avatar.name != request.user.avatar.name:
            old_avatar.delete(save=False)
        if request.user.couple_id:
            notify_couple(request.user.couple, {"type": "couple.changed"})
        return Response(UserSerializer(request.user).data)

    def delete(self, request):
        if request.user.avatar:
            request.user.avatar.delete(save=True)
        if request.user.couple_id:
            notify_couple(request.user.couple, {"type": "couple.changed"})
        return Response(UserSerializer(request.user).data)


class PasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PasswordChangeSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Contraseña actualizada."})


class CoupleView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        couple = request.user.couple
        if not couple:
            return Response(
                {"detail": "Todavía no perteneces a ningún espacio."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(CoupleSerializer(couple).data)


class RotateInviteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        couple = request.user.couple
        if not couple:
            return Response(status=status.HTTP_404_NOT_FOUND)
        couple.invite_code = ""
        couple.save(update_fields=["invite_code", "updated_at"])
        notify_couple(couple, {"type": "couple.changed"})
        return Response(CoupleSerializer(couple).data)


class MembersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not request.user.couple:
            return Response([])
        return Response(MemberSerializer(request.user.couple.members.all(), many=True).data)


class PushPublicKeyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.conf import settings

        return Response(
            {
                "public_key": settings.VAPID_PUBLIC_KEY,
                "enabled": settings.PUSH_ENABLED,
            }
        )


class PushSubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        endpoint = request.data.get("endpoint")
        keys = request.data.get("keys") or {}
        p256dh = keys.get("p256dh")
        auth = keys.get("auth")
        if not endpoint or not p256dh or not auth:
            return Response(
                {"detail": "Suscripción push incompleta."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not valid_push_endpoint(endpoint):
            return Response(
                {"detail": "Suscripción push no válida."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        subscription = upsert_subscription(
            request.user,
            endpoint=endpoint,
            p256dh=p256dh,
            auth=auth,
            user_agent=request.META.get("HTTP_USER_AGENT", ""),
        )
        return Response(
            {"id": subscription.id, "active": subscription.active},
            status=status.HTTP_201_CREATED,
        )


class PushUnsubscribeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        endpoint = request.data.get("endpoint")
        if not endpoint:
            return Response(status=status.HTTP_400_BAD_REQUEST)
        PushSubscription.objects.filter(user=request.user, endpoint=endpoint).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PushTestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        sent = send_test_notification(request.user)
        if sent == 0:
            return Response(
                {
                    "detail": "No hay dispositivos suscritos o Web Push no está configurado.",
                    "sent": 0,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response({"detail": "Notificación enviada.", "sent": sent})
