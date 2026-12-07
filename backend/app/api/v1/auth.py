from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.auth.csrf import issue_csrf_cookie, verify_csrf
from app.auth.guards import require_user
from app.auth.sessions import (
    clear_session_cookie,
    extract_session_cookie,
    revoke_session_by_token,
    set_session_cookie,
)
from app.core.config import get_settings
from app.core.ratelimit import extract_client_ip, rate_limit
from app.db.session import get_db
from app.models.user import User
from app.providers.mail import Mailer, get_mailer
from app.schemas.auth import (
    AuthUserResponse,
    ChangePasswordRequest,
    CsrfTokenResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.services import auth as auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_ip(request: Request) -> str | None:
    return extract_client_ip(request)


@router.get("/csrf", response_model=CsrfTokenResponse)
def get_csrf_token(request: Request, response: Response) -> CsrfTokenResponse:
    response.headers["Cache-Control"] = "private, no-store"
    existing = request.cookies.get(get_settings().csrf_cookie_name)
    token = issue_csrf_cookie(response, existing)
    return CsrfTokenResponse(csrf_token=token)


@router.post(
    "/register",
    response_model=AuthUserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit("auth.register", limit=10, window_seconds=300, key_by_email=True))
    ],
)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthUserResponse:
    verify_csrf(request)
    user, raw_token = auth_service.register_customer(
        db,
        payload,
        user_agent=request.headers.get("user-agent"),
        ip_address=_client_ip(request),
    )
    set_session_cookie(response, raw_token)
    existing_csrf = request.cookies.get(get_settings().csrf_cookie_name)
    if existing_csrf:
        issue_csrf_cookie(response, existing_csrf)
    return auth_service.to_auth_user_response(user)


@router.post(
    "/login",
    response_model=AuthUserResponse,
    dependencies=[
        Depends(rate_limit("auth.login", limit=10, window_seconds=300, key_by_email=True))
    ],
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthUserResponse:
    verify_csrf(request)
    raw_prev = extract_session_cookie(request)
    if raw_prev:
        revoke_session_by_token(db, raw_prev)
    user, raw_token = auth_service.authenticate_user(
        db,
        payload,
        user_agent=request.headers.get("user-agent"),
        ip_address=_client_ip(request),
    )
    set_session_cookie(response, raw_token)
    existing_csrf = request.cookies.get(get_settings().csrf_cookie_name)
    if existing_csrf:
        issue_csrf_cookie(response, existing_csrf)
    return auth_service.to_auth_user_response(user)


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> MessageResponse:
    verify_csrf(request)
    raw_token = extract_session_cookie(request)
    revoke_session_by_token(db, raw_token)
    db.flush()
    clear_session_cookie(response)
    return MessageResponse(message="Signed out.")


@router.get("/me", response_model=AuthUserResponse)
def me(user: User = Depends(require_user)) -> AuthUserResponse:
    return auth_service.to_auth_user_response(user)


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[
        Depends(rate_limit("auth.forgot_password", limit=5, window_seconds=300, key_by_email=True))
    ],
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> MessageResponse:
    verify_csrf(request)
    auth_service.request_password_reset(db, email=payload.email, mailer=mailer)
    return MessageResponse(
        message="If an account exists for that email, a password reset link has been sent."
    )


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth.reset_password", limit=5, window_seconds=300))],
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    verify_csrf(request)
    auth_service.confirm_password_reset(
        db,
        raw_token=payload.token,
        new_password=payload.new_password,
    )
    return MessageResponse(message="Your password has been updated. Please sign in.")


@router.post(
    "/verify-email",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit("auth.verify_email", limit=10, window_seconds=300))],
)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    verify_csrf(request)
    auth_service.verify_email_token(db, raw_token=payload.token)
    return MessageResponse(message="Your email address has been verified.")


@router.post(
    "/resend-verification",
    response_model=MessageResponse,
    dependencies=[
        Depends(
            rate_limit(
                "auth.resend_verification",
                limit=5,
                window_seconds=300,
                key_by_user=True,
            )
        )
    ],
)
def resend_verification(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    auth_service.resend_verification_email(db, user=user)
    return MessageResponse(message="Verification email queued.")


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    auth_service.change_user_password(
        db,
        user=user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        keep_raw_session_token=extract_session_cookie(request),
    )
    return MessageResponse(message="Password updated.")
