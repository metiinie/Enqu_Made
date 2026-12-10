"""Typed platform settings registry (`SETTINGS_REGISTRY`) & service (`docs/BUSINESS_RULES.md` §11).

All configurable business rules live here. Settings marked `requires_confirmation=True`
(`[CONFIRM]`) surface `is_confirmed = False` (`confirmed_at IS NULL`) until an admin
explicitly updates or confirms them.
"""

from dataclasses import dataclass
from threading import Lock
from time import monotonic
from typing import Any, Literal

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.cache import invalidate_public_cache
from app.core.dates import EAT_TZ_NAME, now_utc
from app.core.exceptions import NotFoundError, ValidationAppError
from app.models.platform import Setting
from app.services.audit import record_audit

SettingValueType = Literal["int", "int_or_null", "float", "bool", "enum", "int_list"]


@dataclass(frozen=True, slots=True)
class SettingSpec:
    key: str
    value_type: SettingValueType
    default: Any
    group: str
    label: str
    description: str
    requires_confirmation: bool = False
    options: tuple[str, ...] = ()
    min_value: float | None = None
    max_value: float | None = None


SETTINGS_REGISTRY: tuple[SettingSpec, ...] = (
    SettingSpec(
        key="fees.commissionBps",
        value_type="int_or_null",
        default=500,
        group="fees",
        label="Product listing commission (basis points)",
        description=(
            "500 = 5% added onto seller base price for buyer listing price (1000 = 10%). "
            "Set 0 or null for 0%."
        ),
        requires_confirmation=True,
        min_value=0,
        max_value=10_000,
    ),
    SettingSpec(
        key="fees.commissionFixedMinor",
        value_type="int_or_null",
        default=None,
        group="fees",
        label="Fixed commission per item (santim)",
        description="Integer santim (100 = ETB 1). While unset, fixed commission is 0.",
        requires_confirmation=True,
        min_value=0,
        max_value=100_000_000,
    ),
    SettingSpec(
        key="payouts.cycleDays",
        value_type="int_or_null",
        default=None,
        group="fees",
        label="Payout settlement cycle (days)",
        description="Target number of days between manual seller settlements.",
        requires_confirmation=True,
        min_value=1,
        max_value=365,
    ),
    SettingSpec(
        key="payouts.holdDays",
        value_type="int",
        default=0,
        group="fees",
        label="Payout hold window after delivery (days)",
        description="Minimum days after delivery before an item is eligible for payout settlement.",
        requires_confirmation=True,
        min_value=0,
        max_value=90,
    ),
    SettingSpec(
        key="checkout.reservationMinutes",
        value_type="int",
        default=30,
        group="checkout",
        label="Stock reservation window (minutes)",
        description="Unpaid checkout orders expire and restock after this many minutes.",
        requires_confirmation=False,
        min_value=1,
        max_value=1440,
    ),
    SettingSpec(
        key="checkout.maxPendingOrders",
        value_type="int",
        default=3,
        group="checkout",
        label="Maximum simultaneous unpaid orders per customer",
        description="Anti-hoarding limit on concurrent PENDING_PAYMENT orders per buyer.",
        requires_confirmation=False,
        min_value=1,
        max_value=50,
    ),
    SettingSpec(
        key="delivery.mode",
        value_type="enum",
        default="ADMIN",
        options=("SELLER", "ADMIN"),
        group="delivery",
        label="Delivery coordination mode",
        description="Whether deliveries are coordinated by the seller or by Enku Made admins.",
        requires_confirmation=True,
    ),
    SettingSpec(
        key="fulfilment.acceptWithinHours",
        value_type="int_or_null",
        default=48,
        group="delivery",
        label="Seller order acceptance SLA (hours)",
        description=(
            "Shipments still PENDING past this SLA are cancelled and refunded automatically."
        ),
        requires_confirmation=True,
        min_value=1,
        max_value=720,
    ),
    SettingSpec(
        key="refunds.requestWindowDays",
        value_type="int_or_null",
        default=None,
        group="delivery",
        label="Customer refund request window after delivery (days)",
        description=(
            "Days after delivery during which buyers can submit a refund request (null = open)."
        ),
        requires_confirmation=True,
        min_value=1,
        max_value=365,
    ),
    SettingSpec(
        key="moderation.productsRequireReview",
        value_type="bool",
        default=True,
        group="moderation",
        label="Require admin review before publishing products",
        description="When enabled, new listings enter PENDING_REVIEW before appearing publicly.",
        requires_confirmation=True,
    ),
    SettingSpec(
        key="auth.requireVerifiedEmailForCheckout",
        value_type="bool",
        default=False,
        group="moderation",
        label="Require verified email before checkout",
        description=(
            "Proposal: require email verification prior to checkout (confirm True or False)."
        ),
        requires_confirmation=True,
    ),
    SettingSpec(
        key="reviews.minCountToShowRating",
        value_type="int",
        default=3,
        group="reviews",
        label="Minimum reviews to display star average",
        description="Products/artisans below this count show 'Not enough reviews yet'.",
        requires_confirmation=False,
        min_value=1,
        max_value=100,
    ),
    SettingSpec(
        key="reviews.editWindowDays",
        value_type="int",
        default=7,
        group="reviews",
        label="Review edit window (days)",
        description="Days after submission during which a verified buyer may edit their review.",
        requires_confirmation=True,
        min_value=0,
        max_value=90,
    ),
    SettingSpec(
        key="reviews.windowDays",
        value_type="int",
        default=60,
        group="reviews",
        label="Review submission window after delivery (days)",
        description="Days after item delivery during which a verified buyer may post a review.",
        requires_confirmation=False,
        min_value=1,
        max_value=365,
    ),
    SettingSpec(
        key="leaderboard.salesDisplay",
        value_type="enum",
        default="BAND",
        options=("EXACT", "BAND"),
        group="leaderboard",
        label="Public leaderboard sales display",
        description="Show exact ETB net sales or privacy-preserving sales bands.",
        requires_confirmation=True,
    ),
    SettingSpec(
        key="leaderboard.bandsMinor",
        value_type="int_list",
        default=[1_000_000, 5_000_000, 10_000_000],
        group="leaderboard",
        label="Sales band thresholds (santim)",
        description="Ascending integer santim thresholds (default: ETB 10k, 50k, 100k).",
        requires_confirmation=False,
    ),
    SettingSpec(
        key="leaderboard.newArtisanDays",
        value_type="int",
        default=60,
        group="leaderboard",
        label="New Artisan window (days)",
        description="Approved sellers within this window appear in the New Artisans showcase.",
        requires_confirmation=False,
        min_value=1,
        max_value=365,
    ),
    SettingSpec(
        key="leaderboard.minOrdersToRank",
        value_type="int",
        default=1,
        group="leaderboard",
        label="Minimum eligible sales to rank",
        description="Minimum delivered paid orders required to enter the ranked leaderboard.",
        requires_confirmation=False,
        min_value=1,
        max_value=100,
    ),
    SettingSpec(
        key="leaderboard.weekStartsOn",
        value_type="enum",
        default="MON",
        options=("MON", "SUN"),
        group="leaderboard",
        label="Weekly ranking start day",
        description="Start day of weekly ranking periods in Africa/Addis_Ababa.",
        requires_confirmation=True,
    ),
    SettingSpec(
        key="ranking.holdDays",
        value_type="int",
        default=0,
        group="leaderboard",
        label="Ranking eligibility hold period (days)",
        description="Delay in days after delivery before a sale counts toward public rankings.",
        requires_confirmation=True,
        min_value=0,
        max_value=60,
    ),
    SettingSpec(
        key="ranking.scoreEnabled",
        value_type="bool",
        default=False,
        group="leaderboard",
        label="Enable Seller Performance Score",
        description=(
            "Turn on the composite 0-100 Seller Performance Score once sufficient data exists."
        ),
        requires_confirmation=True,
    ),
    SettingSpec(
        key="badges.topSellerRank",
        value_type="int",
        default=10,
        group="badges",
        label="Top Seller rank cutoff",
        description="Top N ranked sellers by net sales earn the Top Seller badge.",
        requires_confirmation=False,
        min_value=1,
        max_value=100,
    ),
    SettingSpec(
        key="badges.highlyRatedMin",
        value_type="float",
        default=4.5,
        group="badges",
        label="Highly Rated minimum star average",
        description="Minimum verified star average for the Highly Rated badge.",
        requires_confirmation=False,
        min_value=1.0,
        max_value=5.0,
    ),
    SettingSpec(
        key="badges.highlyRatedMinCount",
        value_type="int",
        default=10,
        group="badges",
        label="Highly Rated minimum review count",
        description="Minimum verified review count for the Highly Rated badge.",
        requires_confirmation=False,
        min_value=1,
        max_value=1000,
    ),
    SettingSpec(
        key="badges.trustedFulfilmentMin",
        value_type="int",
        default=90,
        group="badges",
        label="Trusted Seller minimum fulfilment rate (%)",
        description="Minimum completed/accepted fulfilment percentage for Trusted Seller.",
        requires_confirmation=False,
        min_value=1,
        max_value=100,
    ),
    SettingSpec(
        key="uploads.maxImageMb",
        value_type="int",
        default=5,
        group="uploads",
        label="Maximum image size (MB)",
        description="Maximum size per uploaded image.",
        requires_confirmation=False,
        min_value=1,
        max_value=25,
    ),
    SettingSpec(
        key="uploads.maxDocMb",
        value_type="int",
        default=10,
        group="uploads",
        label="Maximum verification document size (MB)",
        description="Maximum size per uploaded seller verification document.",
        requires_confirmation=False,
        min_value=1,
        max_value=25,
    ),
    SettingSpec(
        key="uploads.maxImagesPerProduct",
        value_type="int",
        default=8,
        group="uploads",
        label="Maximum images per product",
        description="Maximum number of gallery photos per product listing.",
        requires_confirmation=False,
        min_value=1,
        max_value=20,
    ),
    SettingSpec(
        key="notifications.adminCartEmailEnabled",
        value_type="bool",
        default=False,
        group="notifications",
        label="Email admins on cart additions",
        description=(
            "When true, queue an admin email in addition to live in-app notifications "
            "whenever a shopper adds a product to their cart."
        ),
        requires_confirmation=False,
    ),
)

SETTING_SPECS = SETTINGS_REGISTRY
SETTING_SPEC_BY_KEY: dict[str, SettingSpec] = {spec.key: spec for spec in SETTINGS_REGISTRY}

_SETTINGS_CACHE_TTL_SECONDS = 5.0
_cache_lock = Lock()
_settings_cache: dict[str, Any] | None = None
_settings_cache_expires_at: float = 0.0


def invalidate_settings_cache() -> None:
    global _settings_cache, _settings_cache_expires_at
    with _cache_lock:
        _settings_cache = None
        _settings_cache_expires_at = 0.0
    invalidate_public_cache()


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def validate_setting_value(spec: SettingSpec, raw_value: Any) -> Any:
    vtype = spec.value_type

    if vtype == "int_or_null":
        if raw_value is None:
            return None
        if not _is_strict_int(raw_value):
            raise ValidationAppError(f"{spec.key} must be an integer or null.")
        if spec.min_value is not None and raw_value < spec.min_value:
            raise ValidationAppError(f"{spec.key} must be >= {int(spec.min_value)}.")
        if spec.max_value is not None and raw_value > spec.max_value:
            raise ValidationAppError(f"{spec.key} must be <= {int(spec.max_value)}.")
        return raw_value

    if vtype == "int":
        if not _is_strict_int(raw_value):
            raise ValidationAppError(f"{spec.key} must be an integer.")
        if spec.min_value is not None and raw_value < spec.min_value:
            raise ValidationAppError(f"{spec.key} must be >= {int(spec.min_value)}.")
        if spec.max_value is not None and raw_value > spec.max_value:
            raise ValidationAppError(f"{spec.key} must be <= {int(spec.max_value)}.")
        return raw_value

    if vtype == "float":
        if isinstance(raw_value, bool) or not isinstance(raw_value, int | float):
            raise ValidationAppError(f"{spec.key} must be a number.")
        num = float(raw_value)
        if spec.min_value is not None and num < spec.min_value:
            raise ValidationAppError(f"{spec.key} must be >= {spec.min_value}.")
        if spec.max_value is not None and num > spec.max_value:
            raise ValidationAppError(f"{spec.key} must be <= {spec.max_value}.")
        return num

    if vtype == "bool":
        if not isinstance(raw_value, bool):
            raise ValidationAppError(f"{spec.key} must be true or false.")
        return raw_value

    if vtype == "enum":
        if not isinstance(raw_value, str) or raw_value not in spec.options:
            allowed = ", ".join(spec.options)
            raise ValidationAppError(f"{spec.key} must be one of: {allowed}.")
        return raw_value

    if vtype == "int_list":
        if not isinstance(raw_value, list) or len(raw_value) == 0:
            raise ValidationAppError(f"{spec.key} must be a non-empty list of integers.")
        checked: list[int] = []
        for item in raw_value:
            if not _is_strict_int(item) or item <= 0:
                raise ValidationAppError(
                    f"{spec.key} entries must be positive integer santim values."
                )
            checked.append(item)
        if checked != sorted(checked) or len(set(checked)) != len(checked):
            raise ValidationAppError(f"{spec.key} thresholds must be strictly ascending.")
        return checked

    raise ValidationAppError(f"Unsupported setting type for {spec.key}.")


def get_all_setting_values(db: Session) -> dict[str, Any]:
    global _settings_cache, _settings_cache_expires_at
    now = monotonic()
    with _cache_lock:
        if _settings_cache is not None and _settings_cache_expires_at > now:
            return dict(_settings_cache)

    rows = db.execute(sa.select(Setting)).scalars().all()
    by_key = {row.key: row.value for row in rows}
    merged: dict[str, Any] = {}
    for spec in SETTINGS_REGISTRY:
        merged[spec.key] = by_key.get(spec.key, spec.default)

    with _cache_lock:
        _settings_cache = dict(merged)
        _settings_cache_expires_at = now + _SETTINGS_CACHE_TTL_SECONDS
    return merged


def get_setting_value(db: Session, key: str) -> Any:
    if key not in SETTING_SPEC_BY_KEY:
        raise KeyError(f"Unknown setting key: {key}")
    return get_all_setting_values(db)[key]


def get_public_settings(db: Session) -> dict[str, Any]:
    vals = get_all_setting_values(db)
    return {
        "timezone": EAT_TZ_NAME,
        "salesDisplay": vals["leaderboard.salesDisplay"],
        "weekStartsOn": vals["leaderboard.weekStartsOn"],
        "bandsMinor": vals["leaderboard.bandsMinor"],
        "minCountToShowRating": vals["reviews.minCountToShowRating"],
        "deliveryMode": vals["delivery.mode"],
        "productsRequireReview": bool(vals["moderation.productsRequireReview"]),
        "commissionBps": int(vals["fees.commissionBps"])
        if vals.get("fees.commissionBps") is not None
        else 0,
    }


def _to_setting_dict(spec: SettingSpec, row: Setting | None) -> dict[str, Any]:
    current_value = row.value if row is not None else spec.default
    confirmed_at = row.confirmed_at if row is not None else None
    is_confirmed = (
        True
        if not spec.requires_confirmation
        else (confirmed_at is not None or (row is not None and row.updated_by_id is not None))
    )
    return {
        "key": spec.key,
        "value": current_value,
        "default_value": spec.default,
        "value_type": spec.value_type,
        "options": list(spec.options),
        "group": spec.group,
        "label": spec.label,
        "description": spec.description,
        "requires_confirmation": spec.requires_confirmation,
        "is_confirmed": is_confirmed,
        "confirmed_at": confirmed_at,
        "confirmed_by_id": row.confirmed_by_id if row is not None else None,
        "updated_by_id": row.updated_by_id if row is not None else None,
        "updated_at": row.updated_at if row is not None else None,
    }


def list_settings_with_metadata(db: Session) -> list[dict[str, Any]]:
    rows = db.execute(sa.select(Setting)).scalars().all()
    by_key = {row.key: row for row in rows}
    return [_to_setting_dict(spec, by_key.get(spec.key)) for spec in SETTINGS_REGISTRY]


def update_setting(
    db: Session,
    *,
    key: str,
    raw_value: Any,
    actor_id: str,
) -> dict[str, Any]:
    spec = SETTING_SPEC_BY_KEY.get(key)
    if spec is None:
        raise NotFoundError(f"Setting '{key}' does not exist.")

    validated = validate_setting_value(spec, raw_value)
    row = db.get(Setting, key)
    previous_value = row.value if row is not None else spec.default

    now = now_utc()
    if row is None:
        row = Setting(
            key=key,
            value=validated,
            confirmed_at=now,
            confirmed_by_id=actor_id,
            updated_by_id=actor_id,
            updated_at=now,
        )
        db.add(row)
    else:
        row.value = validated
        row.confirmed_at = now
        row.confirmed_by_id = actor_id
        row.updated_by_id = actor_id
        row.updated_at = now

    record_audit(
        db,
        actor_id=actor_id,
        action="setting.update",
        entity_type="Setting",
        entity_id=key,
        details={"previous": previous_value, "value": validated},
    )
    db.flush()
    db.refresh(row)
    invalidate_settings_cache()
    return _to_setting_dict(spec, row)


def confirm_setting(
    db: Session,
    *,
    key: str,
    actor_id: str,
) -> dict[str, Any]:
    spec = SETTING_SPEC_BY_KEY.get(key)
    if spec is None:
        raise NotFoundError(f"Setting '{key}' does not exist.")

    row = db.get(Setting, key)
    now = now_utc()
    if row is None:
        row = Setting(
            key=key,
            value=spec.default,
            confirmed_at=now,
            confirmed_by_id=actor_id,
            updated_by_id=actor_id,
            updated_at=now,
        )
        db.add(row)
    else:
        row.confirmed_at = now
        row.confirmed_by_id = actor_id
        row.updated_by_id = actor_id
        row.updated_at = now

    record_audit(
        db,
        actor_id=actor_id,
        action="setting.confirm",
        entity_type="Setting",
        entity_id=key,
        details={"value": row.value},
    )
    db.flush()
    db.refresh(row)
    invalidate_settings_cache()
    return _to_setting_dict(spec, row)
