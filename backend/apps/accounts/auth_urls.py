from django.urls import path

from .auth_views import CsrfView, LoginView, LogoutView, MeView, PhoneOtpView, RefreshView, RegisterView

urlpatterns = [
    path("csrf/", CsrfView.as_view(), name="auth-csrf"),
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("phone/otp/", PhoneOtpView.as_view(), name="auth-phone-otp"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("refresh/", RefreshView.as_view(), name="auth-refresh"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
]
