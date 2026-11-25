# Design direction

Warm, editorial, product-focused. Contemporary and trustworthy while celebrating Ethiopian craftsmanship. This is a starting direction, not a final brand guide.

## Tokens (define as CSS variables / Tailwind theme in `frontend/`)
| Token | Value (starting point) | Use |
|---|---|---|
| `--clay` | `#B5573A` (terracotta) | Primary buttons, links, key accents |
| `--charcoal` | `#2B2B2B` | Text, headers, dark surfaces |
| `--offwhite` | `#FAF7F2` | Page background |
| `--sand` | `#EFE8DC` | Cards, section backgrounds, borders |
| `--gold` | `#C9A227` | Sparing highlights (badges, rank 1-3) |
| `--green` | `#4F7A4A` | Success/status, "Verified" |
| `--danger` | `#B3261E` | Errors |

Check every text/background pair for contrast ≥ 4.5:1 (3:1 for large text). Dark mode is not required for MVP.

## Typography
- UI: a highly readable sans-serif (e.g. Inter or Noto Sans). Optional display face for headings (a warm serif or a distinctive grotesk), used sparingly.
- Load **Noto Sans Ethiopic** (or similar) as a fallback now so Amharic text renders well later. Allow ~30% text expansion in buttons and cards.
- Base 16px, line-height 1.5, product titles clamp to 2 lines.

## Layout and components
- Generous white space, large authentic product photography, 4:5 or 1:1 product cards with consistent crop, price in ETB, maker name, rating or "New".
- Product card: image, title, price, artisan name + location, rating (or "Not enough reviews yet"), wishlist heart, "Add to cart".
- Artisan card: photo, shop name, location, craft categories, rank badge (when ranked) or "New Artisan", rating.
- Leaderboard row: rank number, photo, name, location, craft category, sales (exact or band), rating, "View shop". Always show period, time zone and a "How rankings work" link. Sales and rating are visually separate (different columns/labels).
- Badges: small pill with icon and tooltip explaining the rule.
- Forms: visible labels, inline validation, helpful errors, loading state on submit. Dashboards: simple tables on desktop that collapse into cards on mobile.
- Empty, loading (skeletons) and error states for every list.

## Mobile-first behaviour
- Bottom-friendly actions; sticky "Add to cart" on product pages; sticky order summary on checkout.
- Navigation collapses to an accessible menu; search and cart always reachable.
- Filters open in a sheet on mobile. No horizontal scroll anywhere. Tap targets ≥ 44px.
- Assume weak connections: lazy-load images, small bundles, optimistic UI where safe.

## Photography and content
- Real product images, consistent lighting, multiple angles, close-ups of materials. Seller upload guidance on `/seller/products/new` (min 1000px, square or 4:5, plain background, natural light).
- Maker stories are a feature: photo, short bio, craft specialities, location.

## Trust signals
Verified artisan status, transparent delivery details, verified-buyer reviews, visible "How rankings work", clear price + delivery + total before payment, clear returns/refund summary on checkout.

## Microcopy tone
Warm, plain, respectful. Prices as "ETB 1,250". Dates in the Africa/Addis_Ababa zone. Ranking labels: "Best-selling Artisans", "Seller Performance" (never "5-star quality"). All strings via `t()`.

## Accessibility
Semantic HTML, keyboard-operable everything, visible focus ring, alt text on images, `aria-live` for cart/status updates, reduced-motion respected, form errors announced.
