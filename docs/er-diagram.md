# Entity-Relationship Diagram (Enku Made)

Generated from the SQLAlchemy 2.0 schema in `backend/app/models/`.

```mermaid
erDiagram
    users ||--o{ user_sessions : "has"
    users ||--o{ password_reset_tokens : "has"
    users ||--o| seller_profiles : "applies_as"
    users ||--o{ addresses : "owns"
    users ||--o| carts : "owns"
    users ||--o{ wishlist_items : "saves"
    users ||--o{ orders : "places"
    users ||--o{ reviews : "writes"
    users ||--o{ enquiries : "sends"
    users ||--o{ audit_logs : "performs"

    seller_profiles ||--o{ seller_documents : "submits"
    seller_profiles ||--o{ products : "lists"
    seller_profiles ||--o{ order_items : "fulfils"
    seller_profiles ||--o{ shipments : "ships"
    seller_profiles ||--o{ reviews : "receives"
    seller_profiles ||--o{ sales_summaries : "ranked_by"
    seller_profiles ||--o{ seller_badges : "awarded"
    seller_profiles ||--o{ payouts : "settled_via"
    seller_profiles ||--o{ enquiries : "receives"
    seller_profiles }o--o{ categories : "specialises_in"

    categories ||--o{ categories : "parent_of"
    categories ||--o{ products : "contains"

    products ||--o{ product_images : "has"
    products ||--o{ cart_items : "in"
    products ||--o{ wishlist_items : "saved_in"
    products ||--o{ order_items : "ordered_as"
    products ||--o{ reviews : "reviewed_in"
    products ||--o{ enquiries : "asked_about"

    carts ||--o{ cart_items : "contains"

    orders ||--o{ order_items : "contains"
    orders ||--o{ payments : "paid_via"
    orders ||--o{ shipments : "delivered_via"
    orders ||--o{ refunds : "refunded_via"

    order_items ||--o| reviews : "verified_by"
    order_items ||--o{ refunds : "refunded_for"

    payments ||--o{ refunds : "reverses"

    shipments ||--o{ shipment_events : "tracks"
```
