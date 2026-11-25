# PRD: Enku Made

## 1. What it is
An online marketplace for Ethiopian handmade art, crafts and creative products. Approved artisans get a public profile, a shop page and tools to sell. Customers discover products, learn the maker's story, buy with confidence and leave verified reviews. A transparent "Best-selling Artisans" leaderboard rewards sales performance.

**Promise:** Discover meaningful Ethiopian handmade products. Meet the artisans behind them. Buy with confidence. Help creative businesses reach more customers.

## 2. Users and roles
| Role | Needs |
|---|---|
| Guest | Browse, search, view artisans and products without an account. |
| Customer | Cart, checkout, order tracking, wishlist, addresses, verified reviews. |
| Seller (artisan) | Apply, create shop, manage products and stock, process orders, see sales and earnings. |
| Admin | Approve sellers, moderate listings and reviews, manage orders/refunds/categories/homepage/settings, view reports. |

One account has one role. A user who applies to become a seller keeps the CUSTOMER role until approved, then becomes SELLER (a seller can still buy).

## 3. Scope
### MVP (must have)
- Home, marketplace catalogue, keyword search, category/price/location/availability filters, sorting, product detail pages.
- Customer registration/login, cart, checkout, order history, wishlist, addresses.
- Seller application, admin approval, artisan public shop page, artisan directory, product and stock management, order management.
- Admin: users, sellers, products, categories, orders, refunds, reviews, homepage curation, settings, basic reports, audit log.
- Verified-buyer reviews and ratings.
- Best-selling Artisans leaderboard (weekly, monthly, all time) + "How rankings work" page + "New Artisans" area.
- Policy pages: terms, privacy, returns/refunds, delivery, seller terms, review rules, help/FAQ, about.
- Mobile-first responsive UI. ETB only. English UI (Amharic-ready).
- Seller-managed or admin-coordinated delivery.

### Later releases (do NOT build in MVP)
Custom/bulk enquiries for businesses, Amharic UI and more languages, international checkout and shipping, promoted listings, coupons, recommendations, advanced analytics, seller subscriptions, PWA/mobile app. Sales Performance Score (composite 0-100) and badges can ship after the simple leaderboard once data exists (schema supports them now).

## 4. Pages and routes (Frontend)
| Route | Purpose |
|---|---|
| `/` | Brand message, search, category shortcuts, featured products, new arrivals, Best-selling Artisans, New Artisans, trust info, "Become a Seller" CTA |
| `/shop` | Catalogue with search, filters (category, price, location, availability), sorting, pagination |
| `/products/[slug]` | Gallery, title, price, description, materials, dimensions, maker link, stock, delivery info, reviews, add to cart |
| `/artisans` | Searchable directory: photo, location, categories, rank, rating |
| `/artisans/[slug]` | Maker story, location, specialities, products, verified sales summary, reviews, enquiry form |
| `/leaderboard` | Full leaderboard with period (week/month/all time) and category/city filters |
| `/how-rankings-work` | Plain-language ranking and badge rules |
| `/cart`, `/checkout`, `/checkout/result` | Cart, delivery details, payment, confirmation |
| `/login`, `/register`, `/forgot-password` | Auth |
| `/become-a-seller` | Seller application |
| `/account`, `/account/orders`, `/account/orders/[id]`, `/account/wishlist`, `/account/addresses` | Customer area |
| `/seller`, `/seller/products`, `/seller/products/new`, `/seller/products/[id]`, `/seller/orders`, `/seller/orders/[id]`, `/seller/enquiries`, `/seller/shop`, `/seller/payouts`, `/seller/performance` | Seller dashboard |
| `/admin`, `/admin/sellers`, `/admin/products`, `/admin/categories`, `/admin/users`, `/admin/orders`, `/admin/refunds`, `/admin/reviews`, `/admin/homepage`, `/admin/settings`, `/admin/reports`, `/admin/audit-log` | Admin dashboard |
| `/about`, `/help`, `/policies/[slug]` | Content and policies |

Navigation: logo, search, category links, "Become a Seller", account, cart. On mobile collapse into an accessible menu; keep search and cart reachable.

## 5. Functional requirements
### Customer
- Browse without signing in; account required only for checkout, order tracking, reviews, wishlist.
- Search by product name, artisan name, keyword, category; filter and sort.
- See price, availability, description, seller and delivery info before buying.
- Cart add/update/remove with a clear total. Guest cart (browser) merges into account cart on login.
- Register, sign in securely, manage profile and delivery addresses, view order status and history.
- Wishlist.
- Rate and review only items from a DELIVERED order.

### Seller
- Apply (profile + verification info), wait for admin decision (approve / reject / needs more info).
- Public shop profile: display name, bio, location, craft categories, profile photo, cover image, contact preference.
- Product CRUD: multiple images, title, category, description, materials, dimensions, price, stock, attributes; pause / delete (soft delete if it has orders).
- Order inbox: accept, prepare, dispatch/mark ready, mark delivered (per the fulfilment workflow), with notifications.
- Stock updates; the system blocks over-ordering.
- Earnings: completed orders, gross sales, refunds, platform fees, estimated earnings, settlement status.
- Reply once, publicly, to each review. Answer customer enquiries.

### Admin
- Review seller applications: approve, reject, request info, suspend, re-verify.
- Moderate listings, photos, descriptions, categories, misleading claims.
- Manage users, orders, delivery zones, payment status, refunds, disputes.
- Manage homepage (featured products, categories, banners, artisan spotlights).
- Reports: sales, order counts, active sellers, best-selling categories, refunds, trends.
- Audit log of sensitive actions. Configurable categories (add/rename/reorder/deactivate with no code change).

## 6. Non-functional requirements
- Mobile-first; no horizontal overflow on phone, tablet, desktop. Good on slow connections (optimised images, lazy loading, pagination, minimal JS on public pages).
- Accessible (WCAG 2.1 AA target).
- Secure and private (see `docs/ARCHITECTURE.md` section 8).
- SEO basics: server-rendered public pages, metadata, sitemap, product structured data.
- Reliable: backups, error logging, idempotent payments, no duplicate orders on retry.

## 7. Success measure for release 1
A real artisan can be approved, publish a product, receive a legitimate order, fulfil it, and see the completed sale in their dashboard and the leaderboard. A customer can find the product, pay through an approved method, receive the order and submit a verified review.
