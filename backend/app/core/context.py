"""Per-request context variables (`X-Request-ID` and caller IP) for structured logs and audits."""

from contextvars import ContextVar, Token
from uuid import uuid4

_request_id_var: ContextVar[str] = ContextVar("enku_request_id", default="")
_client_ip_var: ContextVar[str | None] = ContextVar("enku_client_ip", default=None)


def get_request_id() -> str:
    current = _request_id_var.get()
    if current:
        return current
    generated = str(uuid4())
    _request_id_var.set(generated)
    return generated


def set_request_id(request_id: str) -> Token[str]:
    cleaned = request_id.strip()[:128] if request_id else ""
    return _request_id_var.set(cleaned or str(uuid4()))


def reset_request_id(token: Token[str]) -> None:
    _request_id_var.reset(token)


def get_client_ip() -> str | None:
    return _client_ip_var.get()


def set_client_ip(ip: str | None) -> Token[str | None]:
    return _client_ip_var.set(ip)


def reset_client_ip(token: Token[str | None]) -> None:
    _client_ip_var.reset(token)
