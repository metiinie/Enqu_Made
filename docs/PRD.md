# Product requirements (PRD)

> Status: **v2, new document.** The v1 docs referenced `docs/PRD.md` (section 3, "Later releases") but it was not in the set. This version is reconstructed from the other docs and the owner's stated goals. Anything marked **[CONFIRM]** needs owner approval; metrics are proposals.

## 1. Product overview
**Enku Made** is a mobile-first marketplace for Ethiopian handmade art and crafts. It connects verified artisans with customers who want authentic, well-presented products, with transparent delivery, honest reviews and a fair, visible "Best-selling Artisans" ranking.

**Problem.** Ethiopian artisans reach buyers mostly through social media, markets and word of mouth, which makes trust, payment, delivery and discovery hard. Buyers cannot easily verify makers, compare products, or pay and receive goods with confidence.

**Vision.** The most trusted place to discover and buy Ethiopian handmade work, and a fair, low-friction sales channel for artisans.

### 1.1 Goals
1. Let an approved artisan list products and receive paid orders within one day of approval.
2. Let a customer find, trust and buy a product on a low-end phone over a weak connection in a few taps.
3. Make money, stock, delivery and rankings correct, auditable and explainable.
4. Give the owner/admin the controls to run quality (verification, moderation, refunds, payouts) without engineering help.

### 1.2 Non-goals for MVP
Guest checkout, coupons/discounts, multiple currencies, product variants, auctions, in-app chat, automated payouts, native mobile apps, carrier/tracking integrations, Amharic UI (prepared for, not shipped).

### 1.3 Success metrics (proposed targets, to calibrate after launch)
| Metric | Target |
|---|---|
| Checkout conversion (cart → paid order) | ≥ 2.5% of sessions with a cart |
| Payment success rate (initiated → success) | ≥ 85% |
| Orders accepted by seller within SLA | ≥ 90% |
| Orders delivered without refund | ≥ 90% |
| Mobile Largest Contentful Paint (Slow 4G, mid-range Android) | ≤ 2.5 s |
| Seller onboarding: apply → first published product (median) | ≤ 3 days |
| Support enquiries answered within target time | ≥ 90% (target time is open decision 9) |

## 2. MVP scope

### 2.1 Personas
| Persona | Needs | Key frustrations today |
|---|---|---|
| **Customer** (mostly on phone) | Discover authentic products, see price + delivery + total up front, pay safely, track the order, get help | Unverified sellers, unclear delivery and refunds, slow sites |
| **Artisan / seller** | Easy shop setup, simple product listing with photos, clear orders and earnings, fair visibility | Limited reach, manual order handling, unclear payouts |
| **Admin / operator** | Verify sellers, moderate listings, resolve refunds, pay sellers, curate the homepage, watch for abuse | Spreadsheets, no audit trail |

### 2.2 Core journeys
1. **Buy:** browse/search → product → add to cart → register/login (cart merges) → address → quote (price + delivery + total) → pay → confirmation → follow status → review.
2. **Sell:** apply (profile + documents) → admin approves → create product (photos, price, stock, lead time) → get order → accept → prepare → dispatch → delivered → earnings → payout.
3. **Operate:** review sellers/listings → handle refunds and disputes → mark payouts → curate homepage → review ranking anomalies and reports → confirm business settings.

### 2.3 Requirements
Priority: **M** = must for launch, **S** = should (ship if time allows within the phase). IDs are stable references for tests and tickets.

| ID | Requirement | Pri | Phase |
|---|---|---|---|
| AUTH-01 | Register, login, logout, forgot/reset password, email verification | M | 1 |
| AUTH-02 | Roles customer/seller/admin with enforced access on frontend and backend | M | 1 |
| AUTH-03 | Rate limits, CSRF protection, session revocation | M | 1 |
| ADM-01 | Admin shell, users list, suspend/reactivate | M | 1 |
| ADM-02 | Category management | M | 1 |
| ADM-03 | Settings with `[CONFIRM]` warnings and audit trail | M | 1 |
| SEL-01 | Seller application with documents and admin review (approve/reject/needs info/suspend) | M | 2 |
| SEL-02 | Shop profile and maker story | M | 2 |
| PRD-01 | Product CRUD with multiple images, stock, attributes, lead time, pause | M | 2 |
| PRD-02 | Product moderation (configurable) | M | 2 |
| DIS-01 | Catalogue with keyword search, category/price/location/availability filters, sorting | M | 3 |
| DIS-02 | Product and artisan pages, SEO metadata, sitemap, JSON-LD | M | 3 |
| DIS-03 | Homepage with curated sections, new arrivals, New Artisans | M | 3 |
| DIS-04 | Wishlist | S | 3 |
| DIS-05 | Policy and help pages (`DRAFT` placeholders) | M | 3 |
| CHK-01 | Cart (guest + account merge) | M | 4 |
| CHK-02 | Addresses and delivery fee by zone, per seller shipment | M | 4 |
| CHK-03 | Quote and checkout with idempotency, atomic stock reservation | M | 4 |
| PAY-01 | Payment via provider adapter; verified, idempotent confirmation; reconciliation | M | 4 |
| ORD-01 | Customer order list/detail with timeline; confirmation emails | M | 4 |
| FUL-01 | Seller order inbox and forward-only fulfilment | M | 5 |
| FUL-02 | Cancellation, seller SLA, refunds (full/partial/delivery fee) | M | 5 |
| FUL-03 | Seller dashboard (sales, earnings, low stock) | M | 5 |
| PAYO-01 | Manual payout ledger | M | 5 |
| ADM-04 | Admin orders, refunds, payouts, reports, enquiries, audit log | M | 5 |
| ENQ-01 | Customer enquiry to artisan | S | 5 |
| REV-01 | Verified-buyer reviews with seller reply and admin moderation | M | 6 |
| RNK-01 | Best-selling Artisans leaderboard (week/month/all time, EAT) with filters and transparency page | M | 6 |
| RNK-02 | Badges (config-driven) | S | 6 |
| RNK-03 | Seller Performance Score (flagged, off by default) | S | 6 |
| RNK-04 | Ranking integrity: exclusions, anomaly report | M | 6 |
| OPS-01 | Backups, monitoring, health, launch checklist, guides | M | 7 |
| A11Y-01 | WCAG 2.2 AA on key flows; 360 px support | M | all |

## 3. Later releases
Not part of the MVP; do not build or design the schema around these beyond what is already specified.
- Phone OTP login and SMS notifications (Ethio-friendly, phone-first signup).
- Amharic interface and Ethiopian calendar display.
- Additional payment methods and automated seller payouts/split settlement.
- Carrier/courier integrations, delivery tracking, pickup points.
- Product variants (size/colour), made-to-order deposits, custom orders.
- Coupons, gift cards, free-delivery thresholds, buyer-side service fee.
- Customer-seller messaging, review photos, Q&A on products.
- Seller analytics, promotions, featured listings (paid) **[CONFIRM]**.
- Native or installable (PWA) apps with offline browsing.
- International shipping and multi-currency.
- Recommendation and "similar products" features.

## 4. Constraints and assumptions
- Build with AI IDEs in small, verified phases (`AGENTS.md`, `BUILD_PLAN.md`); the owner approves each phase.
- Stack is fixed by `ARCHITECTURE.md`: Next.js + FastAPI + PostgreSQL.
- Many users are on low-end phones and unstable mobile networks; performance budgets are requirements.
- The payment provider, commission, delivery model and policies are not yet decided; the build uses safe defaults and settings (`[CONFIRM]`).
- The platform handles money only through an approved provider; no raw card data is ever stored.
- Legal, tax and data-protection obligations must be reviewed by qualified local counsel before launch; this PRD gives no legal advice.

## 5. Open product questions
Tracked in `docs/BUILD_PLAN.md` (Open decisions). The ones with the biggest product impact: payment provider and marketplace payment structure (12), delivery model (6), commission (4), returns policy (7), phone-first signup (11).

## 6. Glossary
| Term | Meaning |
|---|---|
| Artisan / seller | An approved maker with a public shop |
| Shipment | The group of items one seller must fulfil for one order |
| Santim (`minor`) | 1/100 ETB; the integer unit for all money |
| EAT | East Africa Time, `Africa/Addis_Ababa`, UTC+3, no DST |
| Eligible sale | A delivered, paid, non-excluded item that counts toward rankings |
| `[CONFIRM]` | A proposal the owner must approve before it is final |
