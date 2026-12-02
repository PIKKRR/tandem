import secrets

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models


INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_invite_code() -> str:
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))


class Couple(models.Model):
    """Espacio privado compartido por todas las personas del hogar."""

    name = models.CharField(max_length=80, default="Nuestro espacio")
    invite_code = models.CharField(max_length=12, unique=True, blank=True)
    invite_code_single_use = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "espacio"
        verbose_name_plural = "espacios"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if not self.invite_code:
            code = generate_invite_code()
            while Couple.objects.filter(invite_code=code).exists():
                code = generate_invite_code()
            self.invite_code = code
        super().save(*args, **kwargs)


class User(AbstractUser):
    """Usuario de Tandem. `display_name` es el nombre que ve el resto del espacio."""

    couple = models.ForeignKey(
        Couple,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="members",
    )
    display_name = models.CharField(max_length=60, blank=True)
    avatar_color = models.CharField(max_length=7, default="#0A84FF")
    avatar = models.ImageField(upload_to="avatars/", null=True, blank=True)
    timezone = models.CharField(max_length=64, default="Europe/Madrid")
    language = models.CharField(
        max_length=2,
        choices=(("es", "Español"), ("en", "English")),
        default="es",
    )
    push_enabled = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "usuario"
        verbose_name_plural = "usuarios"

    @property
    def name(self) -> str:
        return self.display_name or self.first_name or self.username

    @property
    def initials(self) -> str:
        parts = self.name.split()
        if len(parts) >= 2:
            return (parts[0][0] + parts[-1][0]).upper()
        return self.name[:2].upper()

    def __str__(self) -> str:
        return self.name


class PushSubscription(models.Model):
    """Suscripción Web Push de un dispositivo concreto."""

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="push_subscriptions"
    )
    endpoint = models.CharField(max_length=600, unique=True)
    p256dh = models.CharField(max_length=300)
    auth = models.CharField(max_length=120)
    user_agent = models.CharField(max_length=300, blank=True)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    last_error = models.TextField(blank=True)

    class Meta:
        verbose_name = "suscripción push"
        verbose_name_plural = "suscripciones push"
        indexes = [models.Index(fields=["user", "active"])]

    def __str__(self) -> str:
        return f"{self.user} · {self.endpoint[:48]}…"

    @property
    def as_webpush_info(self) -> dict:
        return {
            "endpoint": self.endpoint,
            "keys": {"p256dh": self.p256dh, "auth": self.auth},
        }
