from django.urls import path

from accounts.views import (
    AvatarView,
    CoupleView,
    LoginView,
    LogoutView,
    MeView,
    MembersView,
    PasswordChangeView,
    PushPublicKeyView,
    PushSubscribeView,
    PushTestView,
    PushUnsubscribeView,
    RegisterView,
    RotateInviteView,
)

urlpatterns = [
    path("login/", LoginView.as_view(), name="login"),
    path("register/", RegisterView.as_view(), name="register"),
    path("me/", MeView.as_view(), name="me"),
    path("avatar/", AvatarView.as_view(), name="avatar"),
    path("password/", PasswordChangeView.as_view(), name="password-change"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("couple/", CoupleView.as_view(), name="couple"),
    path("couple/rotate-invite/", RotateInviteView.as_view(), name="rotate-invite"),
    path("users/", MembersView.as_view(), name="members"),
    path("push/public-key/", PushPublicKeyView.as_view(), name="push-public-key"),
    path("push/subscribe/", PushSubscribeView.as_view(), name="push-subscribe"),
    path("push/unsubscribe/", PushUnsubscribeView.as_view(), name="push-unsubscribe"),
    path("push/test/", PushTestView.as_view(), name="push-test"),
]
