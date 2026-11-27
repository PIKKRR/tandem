import tempfile
from datetime import timedelta
from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Couple, User


class AuthApiTests(APITestCase):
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

    def test_login_with_username_and_remember(self):
        response = self.client.post(
            reverse("login"),
            {"username": "raquel", "password": "tandem2026", "remember": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(response.data["user"]["display_name"], "Raquel")

    def test_login_with_email(self):
        self.raquel.email = "raquel@example.com"
        self.raquel.save()
        response = self.client.post(
            reverse("login"),
            {"username": "raquel@example.com", "password": "tandem2026"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_register_requires_invite(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "nueva",
                "password": "unaClaveSegura123",
                "display_name": "Nueva",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_register_with_invite_joins_couple(self):
        other_couple = Couple.objects.create(name="Otro espacio")
        User.objects.create_user(
            username="otro",
            password="tandem2026",
            display_name="Otro",
            couple=other_couple,
        )
        response = self.client.post(
            reverse("register"),
            {
                "username": "nueva",
                "password": "unaClaveSegura123",
                "display_name": "Nueva",
                "invite_code": other_couple.invite_code,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            User.objects.get(username="nueva").couple_id, other_couple.id
        )

    def test_register_rejects_full_couple(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "tercera",
                "password": "unaClaveSegura123",
                "display_name": "Tercera",
                "invite_code": self.couple.invite_code,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_me_requires_token(self):
        response = self.client.get(reverse("me"))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.client.force_authenticate(self.raquel)
        response = self.client.get(reverse("me"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "raquel")

    def test_couple_includes_invite_and_members(self):
        self.client.force_authenticate(self.raquel)
        response = self.client.get(reverse("couple"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["members"]), 2)
        self.assertTrue(response.data["invite_code"])

    def test_change_password(self):
        self.client.force_authenticate(self.raquel)
        response = self.client.post(
            reverse("password-change"),
            {
                "current_password": "tandem2026",
                "new_password": "NuevaClaveSegura2026",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.raquel.refresh_from_db()
        self.assertTrue(self.raquel.check_password("NuevaClaveSegura2026"))

    def test_change_password_rejects_wrong_current(self):
        self.client.force_authenticate(self.raquel)
        response = self.client.post(
            reverse("password-change"),
            {
                "current_password": "incorrecta",
                "new_password": "NuevaClaveSegura2026",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.raquel.refresh_from_db()
        self.assertTrue(self.raquel.check_password("tandem2026"))

    def test_upload_and_remove_avatar(self):
        buffer = BytesIO()
        Image.new("RGB", (40, 30), (240, 80, 120)).save(buffer, format="PNG")
        upload = SimpleUploadedFile(
            "avatar.png", buffer.getvalue(), content_type="image/png"
        )
        self.client.force_authenticate(self.raquel)
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                response = self.client.post(
                    reverse("avatar"), {"avatar": upload}, format="multipart"
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
                self.assertTrue(
                    response.data["avatar_url"].startswith("/uploads/avatars/")
                )
                self.raquel.refresh_from_db()
                self.assertTrue(self.raquel.avatar)
                self.assertTrue(self.raquel.avatar.path.endswith(".webp"))

                response = self.client.delete(reverse("avatar"))
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.raquel.refresh_from_db()
                self.assertFalse(self.raquel.avatar)
