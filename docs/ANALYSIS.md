# Analysis of the v1 documentation and what changed in v2

Scope reviewed: `ARCHITECTURE.md`, `BUILD_PLAN.md`, `BUSINESS_RULES.md`, `DATA_MODEL.md`, `DESIGN.md` (v1). The first upload named `docs` arrived empty (0 bytes) and was not reviewed.

## 1. Verdict
The v1 set is a strong base: clear layering (API → services → providers), integer-santim money, server-authoritative pricing, idempotent checkout and webhooks, config-driven `[CONFIRM]` rules, a transparent ranking design, and a phased plan with acceptance tests. v2 keeps all of that and closes the gaps below so an AI IDE (or a human team) can build without guessing.

**What stayed the same:** the stack, the folder layout, phase numbers 0-7, section numbers 1-12 in `BUSINESS_RULES.md`, sections 1-10 in `ARCHITECTURE.md`, the `[CONFIRM]` convention, naming conventions, the acceptance-test intent.

## 2. Findings and fixes
Severity: **H** = would cause a defect or rework if built as written, **M** = ambiguity or missing capability, **L** = polish.

### 2.1 Missing documents
| # | Sev | Finding | Fix |
|---|---|---|---|
| 1 | H | `docs/PRD.md` is referenced (BUILD_PLAN "Later releases", section 3) but absent | New `PRD.md` with section 3 = Later releases |
| 2 | M | `AGENTS.md` appears in the folder tree but not in the set; no kickoff prompt | New `AGENTS.md` with rules, definition of done and kickoff prompt |
| 3 | M | No API contract: endpoints are scattered across five docs, no error format, pagination or CSRF header spec | New `API.md` |
| 4 | L | No `README.md` | New `README.md` |

### 2.2 Contradictions and defects in the model
| # | Sev | Finding | Fix |
|---|---|---|---|
| 5 | H | Two overlapping status machines: `ItemStatus` has `ACCEPTED/PREPARING`, `ShipmentStatus` does not, and `ShipmentEvent` cannot record item-level steps | Shipment is the fulfilment unit; items mirror it; one `order_events` timeline replaces `shipment_events` (BUSINESS_RULES section 2, DATA_MODEL) |
| 6 | H | "`COMPLETED` when every item is `DELIVERED`, `CANCELLED` or `REFUNDED`" makes a fully cancelled paid order `COMPLETED` | Derivation rule: any `delivered_at` → `COMPLETED`, else `CANCELLED` |
| 7 | H | Settings must show a warning "while unconfirmed", but the `settings` table has no confirmation state | Added `confirmed_at` / `confirmed_by_id` and a code registry (`SETTINGS_REGISTRY`) |
| 8 | H | `audit_logs.metadata` collides with SQLAlchemy's reserved `metadata` attribute | Renamed to `details` |
| 9 | H | Payouts store only a period, so items can be paid twice or missed; post-payout refunds have no home | Added `payout_items` ledger with single-settlement unique index and adjustments |
| 10 | M | Acceptance test says "platform charges visible before confirmation" but commission is seller-side | Clarified customer-visible lines; no buyer-side fee unless the owner confirms |
| 11 | M | Delivery fee: who receives it is unspecified, so earnings are ambiguous | Rule added (`delivery.mode` decides) and marked `[CONFIRM]` |
| 12 | M | Policy pages are seeded but no table stores them | Added `content_pages` |
| 13 | M | Leaderboard filters by region, but `sales_summaries.scope` only supports category | Region/city re-rank at query time over summaries; documented |
| 14 | M | `DeliveryZone.cities` and `Address.city` matching would rely on free text | Canonical city list in `core/geo.py` |
| 15 | M | "Email retries" job exists but no email queue model | `email_outbox` + `send_emails` job; emails written inside the business transaction |
| 16 | M | Primary keys: "UUIDv4 or CUID2" in `String(36)` | Decision: native PostgreSQL `UUID` v4 |
| 17 | M | Aggregates stored as `Integer` could overflow (2^31 santim ≈ ETB 21M) | `BigInteger` for aggregates and ledgers |
| 18 | L | Folder named `EnquMade/` vs product name Enku Made | `enku-made/` |
| 19 | L | `UNIQUE(provider, provider_ref)` with nullable `provider_ref` | Documented that NULLs are allowed until verification |

### 2.3 Missing marketplace behaviour
| # | Sev | Finding | Fix |
|---|---|---|---|
| 20 | H | Rankings can be gamed (seller buys own goods, fake deliveries, buy-then-refund) and nothing prevents it | Self-purchase block, admin rank exclusion, optional `ranking.holdDays`, anomaly report, delivery-confirmation decision (BUSINESS_RULES section 14) |
| 21 | H | Seller never accepts an order: no SLA or auto-cancel; customer cancellation rule undefined | Section 13: customer cancel while `PENDING`, `acceptWithinHours` SLA job, automatic refund |
| 22 | M | Refund of delivery fee, refund window, reason codes and refund caps undefined | Section 13 and `refunds` columns (`kind`, `reason_code`, notes) |
| 23 | M | Handmade goods are often made to order or one-of-a-kind | `lead_time_days`, anti-hoarding `checkout.maxPendingOrders` |
| 24 | M | Reviews could be left indefinitely | `reviews.windowDays` (default 60) |
| 25 | L | Commission rounding and proportional refund of fees unspecified | Integer half-up rounding; recompute from cumulative refund |
| 26 | L | Notifications are implied but not specified | Notification matrix (BUSINESS_RULES section 16) |
| 27 | L | Order number format and slug rules for Ethiopic names unspecified | Section 17 |

### 2.4 Architecture and security gaps
| # | Sev | Finding | Fix |
|---|---|---|---|
| 28 | H | Separate frontend/backend origins make `SameSite=Lax` cookies and CORS fragile | Same-origin `/api/v1` via Next.js rewrite |
| 29 | H | `payout_info` is "encrypted at rest" but no key exists in env | `ENCRYPTION_KEY`, `core/crypto.py` (AES-GCM) |
| 30 | H | In-memory rate limiting breaks with several workers | PostgreSQL-backed counters |
| 31 | M | CSRF is mentioned but not specified | Origin check + double-submit token (`enku_csrf`, `X-CSRF-Token`) |
| 32 | M | `confirm_payment` held a row lock while calling the provider over HTTP | Verify first, then lock, re-check, apply |
| 33 | M | Stuck `PENDING` payments never resolve | `reconcile_payments` job |
| 34 | M | Cron jobs could overlap and double-process | Advisory locks, `SKIP LOCKED`, idempotency |
| 35 | M | Seed script could create an admin with a known password in production | Seed from env, refuses defaults in production, `--demo` flag |
| 36 | M | Uploads: declared content type only; EXIF GPS would leak workshop locations | Magic-byte validation, EXIF stripping |
| 37 | M | Search: English stemming mangles transliterated names; no typo tolerance | `simple` text config + `pg_trgm` |
| 38 | M | Transaction ownership unclear (who commits?) | Unit of work per request; services never commit |
| 39 | L | Cross-tenant access should not reveal existence | Return 404 |
| 40 | L | No observability, environment or deployment guidance | ARCHITECTURE sections 11-13 |

### 2.5 Design
| # | Sev | Finding | Fix |
|---|---|---|---|
| 41 | M | Measured contrast: `--clay` on `--offwhite` is **4.48:1** (needs 4.5), on `--sand` **3.93**; `--gold` on offwhite **2.26**; `--green` on sand **4.09**; dark text on clay **2.96** | Added `--clay-strong`, `--green-strong`, `--muted`; gold is decorative only; contrast unit test |
| 42 | L | No focus colour, type scale, spacing, breakpoints, page inventory, image specs | Added to `DESIGN.md` |

### 2.6 Build plan
| # | Sev | Finding | Fix |
|---|---|---|---|
| 43 | M | Phase 0 bundles repo, backend, all models, helpers, frontend: too large for one AI session | Split into 0A-0D with their own "Done when" |
| 44 | M | Phases lacked dependencies, tests and out-of-scope lists | Added per phase |
| 45 | M | Open decisions had no "needed by" phase and no build default, so work could stall | Table with phase and default; added decisions 11-17 |
| 46 | L | Acceptance tests had no IDs; several behaviours untested | IDs AT-01..AT-26; added self-purchase, SLA, payouts, outbox, backup, a11y |

## 3. Changes the owner should explicitly confirm
These alter or extend v1 intent. Everything is implemented behind settings or can be reverted cheaply before Phase 0C.
1. **Fulfilment model:** one status machine per seller per order (`Shipment`), items mirror it (#5).
2. **Native UUID primary keys** instead of `String(36)` (#16).
3. **Same-origin API proxy** instead of cross-origin cookies (#28).
4. **Email verification required before checkout** (`auth.requireVerifiedEmailForCheckout = true`) (open decision 14). In a phone-first market you may prefer `false` until SMS OTP exists.
5. **Seller acceptance SLA of 48 hours** with automatic cancel and refund (open decision 13).
6. **Ranking hold days** (default 0; recommended 3) and **delivery confirmation** policy (open decision 8).
7. **Delivery fee goes to the seller when `delivery.mode = SELLER`** (#11).
8. **Reviews window 60 days** (#24).

## 4. Suggested next steps
1. Confirm section 3 above and answer open decisions 1-3 and 5-6 first (they gate Phases 2-4).
2. Start provider onboarding (decision 5 and 12) early; merchant approval often takes longer than development.
3. Run the kickoff prompt from `AGENTS.md` and begin Phase 0A.
4. Have qualified local counsel review privacy, terms, returns and the marketplace payment structure before launch. These docs are not legal advice.
