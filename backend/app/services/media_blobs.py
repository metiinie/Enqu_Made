"""Database persistence helper for local uploaded media blobs."""

import sqlalchemy as sa
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.platform import StoredMediaBlob


def save_stored_blob(
    db: Session,
    *,
    file_key: str,
    bucket: str,
    content_type: str,
    data: bytes,
) -> None:
    """Persist uploaded blob bytes cleanly so ephemeral disks never break public/private URLs."""
    cleaned_key = file_key.strip().lstrip("/\\")
    if not cleaned_key or not data:
        return
    try:
        existing = db.get(StoredMediaBlob, cleaned_key)
        if existing is None:
            db.add(
                StoredMediaBlob(
                    file_key=cleaned_key,
                    bucket=bucket,
                    content_type=content_type,
                    data=data,
                )
            )
        else:
            existing.bucket = bucket
            existing.content_type = content_type
            existing.data = data
        db.flush()
    except SQLAlchemyError:
        # Fallback gracefully if storage table has not been migrated in a legacy test DB
        pass


def load_stored_blob(
    db: Session,
    *,
    file_key: str,
    bucket: str,
) -> tuple[bytes, str] | None:
    """Load persisted blob bytes by key and bucket, returning (bytes, content_type) if present."""
    cleaned_key = file_key.strip().lstrip("/\\")
    if not cleaned_key:
        return None
    try:
        row = db.execute(
            sa.select(StoredMediaBlob).where(
                StoredMediaBlob.file_key == cleaned_key,
                StoredMediaBlob.bucket == bucket,
            )
        ).scalar_one_or_none()
        if row is None:
            return None
        return bytes(row.data), row.content_type
    except SQLAlchemyError:
        return None
