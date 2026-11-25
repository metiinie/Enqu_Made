from fastapi.testclient import TestClient

from app.main import create_app
from app.models import Base


def test_health_endpoint_returns_eat_timezone_and_security_headers() -> None:
    client = TestClient(create_app())
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["timezone"] == "Africa/Addis_Ababa"
    assert payload["database"] in {"ok", "unavailable"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"


def test_metadata_contains_required_tables_and_stock_check_constraint() -> None:
    expected_tables = {
        "users",
        "user_sessions",
        "password_reset_tokens",
        "addresses",
        "seller_profiles",
        "seller_documents",
        "seller_categories",
        "categories",
        "products",
        "product_images",
        "carts",
        "cart_items",
        "wishlist_items",
        "delivery_zones",
        "orders",
        "order_items",
        "payments",
        "refunds",
        "shipments",
        "shipment_events",
        "reviews",
        "sales_summaries",
        "seller_badges",
        "payouts",
        "enquiries",
        "homepage_features",
        "settings",
        "audit_logs",
    }
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))

    products_table = Base.metadata.tables["products"]
    check_sql = [str(c.sqltext) for c in products_table.constraints if hasattr(c, "sqltext")]
    assert any("stock >= 0" in sql for sql in check_sql)
