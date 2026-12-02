from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import Couple, PushSubscription, User

UserModel = get_user_model()

AVATAR_COLORS = ["#FF375F", "#5E5CE6", "#0A84FF", "#30D158", "#FF9F0A", "#BF5AF2"]


class CoupleSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Couple
        fields = ("id", "name", "invite_code")


class MemberSerializer(serializers.ModelSerializer):
    name = serializers.CharField(read_only=True)
    initials = serializers.CharField(read_only=True)
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "display_name",
            "name",
            "initials",
            "avatar_color",
            "avatar_url",
            "timezone",
        )

    def get_avatar_url(self, obj):
        return obj.avatar.url if obj.avatar else None


class CoupleSerializer(serializers.ModelSerializer):
    members = MemberSerializer(many=True, read_only=True)

    class Meta:
        model = Couple
        fields = ("id", "name", "invite_code", "members", "created_at")


class UserSerializer(serializers.ModelSerializer):
    name = serializers.CharField(read_only=True)
    initials = serializers.CharField(read_only=True)
    avatar_url = serializers.SerializerMethodField()
    couple = CoupleSummarySerializer(read_only=True)

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "display_name",
            "name",
            "initials",
            "avatar_color",
            "avatar_url",
            "timezone",
            "language",
            "push_enabled",
            "couple",
            "is_staff",
        )

    def get_avatar_url(self, obj):
        return obj.avatar.url if obj.avatar else None


class MeUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("display_name", "avatar_color", "timezone", "language", "push_enabled")

    def validate_avatar_color(self, value):
        if value and not value.startswith("#"):
            raise serializers.ValidationError("El color debe ser hexadecimal, por ejemplo #0A84FF.")
        return value


class TandemTokenObtainPairSerializer(TokenObtainPairSerializer):
    remember = serializers.BooleanField(default=True, write_only=True)

    def validate(self, attrs):
        self.remember = attrs.get("remember", True)
        identifier = attrs.get(self.username_field, "")
        user = (
            UserModel.objects.filter(username__iexact=identifier).first()
            or UserModel.objects.filter(email__iexact=identifier).first()
        )
        if user:
            attrs[self.username_field] = user.get_username()
        try:
            data = super().validate(attrs)
        except AuthenticationFailed as exc:
            raise AuthenticationFailed(
                "Usuario o contraseña incorrectos."
            ) from exc
        data["user"] = UserSerializer(self.user).data
        data["remember"] = self.remember
        return data

    def get_token(self, user):
        token = super().get_token(user)
        if not getattr(self, "remember", True):
            token.set_exp(lifetime=timedelta(hours=18))
        return token


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, min_length=8)
    display_name = serializers.CharField(max_length=60)
    invite_code = serializers.CharField(required=False, allow_blank=True, max_length=12)
    couple_name = serializers.CharField(required=False, allow_blank=True, max_length=80)
    language = serializers.ChoiceField(choices=("es", "en"), default="es")
    remember = serializers.BooleanField(default=True)

    def validate_username(self, value):
        if UserModel.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("Ese nombre de usuario ya existe.")
        if not value.replace("_", "").replace("-", "").isalnum():
            raise serializers.ValidationError(
                "Usa solo letras, números, guiones o guiones bajos."
            )
        return value

    def validate(self, attrs):
        invite_code = (attrs.get("invite_code") or "").strip().upper()
        couple = None
        if invite_code:
            couple = Couple.objects.filter(invite_code__iexact=invite_code).first()
            if not couple:
                raise serializers.ValidationError(
                    {"invite_code": "Código de invitación no válido."}
                )
        elif not settings.ALLOW_NEW_COUPLES:
            raise serializers.ValidationError(
                {"invite_code": "Introduce el código de invitación."}
            )

        validate_password(attrs["password"])
        attrs["couple"] = couple
        attrs["invite_code"] = invite_code
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        couple = validated_data.get("couple")
        invite_code = validated_data.get("invite_code") or ""
        if couple is None:
            couple = Couple.objects.create(
                name=(validated_data.get("couple_name") or "Nuestro espacio").strip()
                or "Nuestro espacio"
            )
        else:
            couple = Couple.objects.select_for_update().get(pk=couple.pk)
            if invite_code and couple.invite_code.upper() != invite_code.upper():
                raise serializers.ValidationError(
                    {"invite_code": "Código de invitación no válido."}
                )
        member_count = couple.members.count()
        user = UserModel(
            username=validated_data["username"],
            display_name=validated_data["display_name"].strip(),
            couple=couple,
            timezone=settings.TANDEM_TIME_ZONE,
            language=validated_data.get("language", "es"),
            avatar_color=AVATAR_COLORS[member_count % len(AVATAR_COLORS)],
        )
        user.set_password(validated_data["password"])
        user.save()

        if couple.invite_code_single_use:
            couple.invite_code = ""
            couple.invite_code_single_use = False
            couple.save(
                update_fields=[
                    "invite_code",
                    "invite_code_single_use",
                    "updated_at",
                ]
            )

        refresh = RefreshToken.for_user(user)
        if not validated_data.get("remember", True):
            refresh.set_exp(lifetime=timedelta(hours=18))
        return {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "remember": validated_data.get("remember", True),
            "user": UserSerializer(user).data,
        }


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("La contraseña actual no es correcta.")
        return value

    def validate_new_password(self, value):
        validate_password(value, self.context["request"].user)
        return value

    def save(self):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        return user


class PushSubscriptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PushSubscription
        fields = ("id", "endpoint", "created_at", "last_seen_at", "active")
        read_only_fields = ("id", "created_at", "last_seen_at", "active")
