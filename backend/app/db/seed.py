"""Idempotent seed script (`python -m app.db.seed [--admin | --demo | --full]`).

- `seed_phase1(db)` seeds the core admin, 1 approved seller, 1 customer, 6 categories,
  all 27 v2 settings, 2 placeholder delivery zones, and 8 `DRAFT` policy/content pages.
- `seed_discovery_sample(db)` adds 2 more approved artisans (+1 pending) and 6 core
  handmade products across all 6 Ethiopian craft categories.
- `seed_full_marketplace(db)` adds 15 more handmade products (20 published total + 1 pending
  moderation), sample orders across COMPLETED / PAID states with `OrderEvent` timelines,
  verified buyer reviews, and rebuilds `SalesSummary` & `SellerBadge`s.
"""

import argparse
import os
import sys
from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.cache import invalidate_public_cache
from app.core.dates import now_utc
from app.core.money import compute_listing_price_minor, multiply_minor, round_half_up_ratio
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.catalogue import Category, Product, ProductImage
from app.models.commerce import (
    Cart,
    CartItem,
    DeliveryZone,
    Order,
    OrderEvent,
    OrderItem,
    Payment,
    Refund,
    Shipment,
    WishlistItem,
)
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    ProductStatus,
    RefundKind,
    RefundReason,
    RefundStatus,
    ReviewStatus,
    Role,
    SellerStatus,
    ShipmentStatus,
    UserStatus,
)
from app.models.platform import (
    AuditLog,
    EmailOutbox,
    HomepageFeature,
    RateLimitCounter,
    Setting,
)
from app.models.seller import (
    Enquiry,
    Payout,
    PayoutItem,
    SellerDocument,
    SellerProfile,
    seller_categories,
)
from app.models.trust import Review, SalesSummary, SellerBadge
from app.models.user import (
    Address,
    EmailVerificationToken,
    PasswordResetToken,
    User,
    UserSession,
)
from app.services import settings as settings_service
from app.services.content import ensure_default_content_pages
from app.services.rankings import rebuild_all_rankings_and_badges
from app.services.settings import SETTING_SPECS, invalidate_settings_cache

DEFAULT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("Clothing & Textiles", "clothing-and-textiles"),
    ("Baskets", "baskets"),
    ("Pottery", "pottery"),
    ("Jewellery", "jewellery"),
    ("Leather Goods", "leather-goods"),
    ("Paintings", "paintings"),
)

DEFAULT_DELIVERY_ZONES: tuple[tuple[str, list[str], int], ...] = (
    ("Addis Ababa (Owner to confirm fee)", ["Addis Ababa"], 0),
    (
        "Regional Cities (Owner to confirm fee)",
        ["Adama", "Bahir Dar", "Dire Dawa", "Gondar", "Hawassa", "Mekelle"],
        0,
    ),
)

PLACEHOLDER_SVG_DATA_URL = (
    "data:image/svg+xml;utf8,"
    "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 1000'%3E"
    "%3Crect width='800' height='1000' fill='%23EFE8DC'/%3E"
    "%3Ccircle cx='400' cy='460' r='160' fill='%23B5573A' opacity='0.85'/%3E"
    "%3C/svg%3E"
)

_DEV_DEFAULT_ADMIN_PASSWORDS = {"AdminPass!2026", "ChangeMeNow!12345", ""}


def seed_phase1(db: Session, *, admin_only: bool = False) -> dict[str, int]:
    app_env = os.getenv("APP_ENV", "development").strip().lower()
    admin_email = (
        (os.getenv("ADMIN_SEED_EMAIL") or os.getenv("SEED_ADMIN_EMAIL") or "admin@enkumade.et")
        .strip()
        .lower()
    )
    admin_password = (
        os.getenv("ADMIN_SEED_PASSWORD") or os.getenv("SEED_ADMIN_PASSWORD") or "AdminPass!2026"
    )
    if app_env == "production" and admin_password in _DEV_DEFAULT_ADMIN_PASSWORDS:
        raise RuntimeError(
            "Refusing to seed production database without a strong non-default ADMIN_SEED_PASSWORD."
        )

    seller_email = os.getenv("SEED_SELLER_EMAIL", "seller@enkumade.et").strip().lower()
    seller_password = os.getenv("SEED_SELLER_PASSWORD", "SellerPass!2026")
    customer_email = os.getenv("SEED_CUSTOMER_EMAIL", "customer@enkumade.et").strip().lower()
    customer_password = os.getenv("SEED_CUSTOMER_PASSWORD", "CustomerPass!2026")

    user_specs: list[tuple[str, str, str, Role]] = [
        ("Enku Made Admin", admin_email, admin_password, Role.ADMIN),
    ]
    if not admin_only:
        user_specs.extend(
            [
                ("Selam Weaving Studio", seller_email, seller_password, Role.SELLER),
                ("Abebe Kebede", customer_email, customer_password, Role.CUSTOMER),
            ]
        )

    created_users = 0
    for name, email, password, role in user_specs:
        existing_user = db.execute(
            sa.select(User).where(sa.func.lower(User.email) == email)
        ).scalar_one_or_none()
        if existing_user is None:
            existing_user = User(
                name=name,
                email=email,
                password_hash=hash_password(password),
                role=role,
                status=UserStatus.ACTIVE,
                email_verified_at=now_utc(),
            )
            db.add(existing_user)
            db.flush()
            created_users += 1

        if role == Role.SELLER and existing_user.seller_profile is None:
            now = now_utc()
            db.add(
                SellerProfile(
                    user_id=existing_user.id,
                    shop_name="Selam Weaving Studio",
                    slug="selam-weaving-studio",
                    bio="Handwoven Ethiopian cotton textiles crafted in Addis Ababa.",
                    city="Addis Ababa",
                    region="Addis Ababa",
                    status=SellerStatus.APPROVED,
                    applied_at=now,
                    approved_at=now,
                    verified_at=now,
                )
            )
            db.flush()

    created_categories = 0
    for idx, (cat_name, cat_slug) in enumerate(DEFAULT_CATEGORIES):
        existing_cat = db.execute(
            sa.select(Category).where(Category.slug == cat_slug)
        ).scalar_one_or_none()
        if existing_cat is None:
            db.add(
                Category(
                    name=cat_name,
                    slug=cat_slug,
                    position=idx,
                    is_active=True,
                )
            )
            created_categories += 1

    created_settings = 0
    for spec in SETTING_SPECS:
        existing_setting = db.get(Setting, spec.key)
        if existing_setting is None:
            db.add(
                Setting(
                    key=spec.key,
                    value=spec.default,
                    updated_by_id=None,
                )
            )
            created_settings += 1

    created_zones = 0
    for zone_name, cities, fee_minor in DEFAULT_DELIVERY_ZONES:
        existing_zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name == zone_name)
        ).scalar_one_or_none()
        if existing_zone is None:
            db.add(
                DeliveryZone(
                    name=zone_name,
                    cities=cities,
                    fee_minor=fee_minor,
                    is_active=True,
                )
            )
            created_zones += 1

    ensure_default_content_pages(db)
    db.commit()
    invalidate_settings_cache()
    return {
        "users": created_users,
        "categories": created_categories,
        "settings": created_settings,
        "delivery_zones": created_zones,
    }


def seed_discovery_sample(db: Session) -> dict[str, int]:
    now = now_utc()
    cat_by_slug = {c.slug: c for c in db.execute(sa.select(Category)).scalars().all()}

    extra_sellers = (
        (
            "Harar Mesob Collective",
            "harar-seller@enkumade.et",
            "harar-mesob-collective",
            "Harar",
            "Harari",
            "Master basket weavers preserving Harar's colourful coiled grass tradition.",
            SellerStatus.APPROVED,
            ["baskets"],
        ),
        (
            "Kechene Terra Studio",
            "kechene-seller@enkumade.et",
            "kechene-terra-studio",
            "Addis Ababa",
            "Addis Ababa",
            "Women potters shaping traditional jebena coffee vessels and tableware in Kechene.",
            SellerStatus.APPROVED,
            ["pottery", "jewellery"],
        ),
        (
            "Axum Filigree Workshop",
            "pending-seller@enkumade.et",
            "axum-filigree-workshop",
            "Axum",
            "Tigray",
            "Hand-forged silver crosses and traditional jewellery awaiting verification.",
            SellerStatus.PENDING,
            ["jewellery"],
        ),
    )

    created_sellers = 0
    for shop_name, email, slug, city, region, bio, status, cat_slugs in extra_sellers:
        user = db.execute(sa.select(User).where(User.email == email)).scalar_one_or_none()
        if user is None:
            user = User(
                name=shop_name,
                email=email,
                password_hash=hash_password("SellerPass!2026"),
                role=Role.SELLER if status == SellerStatus.APPROVED else Role.CUSTOMER,
                status=UserStatus.ACTIVE,
                email_verified_at=now,
            )
            db.add(user)
            db.flush()

        profile = db.execute(
            sa.select(SellerProfile).where(SellerProfile.slug == slug)
        ).scalar_one_or_none()
        if profile is None:
            profile = SellerProfile(
                user_id=user.id,
                shop_name=shop_name,
                slug=slug,
                bio=bio,
                city=city,
                region=region,
                status=status,
                applied_at=now,
                approved_at=now if status == SellerStatus.APPROVED else None,
                verified_at=now if status == SellerStatus.APPROVED else None,
            )
            profile.categories = [cat_by_slug[s] for s in cat_slugs if s in cat_by_slug]
            db.add(profile)
            db.flush()
            created_sellers += 1

    seller_by_slug = {s.slug: s for s in db.execute(sa.select(SellerProfile)).scalars().all()}
    if "selam-weaving-studio" in seller_by_slug and "clothing-and-textiles" in cat_by_slug:
        selam = seller_by_slug["selam-weaving-studio"]
        if not selam.categories:
            selam.categories = [
                cat_by_slug["clothing-and-textiles"],
                cat_by_slug["leather-goods"],
                cat_by_slug["paintings"],
            ]

    sample_products = (
        (
            "selam-weaving-studio",
            "clothing-and-textiles",
            "Handspun Cotton Gabi Throw",
            "handspun-cotton-gabi-throw",
            (
                "Four-layer Ethiopian cotton gabi handwoven on a traditional "
                "pit loom with tibeb border."
            ),
            "100% Ethiopian handspun cotton",
            "210 cm x 145 cm",
            320_000,
            6,
        ),
        (
            "harar-mesob-collective",
            "baskets",
            "Harari Coiled Mesob Table Basket",
            "harari-coiled-mesob-table-basket",
            "Intricately dyed grass mesob hand-stitched over three weeks by Harari artisans.",
            "Naturalenga grass and natural mineral dyes",
            "42 cm diameter x 55 cm height",
            480_000,
            3,
        ),
        (
            "kechene-terra-studio",
            "pottery",
            "Hand-Burnished Black Clay Jebena",
            "hand-burnished-black-clay-jebena",
            "Classic Ethiopian coffee ceremony vessel smoke-fired and stone-burnished by hand.",
            "Kechene highland clay",
            "28 cm height · 1.1 L",
            145_000,
            10,
        ),
        (
            "kechene-terra-studio",
            "jewellery",
            "Hammered Brass Cuff Bracelet",
            "hammered-brass-cuff-bracelet",
            "Hand-forged upcycled brass cuff etched with geometric highland motifs.",
            "Recycled artisan brass",
            "6.5 cm inner diameter (adjustable)",
            95_000,
            8,
        ),
        (
            "selam-weaving-studio",
            "leather-goods",
            "Highland Sheepskin Crossbody Bag",
            "highland-sheepskin-crossbody-bag",
            "Supple vegetable-tanned Ethiopian highland leather bag lined with handwoven cotton.",
            "Ethiopian highland leather, cotton lining",
            "26 cm x 20 cm x 7 cm",
            275_000,
            4,
        ),
        (
            "selam-weaving-studio",
            "paintings",
            "Addis Morning Coffee Ceremony Study",
            "addis-morning-coffee-ceremony-study",
            "Original acrylic-on-cotton-canvas painting celebrating the Ethiopian buna ceremony.",
            "Acrylic on stretched Ethiopian cotton canvas",
            "50 cm x 70 cm",
            650_000,
            1,
        ),
    )

    created_products = 0
    for (
        seller_slug,
        cat_slug,
        title,
        prod_slug,
        desc,
        materials,
        dimensions,
        price_minor,
        stock,
    ) in sample_products:
        seller = seller_by_slug.get(seller_slug)
        cat = cat_by_slug.get(cat_slug)
        if seller is None or cat is None:
            continue
        exists = db.execute(
            sa.select(Product.id).where(Product.slug == prod_slug)
        ).scalar_one_or_none()
        if exists is None:
            prod = Product(
                seller_id=seller.id,
                category_id=cat.id,
                title=title,
                slug=prod_slug,
                description=desc,
                materials=materials,
                dimensions=dimensions,
                price_minor=price_minor,
                currency="ETB",
                stock=stock,
                status=ProductStatus.PUBLISHED,
                published_at=now,
            )
            db.add(prod)
            db.flush()
            db.add(
                ProductImage(
                    product_id=prod.id,
                    url=PLACEHOLDER_SVG_DATA_URL,
                    alt=title,
                    position=0,
                )
            )
            created_products += 1

    db.commit()
    return {"extra_sellers": created_sellers, "sample_products": created_products}


def seed_full_marketplace(db: Session) -> dict[str, int]:
    """Seed 15 additional products (20 published total + 1 pending), sample orders, and reviews."""
    now = now_utc()
    cat_by_slug = {c.slug: c for c in db.execute(sa.select(Category)).scalars().all()}
    seller_by_slug = {s.slug: s for s in db.execute(sa.select(SellerProfile)).scalars().all()}

    extra_catalogue = (
        (
            "selam-weaving-studio",
            "clothing-and-textiles",
            "Tibeb Border Cotton Netela Shawl",
            "tibeb-border-cotton-netela-shawl",
            "Sheer two-ply Ethiopian cotton netela woven with emerald and gold tibeb motifs.",
            "Handspun Ethiopian cotton",
            "200 cm x 95 cm",
            185_000,
            12,
            ProductStatus.PUBLISHED,
        ),
        (
            "selam-weaving-studio",
            "clothing-and-textiles",
            "Dorze Geometric Table Runner",
            "dorze-geometric-table-runner",
            "Heavy-weave cotton table runner inspired by southern highland Dorze patterns.",
            "Heavyweight handwoven cotton",
            "180 cm x 38 cm",
            140_000,
            9,
            ProductStatus.PUBLISHED,
        ),
        (
            "selam-weaving-studio",
            "clothing-and-textiles",
            "Indigo Hand-Dyed Cotton Scarf",
            "indigo-hand-dyed-cotton-scarf",
            "Breathable loom-woven scarf vat-dyed in small batches with natural plant indigo.",
            "Organic Ethiopian cotton, natural indigo",
            "190 cm x 60 cm",
            125_000,
            7,
            ProductStatus.PUBLISHED,
        ),
        (
            "harar-mesob-collective",
            "baskets",
            "Harari Wall Plate Sebat Set",
            "harari-wall-plate-sebat-set",
            "Trio of geometric coiled grass wall baskets woven in crimson, saffron, and teal.",
            "Sedge grass, natural pigments",
            "25 cm, 30 cm, 35 cm diameters",
            260_000,
            5,
            ProductStatus.PUBLISHED,
        ),
        (
            "harar-mesob-collective",
            "baskets",
            "Lidded Agelgil Travel Basket",
            "lidded-agelgil-travel-basket",
            "Traditional leather-trimmed woven food carrier crafted for festive gifting.",
            "Coiled grass, vegetable-tanned leather trim",
            "24 cm diameter x 22 cm height",
            215_000,
            6,
            ProductStatus.PUBLISHED,
        ),
        (
            "harar-mesob-collective",
            "baskets",
            "Woven Injera Serving Sefed",
            "woven-injera-serving-sefed",
            "Flat tightly coiled serving tray with hanging leather loop.",
            "Highland grass",
            "46 cm diameter",
            135_000,
            11,
            ProductStatus.PUBLISHED,
        ),
        (
            "kechene-terra-studio",
            "pottery",
            "Clay Incense Burner Girgira",
            "clay-incense-burner-girgira",
            "Vented terracotta frankincense burner shaped by hand for coffee ceremonies.",
            "Low-fired Kechene terracotta",
            "16 cm height",
            65_000,
            15,
            ProductStatus.PUBLISHED,
        ),
        (
            "kechene-terra-studio",
            "pottery",
            "Set of Six Ceramic Sini Cups",
            "set-of-six-ceramic-sini-cups",
            "Handleless Ethiopian coffee cups glazed with warm earth-tone rims.",
            "Stoneware clay, lead-free glaze",
            "6.5 cm height each",
            160_000,
            8,
            ProductStatus.PUBLISHED,
        ),
        (
            "kechene-terra-studio",
            "pottery",
            "Smoked Clay Mitad Serving Platter",
            "smoked-clay-mitad-serving-platter",
            "Wide burnished black-clay centerpiece platter with carved rim.",
            "Smoke-fired Kechene clay",
            "34 cm diameter",
            175_000,
            4,
            ProductStatus.PUBLISHED,
        ),
        (
            "kechene-terra-studio",
            "jewellery",
            "Gondar Cross Pendant Necklace",
            "gondar-cross-pendant-necklace",
            "Lost-wax cast brass lattice cross suspended on a braided cotton cord.",
            "Artisan brass, waxed cotton cord",
            "4.5 cm pendant · 50 cm cord",
            110_000,
            10,
            ProductStatus.PUBLISHED,
        ),
        (
            "kechene-terra-studio",
            "jewellery",
            "Hand-Beaded Amber & Brass Earrings",
            "hand-beaded-amber-and-brass-earrings",
            "Lightweight drop earrings pairing recycled glass beads with hammered brass.",
            "Recycled glass beads, brass hooks",
            "5 cm drop",
            78_000,
            14,
            ProductStatus.PUBLISHED,
        ),
        (
            "selam-weaving-studio",
            "leather-goods",
            "Stitched Highland Leather Journal Cover",
            "stitched-highland-leather-journal-cover",
            "Refillable A5 notebook sleeve hand-saddle-stitched with waxed linen thread.",
            "Full-grain Ethiopian leather",
            "22 cm x 16 cm",
            155_000,
            9,
            ProductStatus.PUBLISHED,
        ),
        (
            "selam-weaving-studio",
            "leather-goods",
            "Woven-Inlay Leather Card Wallet",
            "woven-inlay-leather-card-wallet",
            "Slim six-slot card holder inlaid with a handwoven tibeb ribbon.",
            "Highland leather, cotton tibeb",
            "10.5 cm x 8 cm",
            98_000,
            2,
            ProductStatus.PUBLISHED,
        ),
        (
            "selam-weaving-studio",
            "paintings",
            "Simien Escarpment Dusk Triptych",
            "simien-escarpment-dusk-triptych",
            "Warm ochre and indigo landscape study inspired by the Simien Mountains.",
            "Natural earth pigments & acrylic on canvas",
            "60 cm x 80 cm",
            780_000,
            2,
            ProductStatus.PUBLISHED,
        ),
        (
            "kechene-terra-studio",
            "pottery",
            "Ceremonial Double-Spouted Clay Pitcher",
            "ceremonial-double-spouted-clay-pitcher",
            "Sculptural pouring vessel awaiting admin moderation approval.",
            "Kechene black clay",
            "31 cm height",
            210_000,
            3,
            ProductStatus.PENDING_REVIEW,
        ),
    )

    added_products = 0
    for (
        seller_slug,
        cat_slug,
        title,
        prod_slug,
        desc,
        materials,
        dimensions,
        price_minor,
        stock,
        prod_status,
    ) in extra_catalogue:
        seller = seller_by_slug.get(seller_slug)
        cat = cat_by_slug.get(cat_slug)
        if seller is None or cat is None:
            continue
        if (
            db.execute(sa.select(Product.id).where(Product.slug == prod_slug)).scalar_one_or_none()
            is not None
        ):
            continue
        prod = Product(
            seller_id=seller.id,
            category_id=cat.id,
            title=title,
            slug=prod_slug,
            description=desc,
            materials=materials,
            dimensions=dimensions,
            price_minor=price_minor,
            currency="ETB",
            stock=stock,
            status=prod_status,
            published_at=now if prod_status == ProductStatus.PUBLISHED else None,
        )
        db.add(prod)
        db.flush()
        db.add(
            ProductImage(
                product_id=prod.id,
                url=PLACEHOLDER_SVG_DATA_URL,
                alt=title,
                position=0,
            )
        )
        added_products += 1

    db.flush()

    customer = db.execute(
        sa.select(User).where(User.email == "customer@enkumade.et")
    ).scalar_one_or_none()
    admin = db.execute(
        sa.select(User).where(sa.func.lower(User.email).like("admin%@%"))
    ).scalar_one_or_none()
    prod_by_slug = {p.slug: p for p in db.execute(sa.select(Product)).scalars().all()}

    seeded_orders = 0
    seeded_reviews = 0

    if customer is not None and admin is not None:
        existing_addr = db.execute(
            sa.select(Address.id).where(Address.user_id == customer.id).limit(1)
        ).scalar_one_or_none()
        if existing_addr is None:
            db.add(
                Address(
                    user_id=customer.id,
                    label="Home",
                    full_name=customer.name,
                    phone="+251911223344",
                    city="Addis Ababa",
                    sub_city="Bole",
                    line1="Bole Medhanialem",
                    is_default=True,
                )
            )
            db.flush()

        addr_snapshot = {
            "label": "Home",
            "fullName": customer.name,
            "phone": "+251911223344",
            "city": "Addis Ababa",
            "citySlug": "addis_ababa",
            "subCity": "Bole",
            "line1": "Bole Medhanialem",
            "notes": None,
            "zoneName": "Addis Ababa",
        }

        order_specs = (
            (
                "EM-261101-SEED01",
                "seed-idem-1",
                OrderStatus.COMPLETED,
                ItemStatus.DELIVERED,
                "handspun-cotton-gabi-throw",
                1,
                0,
                5,
                "Exceptional softness and authentic tibeb border.",
                "Thank you Abebe! Woven on our studio pit loom in Addis.",
            ),
            (
                "EM-261102-SEED02",
                "seed-idem-2",
                OrderStatus.COMPLETED,
                ItemStatus.DELIVERED,
                "tibeb-border-cotton-netela-shawl",
                1,
                0,
                5,
                "Lightweight netela, arrived neatly folded.",
                None,
            ),
            (
                "EM-261103-SEED03",
                "seed-idem-3",
                OrderStatus.COMPLETED,
                ItemStatus.DELIVERED,
                "highland-sheepskin-crossbody-bag",
                1,
                0,
                4,
                "Sturdy stitching and rich leather aroma.",
                None,
            ),
            (
                "EM-261104-SEED04",
                "seed-idem-4",
                OrderStatus.COMPLETED,
                ItemStatus.DELIVERED,
                "harari-coiled-mesob-table-basket",
                1,
                50_000,
                5,
                "Vibrant Harari colours — centrepiece of our dining room.",
                None,
            ),
            (
                "EM-261105-SEED05",
                "seed-idem-5",
                OrderStatus.PAID,
                ItemStatus.ACCEPTED,
                "hand-burnished-black-clay-jebena",
                1,
                0,
                None,
                None,
                None,
            ),
            (
                "EM-261106-SEED06",
                "seed-idem-6",
                OrderStatus.CANCELLED,
                ItemStatus.CANCELLED,
                "clay-incense-burner-girgira",
                1,
                0,
                None,
                None,
                None,
            ),
        )

        raw_bps = settings_service.get_setting_value(db, "fees.commissionBps")
        commission_bps = max(0, int(raw_bps)) if raw_bps is not None else 0

        for (
            order_num,
            idem_key,
            ord_status,
            item_status,
            p_slug,
            qty,
            partial_refund_minor,
            stars,
            rev_body,
            seller_reply,
        ) in order_specs:
            if (
                db.execute(
                    sa.select(Order.id).where(Order.order_number == order_num)
                ).scalar_one_or_none()
                is not None
            ):
                continue
            product = prod_by_slug.get(p_slug)
            if product is None:
                continue

            base_unit_price = product.price_minor
            unit_listing_price = compute_listing_price_minor(base_unit_price, commission_bps)
            line_gross = multiply_minor(unit_listing_price, qty)
            placed_time = now - timedelta(days=3)
            delivered_time = (
                now - timedelta(days=1) if item_status == ItemStatus.DELIVERED else None
            )

            is_cancelled = ord_status == OrderStatus.CANCELLED
            initial_fee = (
                0 if is_cancelled else multiply_minor(unit_listing_price - base_unit_price, qty)
            )
            net_line = max(0, line_gross - partial_refund_minor)
            retained_fee = (
                0
                if is_cancelled or net_line == 0
                else (
                    round_half_up_ratio(initial_fee * net_line, line_gross)
                    if partial_refund_minor > 0 and line_gross > 0
                    else initial_fee
                )
            )
            order = Order(
                order_number=order_num,
                customer_id=customer.id,
                status=ord_status,
                payment_status=PaymentStatus.FAILED if is_cancelled else PaymentStatus.SUCCESS,
                subtotal_minor=line_gross,
                delivery_fee_minor=0,
                discount_minor=0,
                total_minor=line_gross,
                currency="ETB",
                shipping_address=addr_snapshot,
                idempotency_key=idem_key,
                placed_at=placed_time,
                cancelled_at=placed_time + timedelta(hours=1) if is_cancelled else None,
                cancel_reason="Cancelled before seller acceptance" if is_cancelled else None,
            )
            db.add(order)
            db.flush()

            if is_cancelled:
                ship_status = ShipmentStatus.CANCELLED
            elif item_status == ItemStatus.DELIVERED:
                ship_status = ShipmentStatus.DELIVERED
            else:
                ship_status = ShipmentStatus.ACCEPTED
            shipment = Shipment(
                order_id=order.id,
                seller_id=product.seller_id,
                method="ADMIN",
                fee_minor=0,
                tracking_ref=(
                    f"ETH-SEED-{order_num[-4:]}" if item_status == ItemStatus.DELIVERED else None
                ),
                status=ship_status,
                accepted_at=None if is_cancelled else placed_time + timedelta(hours=2),
                dispatched_at=delivered_time - timedelta(hours=6) if delivered_time else None,
                delivered_at=delivered_time,
                cancelled_at=placed_time + timedelta(hours=1) if is_cancelled else None,
            )
            db.add(shipment)
            db.flush()

            item = OrderItem(
                order_id=order.id,
                shipment_id=shipment.id,
                product_id=product.id,
                seller_id=product.seller_id,
                title_snapshot=product.title,
                base_unit_price_minor=base_unit_price,
                unit_price_minor=unit_listing_price,
                quantity=qty,
                status=item_status,
                initial_platform_fee_minor=initial_fee,
                platform_fee_minor=retained_fee,
                refunded_minor=partial_refund_minor,
                delivered_at=delivered_time,
            )
            db.add(item)
            db.flush()

            payment = Payment(
                order_id=order.id,
                provider="mock",
                tx_ref=f"tx_seed_{order_num.lower()}",
                provider_ref=f"mock_seed_ref_{order_num.lower()}",
                amount_minor=line_gross,
                currency="ETB",
                status=PaymentStatus.FAILED if is_cancelled else PaymentStatus.SUCCESS,
                verified_at=placed_time,
            )
            db.add(payment)
            db.flush()

            db.add(
                OrderEvent(
                    order_id=order.id,
                    shipment_id=shipment.id,
                    order_item_id=item.id,
                    type=OrderEventType.SHIPMENT_STATUS_CHANGED,
                    from_status=ShipmentStatus.PENDING.value,
                    to_status=ship_status.value,
                    actor_id=admin.id,
                    actor_role="ADMIN",
                    note=f"Seeded {ship_status.value} milestone",
                )
            )

            if partial_refund_minor > 0:
                db.add(
                    Refund(
                        order_id=order.id,
                        order_item_id=item.id,
                        payment_id=payment.id,
                        kind=RefundKind.ITEM,
                        reason_code=RefundReason.DAMAGED,
                        amount_minor=partial_refund_minor,
                        reason="Minor lid weave adjustment courtesy credit",
                        status=RefundStatus.PROCESSED,
                        decided_by_id=admin.id,
                        decided_at=now,
                        processed_at=now,
                    )
                )

            if stars is not None and item_status == ItemStatus.DELIVERED:
                db.add(
                    Review(
                        order_item_id=item.id,
                        customer_id=customer.id,
                        product_id=product.id,
                        seller_id=product.seller_id,
                        product_stars=stars,
                        seller_stars=5,
                        body=rev_body,
                        status=ReviewStatus.VISIBLE,
                        seller_response=seller_reply,
                        seller_responded_at=now if seller_reply else None,
                    )
                )
                seeded_reviews += 1

            seeded_orders += 1

    ranking_stats = rebuild_all_rankings_and_badges(db)
    db.commit()
    return {
        "extra_catalogue_products": added_products,
        "seeded_orders": seeded_orders,
        "seeded_reviews": seeded_reviews,
        "summaries_written": ranking_stats["summariesWritten"],
    }


DEMO_MOCK_EMAILS: frozenset[str] = frozenset(
    {
        "seller@enkumade.et",
        "customer@enkumade.et",
        "harar-seller@enkumade.et",
        "kechene-seller@enkumade.et",
        "pending-seller@enkumade.et",
    }
)

DEMO_MOCK_SELLER_SLUGS: frozenset[str] = frozenset(
    {
        "selam-weaving-studio",
        "harar-mesob-collective",
        "kechene-terra-studio",
        "axum-filigree-workshop",
    }
)


def purge_mock_data(
    db: Session,
    *,
    purge_all_non_admin: bool = False,
) -> dict[str, int]:
    """Delete seeded demo/mock data while keeping Admin accounts and core bootstrap tables.

    When `purge_all_non_admin=True`, resets the marketplace to a clean launch state by
    removing all non-admin users, shops, listings, orders, reviews, payouts, enquiries,
    and outbox entries while preserving `ADMIN` users, `Categories`, `Settings`,
    `DeliveryZones`, `ContentPages`, and admin `AuditLog` entries.
    """
    if purge_all_non_admin:
        target_users = list(db.scalars(sa.select(User).where(User.role != Role.ADMIN)).all())
    else:
        target_users = list(
            db.scalars(
                sa.select(User).where(
                    User.role != Role.ADMIN,
                    sa.or_(
                        sa.func.lower(User.email).in_(DEMO_MOCK_EMAILS),
                        sa.func.lower(User.email).like("livebuyer_%@example.com"),
                        sa.func.lower(User.email).like("deleted-%@anonymised.enkumade.local"),
                    ),
                )
            ).all()
        )

    target_user_ids = {u.id for u in target_users}
    target_user_emails = {u.email.lower() for u in target_users}

    if purge_all_non_admin:
        target_seller_ids = set(db.scalars(sa.select(SellerProfile.id)).all())
    else:
        seller_filters: list[sa.ColumnElement[bool]] = [
            SellerProfile.slug.in_(DEMO_MOCK_SELLER_SLUGS)
        ]
        if target_user_ids:
            seller_filters.append(SellerProfile.user_id.in_(target_user_ids))
        target_seller_ids = set(
            db.scalars(sa.select(SellerProfile.id).where(sa.or_(*seller_filters))).all()
        )

    if purge_all_non_admin:
        target_product_ids = set(db.scalars(sa.select(Product.id)).all())
    elif target_seller_ids:
        target_product_ids = set(
            db.scalars(sa.select(Product.id).where(Product.seller_id.in_(target_seller_ids))).all()
        )
    else:
        target_product_ids = set()

    if purge_all_non_admin:
        target_order_ids = set(db.scalars(sa.select(Order.id)).all())
    else:
        order_ids_set: set[str] = set()
        if target_user_ids:
            order_ids_set.update(
                db.scalars(sa.select(Order.id).where(Order.customer_id.in_(target_user_ids))).all()
            )
        if target_seller_ids:
            order_ids_set.update(
                db.scalars(
                    sa.select(OrderItem.order_id).where(OrderItem.seller_id.in_(target_seller_ids))
                ).all()
            )
            order_ids_set.update(
                db.scalars(
                    sa.select(Shipment.order_id).where(Shipment.seller_id.in_(target_seller_ids))
                ).all()
            )
        if target_product_ids:
            order_ids_set.update(
                db.scalars(
                    sa.select(OrderItem.order_id).where(
                        OrderItem.product_id.in_(target_product_ids)
                    )
                ).all()
            )
        order_ids_set.update(
            db.scalars(sa.select(Order.id).where(Order.order_number.like("EM-%-SEED%"))).all()
        )
        target_order_ids = order_ids_set

    is_pg = db.get_bind().dialect.name == "postgresql"

    # 1. Homepage features referencing purged products/artisans
    if purge_all_non_admin:
        db.execute(sa.delete(HomepageFeature))
    else:
        ref_ids = target_product_ids | target_seller_ids
        if ref_ids:
            db.execute(sa.delete(HomepageFeature).where(HomepageFeature.ref_id.in_(ref_ids)))

    # 2. Payout items & payouts
    if purge_all_non_admin:
        db.execute(sa.delete(PayoutItem))
        db.execute(sa.delete(Payout))
    else:
        if target_order_ids:
            order_item_ids_for_orders = set(
                db.scalars(
                    sa.select(OrderItem.id).where(OrderItem.order_id.in_(target_order_ids))
                ).all()
            )
            shipment_ids_for_orders = set(
                db.scalars(
                    sa.select(Shipment.id).where(Shipment.order_id.in_(target_order_ids))
                ).all()
            )
            if order_item_ids_for_orders:
                db.execute(
                    sa.delete(PayoutItem).where(
                        PayoutItem.order_item_id.in_(order_item_ids_for_orders)
                    )
                )
            if shipment_ids_for_orders:
                db.execute(
                    sa.delete(PayoutItem).where(PayoutItem.shipment_id.in_(shipment_ids_for_orders))
                )
        if target_seller_ids:
            payout_ids = set(
                db.scalars(
                    sa.select(Payout.id).where(Payout.seller_id.in_(target_seller_ids))
                ).all()
            )
            if payout_ids:
                db.execute(sa.delete(PayoutItem).where(PayoutItem.payout_id.in_(payout_ids)))
                db.execute(sa.delete(Payout).where(Payout.id.in_(payout_ids)))

    # 3. Refunds & reviews
    if purge_all_non_admin:
        db.execute(sa.delete(Refund))
        db.execute(sa.delete(Review))
    else:
        if target_order_ids:
            db.execute(sa.delete(Refund).where(Refund.order_id.in_(target_order_ids)))
        review_filters: list[sa.ColumnElement[bool]] = []
        if target_order_ids:
            oi_subq = sa.select(OrderItem.id).where(OrderItem.order_id.in_(target_order_ids))
            review_filters.append(Review.order_item_id.in_(oi_subq))
        if target_product_ids:
            review_filters.append(Review.product_id.in_(target_product_ids))
        if target_seller_ids:
            review_filters.append(Review.seller_id.in_(target_seller_ids))
        if target_user_ids:
            review_filters.append(Review.customer_id.in_(target_user_ids))
        if review_filters:
            db.execute(sa.delete(Review).where(sa.or_(*review_filters)))

    # 4. Order events, payments, order items, shipments, orders (respecting PG append-only trigger)
    if target_order_ids:
        if is_pg:
            db.execute(
                sa.text("ALTER TABLE order_events DISABLE TRIGGER trg_order_events_append_only")
            )
        try:
            db.execute(sa.delete(OrderEvent).where(OrderEvent.order_id.in_(target_order_ids)))
        finally:
            if is_pg:
                db.execute(
                    sa.text("ALTER TABLE order_events ENABLE TRIGGER trg_order_events_append_only")
                )
        db.execute(sa.delete(Payment).where(Payment.order_id.in_(target_order_ids)))
        db.execute(sa.delete(OrderItem).where(OrderItem.order_id.in_(target_order_ids)))
        db.execute(sa.delete(Shipment).where(Shipment.order_id.in_(target_order_ids)))
        db.execute(sa.delete(Order).where(Order.id.in_(target_order_ids)))

    # 5. Enquiries, carts, wishlists
    if purge_all_non_admin:
        db.execute(sa.delete(Enquiry))
        db.execute(sa.delete(CartItem))
        db.execute(sa.delete(Cart))
        db.execute(sa.delete(WishlistItem))
    else:
        enq_filters: list[sa.ColumnElement[bool]] = []
        if target_seller_ids:
            enq_filters.append(Enquiry.seller_id.in_(target_seller_ids))
        if target_product_ids:
            enq_filters.append(Enquiry.product_id.in_(target_product_ids))
        if target_user_ids:
            enq_filters.append(Enquiry.customer_id.in_(target_user_ids))
        if enq_filters:
            db.execute(sa.delete(Enquiry).where(sa.or_(*enq_filters)))

        if target_product_ids:
            db.execute(sa.delete(CartItem).where(CartItem.product_id.in_(target_product_ids)))
            db.execute(
                sa.delete(WishlistItem).where(WishlistItem.product_id.in_(target_product_ids))
            )
        if target_user_ids:
            user_cart_ids = set(
                db.scalars(sa.select(Cart.id).where(Cart.user_id.in_(target_user_ids))).all()
            )
            if user_cart_ids:
                db.execute(sa.delete(CartItem).where(CartItem.cart_id.in_(user_cart_ids)))
                db.execute(sa.delete(Cart).where(Cart.id.in_(user_cart_ids)))
            db.execute(sa.delete(WishlistItem).where(WishlistItem.user_id.in_(target_user_ids)))

    # 6. Product images & products
    if target_product_ids:
        db.execute(sa.delete(ProductImage).where(ProductImage.product_id.in_(target_product_ids)))
        db.execute(sa.delete(Product).where(Product.id.in_(target_product_ids)))

    # 7. Sales summaries, badges, seller documents, seller categories, seller profiles
    if purge_all_non_admin:
        db.execute(sa.delete(SalesSummary))
        db.execute(sa.delete(SellerBadge))
    elif target_seller_ids:
        db.execute(sa.delete(SalesSummary).where(SalesSummary.seller_id.in_(target_seller_ids)))
        db.execute(sa.delete(SellerBadge).where(SellerBadge.seller_id.in_(target_seller_ids)))

    if target_seller_ids:
        db.execute(sa.delete(SellerDocument).where(SellerDocument.seller_id.in_(target_seller_ids)))
        db.execute(
            sa.delete(seller_categories).where(seller_categories.c.seller_id.in_(target_seller_ids))
        )
        db.execute(sa.delete(SellerProfile).where(SellerProfile.id.in_(target_seller_ids)))

    # 8. User tokens, sessions, addresses, email outbox, audit actor detach, and non-admin users
    if purge_all_non_admin:
        db.execute(sa.delete(EmailOutbox))
        db.execute(sa.delete(RateLimitCounter))
    elif target_user_emails:
        db.execute(
            sa.delete(EmailOutbox).where(
                sa.func.lower(EmailOutbox.to_email).in_(target_user_emails)
            )
        )

    if target_user_ids:
        db.execute(sa.delete(Address).where(Address.user_id.in_(target_user_ids)))
        db.execute(sa.delete(UserSession).where(UserSession.user_id.in_(target_user_ids)))
        db.execute(
            sa.delete(PasswordResetToken).where(PasswordResetToken.user_id.in_(target_user_ids))
        )
        db.execute(
            sa.delete(EmailVerificationToken).where(
                EmailVerificationToken.user_id.in_(target_user_ids)
            )
        )
        has_user_audits = db.scalar(
            sa.select(sa.func.count())
            .select_from(AuditLog)
            .where(AuditLog.actor_id.in_(target_user_ids))
        )
        if has_user_audits:
            if is_pg:
                db.execute(
                    sa.text("ALTER TABLE audit_logs DISABLE TRIGGER trg_audit_logs_append_only")
                )
            try:
                db.execute(
                    sa.update(AuditLog)
                    .where(AuditLog.actor_id.in_(target_user_ids))
                    .values(actor_id=None)
                )
            finally:
                if is_pg:
                    db.execute(
                        sa.text("ALTER TABLE audit_logs ENABLE TRIGGER trg_audit_logs_append_only")
                    )
        db.execute(
            sa.delete(User).where(
                User.id.in_(target_user_ids),
                User.role != Role.ADMIN,
            )
        )

    db.flush()
    rebuild_all_rankings_and_badges(db)
    invalidate_public_cache()
    db.commit()

    return {
        "purged_users": len(target_user_ids),
        "purged_sellers": len(target_seller_ids),
        "purged_products": len(target_product_ids),
        "purged_orders": len(target_order_ids),
    }


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Seed Enku Made database.")
    parser.add_argument(
        "--admin",
        action="store_true",
        help="Seed only core admin, categories, settings, zones, and draft content pages.",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Seed full demo marketplace (artisans, 20+ products, orders, reviews, rankings).",
    )
    parser.add_argument(
        "--full",
        action="store_true",
        help="Alias for --demo.",
    )
    parser.add_argument(
        "--purge-mock",
        action="store_true",
        help="Delete seeded demo/mock accounts, studios, products, and orders.",
    )
    parser.add_argument(
        "--reset-to-bootstrap",
        action="store_true",
        help="Delete all non-admin accounts, listings, and orders; keep admin and core config.",
    )
    args = parser.parse_args(argv if argv is not None else sys.argv[1:])
    app_env = os.getenv("APP_ENV", "development").strip().lower()
    if app_env == "production" and (args.demo or args.full):
        raise RuntimeError(
            "Demo seed data (--demo / --full) cannot be loaded when APP_ENV=production."
        )

    with SessionLocal() as db:
        if args.reset_to_bootstrap:
            purge_summary = purge_mock_data(db, purge_all_non_admin=True)
            boot_summary = seed_phase1(db, admin_only=True)
            summary = purge_summary | boot_summary
        elif args.purge_mock:
            purge_summary = purge_mock_data(db, purge_all_non_admin=False)
            boot_summary = seed_phase1(db, admin_only=True)
            summary = purge_summary | boot_summary
        elif args.demo or args.full:
            base_summary = seed_phase1(db, admin_only=False)
            discovery_summary = seed_discovery_sample(db)
            full_summary = seed_full_marketplace(db)
            summary = base_summary | discovery_summary | full_summary
        else:
            # Safe default: bootstrap admin, categories, settings, zones, and policy pages only.
            summary = seed_phase1(db, admin_only=True)
    print(f"Seed complete: {summary}")


if __name__ == "__main__":
    main()
