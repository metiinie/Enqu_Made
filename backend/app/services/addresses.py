"""Customer delivery addresses CRUD and canonical DeliveryZone resolution (`core/geo.py`)."""

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.auth.guards import assert_owns
from app.core.errors import ConflictError, NotFoundError, ValidationAppError
from app.core.geo import CANONICAL_CITIES, display_city_name, normalize_city_key
from app.core.money import ensure_non_negative_minor
from app.core.phone import normalize_phone
from app.models.commerce import DeliveryZone
from app.models.user import Address
from app.schemas.orders import (
    AddressCreateRequest,
    AddressUpdateRequest,
    CanonicalCityResponse,
    DeliveryZoneCreateRequest,
    DeliveryZoneUpdateRequest,
)
from app.services.audit import record_audit


def list_user_addresses(db: Session, user_id: str) -> list[Address]:
    stmt = (
        sa.select(Address)
        .where(Address.user_id == user_id)
        .order_by(Address.is_default.desc(), Address.created_at.desc())
    )
    return list(db.execute(stmt).scalars().all())


def get_user_address(db: Session, *, address_id: str, user_id: str) -> Address:
    addr = db.get(Address, address_id)
    if addr is None:
        raise NotFoundError("Delivery address not found.")
    assert_owns(addr.user_id, user_id, "address")
    return addr


def create_user_address(
    db: Session,
    *,
    user_id: str,
    data: AddressCreateRequest,
) -> Address:
    existing_count = int(
        db.execute(
            sa.select(sa.func.count(Address.id)).where(Address.user_id == user_id)
        ).scalar_one()
    )
    make_default = data.is_default or existing_count == 0
    if make_default:
        db.execute(sa.update(Address).where(Address.user_id == user_id).values(is_default=False))

    normalized_phone = normalize_phone(data.phone) or data.phone.strip()
    address = Address(
        user_id=user_id,
        label=data.label.strip() if data.label else None,
        full_name=data.full_name,
        phone=normalized_phone,
        city=display_city_name(data.city),
        sub_city=data.sub_city.strip() if data.sub_city else None,
        line1=data.line1,
        notes=data.notes.strip() if data.notes else None,
        is_default=make_default,
    )
    db.add(address)
    db.commit()
    db.refresh(address)
    return address


def update_user_address(
    db: Session,
    *,
    address_id: str,
    user_id: str,
    data: AddressUpdateRequest,
) -> Address:
    address = get_user_address(db, address_id=address_id, user_id=user_id)

    if data.label is not None:
        address.label = data.label.strip() or None
    if data.full_name is not None:
        address.full_name = data.full_name.strip()
    if data.phone is not None:
        address.phone = normalize_phone(data.phone) or data.phone.strip()
    if data.city is not None:
        address.city = display_city_name(data.city)
    if data.sub_city is not None:
        address.sub_city = data.sub_city.strip() or None
    if data.line1 is not None:
        address.line1 = data.line1.strip()
    if data.notes is not None:
        address.notes = data.notes.strip() or None
    if data.is_default is True:
        db.execute(
            sa.update(Address)
            .where(Address.user_id == user_id, Address.id != address.id)
            .values(is_default=False)
        )
        address.is_default = True
    elif data.is_default is False:
        address.is_default = False

    db.commit()
    db.refresh(address)
    return address


def delete_user_address(db: Session, *, address_id: str, user_id: str) -> None:
    address = get_user_address(db, address_id=address_id, user_id=user_id)
    db.delete(address)
    db.commit()


def list_active_delivery_zones(db: Session) -> list[DeliveryZone]:
    stmt = (
        sa.select(DeliveryZone)
        .where(DeliveryZone.is_active.is_(True))
        .order_by(DeliveryZone.name.asc())
    )
    return list(db.execute(stmt).scalars().all())


def list_canonical_cities_with_zones(db: Session) -> list[CanonicalCityResponse]:
    active_zones = list_active_delivery_zones(db)
    zone_by_city_key: dict[str, DeliveryZone] = {}
    for zone in active_zones:
        for city_name in zone.cities:
            key = normalize_city_key(city_name)
            if key not in zone_by_city_key:
                zone_by_city_key[key] = zone

    items: list[CanonicalCityResponse] = []
    seen_slugs: set[str] = set()
    for city in CANONICAL_CITIES:
        seen_slugs.add(city.slug)
        matched_zone = zone_by_city_key.get(city.slug)
        items.append(
            CanonicalCityResponse(
                slug=city.slug,
                name_en=city.name_en,
                name_am=city.name_am,
                region=city.region,
                in_active_zone=matched_zone is not None,
                zone_name=matched_zone.name if matched_zone is not None else None,
                fee_minor=matched_zone.fee_minor if matched_zone is not None else None,
            )
        )

    for zone in active_zones:
        for custom_city in zone.cities:
            key = normalize_city_key(custom_city)
            if key not in seen_slugs:
                seen_slugs.add(key)
                items.append(
                    CanonicalCityResponse(
                        slug=key,
                        name_en=display_city_name(custom_city),
                        name_am="",
                        region="Ethiopia",
                        in_active_zone=True,
                        zone_name=zone.name,
                        fee_minor=zone.fee_minor,
                    )
                )

    return sorted(items, key=lambda c: (not c.in_active_zone, c.name_en))


def list_all_delivery_zones(db: Session) -> list[DeliveryZone]:
    stmt = sa.select(DeliveryZone).order_by(DeliveryZone.name.asc())
    return list(db.execute(stmt).scalars().all())


def find_delivery_zone_for_city(db: Session, city: str) -> DeliveryZone:
    target_key = normalize_city_key(city)
    for zone in list_active_delivery_zones(db):
        if any(normalize_city_key(c) == target_key for c in zone.cities):
            return zone
    raise ConflictError(
        (
            f"Delivery is not currently available in '{city.strip()}'. "
            "Please select an active service area or contact support."
        ),
        code="DELIVERY_NOT_AVAILABLE",
    )


def create_delivery_zone(
    db: Session,
    *,
    data: DeliveryZoneCreateRequest,
    actor_id: str,
) -> DeliveryZone:
    cleaned_cities = [display_city_name(c) for c in data.cities if c.strip()]
    if not cleaned_cities:
        raise ValidationAppError("Specify at least one city for the delivery zone.")
    fee_minor = ensure_non_negative_minor(data.fee_minor, "fee_minor")

    zone = DeliveryZone(
        name=data.name.strip(),
        cities=cleaned_cities,
        fee_minor=fee_minor,
        is_active=data.is_active,
    )
    db.add(zone)
    db.flush()

    record_audit(
        db,
        actor_id=actor_id,
        action="delivery_zone.create",
        entity_type="DeliveryZone",
        entity_id=zone.id,
        details={"name": zone.name, "cities": zone.cities, "feeMinor": zone.fee_minor},
    )
    db.commit()
    db.refresh(zone)
    return zone


def update_delivery_zone(
    db: Session,
    *,
    zone_id: str,
    data: DeliveryZoneUpdateRequest,
    actor_id: str,
) -> DeliveryZone:
    zone = db.get(DeliveryZone, zone_id)
    if zone is None:
        raise NotFoundError("Delivery zone not found.")

    if data.name is not None:
        zone.name = data.name.strip()
    if data.cities is not None:
        cleaned = [display_city_name(c) for c in data.cities if c.strip()]
        if not cleaned:
            raise ValidationAppError("Cities list cannot be empty.")
        zone.cities = cleaned
    if data.fee_minor is not None:
        zone.fee_minor = ensure_non_negative_minor(data.fee_minor, "fee_minor")
    if data.is_active is not None:
        zone.is_active = data.is_active

    record_audit(
        db,
        actor_id=actor_id,
        action="delivery_zone.update",
        entity_type="DeliveryZone",
        entity_id=zone.id,
        details={
            "name": zone.name,
            "cities": zone.cities,
            "feeMinor": zone.fee_minor,
            "isActive": zone.is_active,
        },
    )
    db.commit()
    db.refresh(zone)
    return zone
