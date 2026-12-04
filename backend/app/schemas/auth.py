from datetime import datetime

from pydantic import EmailStr, Field, field_validator

from app.models.enums import Role, SellerStatus, UserStatus
from app.schemas.base import CamelModel


class RegisterRequest(CamelModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=32)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters")
        return cleaned

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class LoginRequest(CamelModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(CamelModel):
    email: EmailStr


class ResetPasswordRequest(CamelModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(CamelModel):
    token: str = Field(min_length=16, max_length=256)


class ChangePasswordRequest(CamelModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class CsrfTokenResponse(CamelModel):
    csrf_token: str


class AuthUserResponse(CamelModel):
    id: str
    name: str
    email: str
    phone: str | None
    role: Role
    status: UserStatus
    email_verified: bool = False
    seller_status: SellerStatus | None = None
    seller_slug: str | None = None
    created_at: datetime


class MessageResponse(CamelModel):
    ok: bool = True
    message: str
