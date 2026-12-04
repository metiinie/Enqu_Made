# Entity-Relationship Diagram (v2 Schema)

Generated from `backend/app/models/` and `backend/alembic/versions/` per `docs/DATA_MODEL.md` (v2).

```mermaid
erDiagram
  users ||--o{ user_sessions : "authenticates"
  users ||--o{ password_reset_tokens : "resets"
  users ||--o{ email_verification_tokens : "verifies"
  users ||--o| seller_profiles : "owns shop"
  users ||--o{ addresses : "saves"
  users ||--o| carts : "has active"
  users ||--o{ wishlist_items : "bookmarks"
  users ||--o{ orders : "places"
  users ||--o{ reviews : "writes"
  users ||--o{ enquiries : "sends"
  users ||--o{ audit_logs : "records"

  carts ||--o{ cart_items : "contains"
  products ||--o{ cart_items : "referenced in"
  products ||--o{ wishlist_items : "saved in"

  seller_profiles ||--o{ seller_documents : "uploads"
  seller_profiles ||--o{ seller_categories : "crafts in"
  categories ||--o{ seller_categories : "includes"
  categories ||--o{ categories : "parent of"
  categories ||--o{ products : "classifies"
  seller_profiles ||--o{ products : "lists"
  products ||--o{ product_images : "displays"

  orders ||--|{ shipments : "split into"
  orders ||--|{ order_items : "contains"
  orders ||--o{ order_events : "timeline"
  orders ||--o{ payments : "paid by"
  orders ||--o{ refunds : "refunded by"

  shipments ||--|{ order_items : "groups"
  seller_profiles ||--o{ shipments : "fulfils"
  products ||--o{ order_items : "snapshotted as"
  seller_profiles ||--o{ order_items : "sold by"
  order_items ||--o| reviews : "reviewed once"
  order_items ||--o{ refunds : "refunded on"
  payments ||--o{ refunds : "settled against"

  seller_profiles ||--o{ sales_summaries : "ranked in"
  seller_profiles ||--o{ seller_badges : "awarded"
  seller_profiles ||--o{ payouts : "paid via"
  payouts ||--o{ payout_items : "settles"
  order_items ||--o{ payout_items : "settled in"
  seller_profiles ||--o{ enquiries : "receives"
  products ||--o{ enquiries : "asked about"
```

## Standalone Platform Tables
- `delivery_zones`: Canonical Ethiopian service city slugs (`cities`) and per-seller shipment fees (`fee_minor`).
- `homepage_features`: Curated homepage slots (`PRODUCT`, `ARTISAN`, `BANNER`, `CATEGORY`).
- `settings`: Authoritative `SETTINGS_REGISTRY` overrides with `confirmed_at` and `confirmed_by_id`.
- `content_pages`: Admin-editable Markdown policy and static pages (`DRAFT` / `PUBLISHED`).
- `email_outbox`: Transactional email outbox processed with exponential backoff by `send_emails`.
- `rate_limit_counters`: Database-backed fixed-window rate-limit counters (`(key, window_start)`).
