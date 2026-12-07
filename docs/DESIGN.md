# Design direction

Warm, editorial, product-focused. Contemporary and trustworthy while celebrating Ethiopian craftsmanship. This is a starting direction, not a final brand guide.

> Status: **v2 (enhanced)**. Colour contrast was **measured** (WCAG 2.x) rather than assumed, and several v1 pairs failed. See [ANALYSIS.md](./ANALYSIS.md).

## 1. Tokens
Define as CSS variables in `frontend/src/app/globals.css` and map them into the Tailwind/shadcn theme. Components use tokens only; no raw hex values in components.

| Token | Value | Use |
|---|---|---|
| `--clay` | `#B5573A` | Primary button **fill**, large accents, icons, borders |
| `--clay-strong` (v2) | `#9A4528` | Links, text-size clay on light backgrounds, hover/pressed for buttons |
| `--charcoal` | `#2B2B2B` | Body text, headings, dark surfaces |
| `--muted` (v2) | `#5F5A52` | Secondary text, captions |
| `--offwhite` | `#FAF7F2` | Page background |
| `--sand` | `#EFE8DC` | Cards, section backgrounds, borders |
| `--gold` | `#C9A227` | Decorative highlights only (badge fill, rank 1-3 medal). **Never text on light backgrounds.** |
| `--green` | `#4F7A4A` | Success fill, "Verified" icon; text on offwhite only |
| `--green-strong` (v2) | `#3F6A3A` | Success/Verified **text**, including on sand |
| `--danger` | `#B3261E` | Errors, destructive actions |
| `--focus` (v2) | `#1F4FD8` | Focus ring (2 px, 2 px offset) |

### Measured contrast (WCAG: 4.5:1 normal text, 3:1 large text and UI components)
| Foreground on background | Ratio | Verdict |
|---|---|---|
| `--charcoal` on `--offwhite` | 13.25 | Pass |
| `--charcoal` on `--sand` | 11.63 | Pass |
| white on `--clay` (button label) | 4.78 | Pass |
| `--clay` on `--offwhite` (as text) | **4.48** | **Fails by 0.02**, use `--clay-strong` (6.04) |
| `--clay` on `--sand` (as text) | **3.93** | **Fails**, use `--clay-strong` (5.30) |
| `--charcoal` on `--clay` | **2.96** | **Fails**, never put dark text on clay |
| `--gold` on `--offwhite` | **2.26** | **Fails**, never text; use `--charcoal` on gold (5.85) |
| `--green` on `--offwhite` | 4.66 | Pass |
| `--green` on `--sand` | **4.09** | **Fails**, use `--green-strong` (5.17) |
| white on `--green` | 4.98 | Pass |
| `--danger` on `--offwhite` / `--sand` | 6.12 / 5.37 | Pass |
| white on `--danger` | 6.54 | Pass |
| `--muted` on `--offwhite` / `--sand` | 6.40 / 5.62 | Pass |

Rules: re-run the check whenever a token changes (add a Vitest test that computes contrast for the token pairs listed in `frontend/tests/unit/contrast.test.ts`). Never convey meaning by colour alone (pair status colours with an icon or label). Dark mode is not required for MVP.

```css
:root {
  --clay: #B5573A;   --clay-strong: #9A4528;
  --charcoal: #2B2B2B; --muted: #5F5A52;
  --offwhite: #FAF7F2; --sand: #EFE8DC;
  --gold: #C9A227;
  --green: #4F7A4A;  --green-strong: #3F6A3A;
  --danger: #B3261E; --focus: #1F4FD8;
  --radius-sm: 6px; --radius-md: 10px; --radius-lg: 16px; --radius-pill: 999px;
  --shadow-card: 0 1px 2px rgb(43 43 43 / 0.06), 0 4px 12px rgb(43 43 43 / 0.05);
}
```

### Seller Studio Palette (`/seller/*`)
The authenticated Seller Studio keeps a dedicated crisp light-neutral + ink + yellow/blue workspace palette in `frontend/src/app/globals.css` so artisans can read order numbers, stock, and ETB payouts effortlessly on low-end screens:

| Token | Value | Use |
|---|---|---|
| `--seller-bg` | `#F4F4F6` | Studio canvas background |
| `--seller-surface` | `#FFFFFF` | Cards, navigation rail, mobile bottom bar |
| `--seller-ink` | `#111111` | Primary text, active nav pills, primary CTA fill |
| `--seller-muted-text` | `#5C5C60` | AA secondary text on `--seller-surface` and `--seller-bg` |
| `--seller-muted` | `#8E8E93` | Non-text icons only (never body text) |
| `--seller-border` | `#E5E5EA` | Hairline borders |
| `--seller-accent` | `#FACC15` | Status/verified highlights (always paired with `--seller-ink` text) |
| `--seller-info` / `--seller-info-text` | `#60A5FA` / `#1D4ED8` | Order/balance highlights and links |

## 2. Typography
- UI: a highly readable sans-serif (Inter or Noto Sans). Optional display face for headings (a warm serif or distinctive grotesk), used sparingly.
- Load **Noto Sans Ethiopic** now as a fallback so Amharic renders correctly later; use `font-display: swap` and subset to Latin + Ethiopic to keep payloads small.
- Scale (px / line-height): 12/16 caption, 14/20 small, **16/24 body (base)**, 18/28 lead, 20/28 h4, 24/32 h3, 30/36 h2, 36/44 h1, 48/56 display (desktop only). Fluid between breakpoints with `clamp()`.
- Allow about 30% text expansion in buttons, cards and nav (Amharic and longer English). No fixed-width labels; product titles clamp to 2 lines (`line-clamp-2`), shop names to 1.
- Numerals: tabular figures for prices and tables.

## 3. Layout, spacing and responsive grid
- 4 px spacing base (4, 8, 12, 16, 24, 32, 48, 64). Page gutters 16 px (mobile), 24 px (tablet), 32 px (desktop); max content width 1200 px.
- Breakpoints (min-width): **360** (smallest supported, no horizontal scroll), 640, 768, 1024, 1280.
- Product grid: 2 columns at 360, 3 at 768, 4 at 1024+. Cards use 4:5 (or 1:1) image crops consistently.
- Generous white space; large authentic product photography.

## 4. Components
Every list-like component ships with **loading (skeleton), empty and error** states, specified and tested.

| Component | Contents and rules |
|---|---|
| Button | Primary (clay fill, white label), secondary (outline charcoal), ghost, destructive (danger). Min height 44 px. Loading state disables and shows a spinner with `aria-busy`. |
| Product card | Image (4:5 or 1:1), title (2 lines), price "ETB 1,250", artisan name + city, rating or "Not enough reviews yet" (or "New"), wishlist heart (toggle, `aria-pressed`), "Add to cart". Sold-out and "Made to order, ready in ~N days" states. |
| Artisan card | Photo, shop name, location, craft categories, rank badge (when ranked) or "New Artisan", rating. |
| Leaderboard row | Rank number, photo, name, location, craft category, sales (exact or band), rating, "View shop". Always show period, time zone and a "How rankings work" link. **Sales and rating are visually separate** (different columns/labels). Rank 1-3 use the gold medal with the number also in text. |
| Badge | Small pill with icon + label; tooltip/popover explains the rule (keyboard accessible). Gold fill uses `--charcoal` text. |
| Forms | Visible labels (no placeholder-only), inline validation on blur and on submit, helpful errors announced via `aria-live`, loading state on submit, preserve input on failure. |
| Tables (dashboards) | Dense tables on desktop that collapse to cards on mobile (label/value pairs). |
| Status chip | Text + icon + colour for order/shipment/refund/seller status, with the same wording as the backend enums humanised. |
| Order timeline | Vertical list of `order_events` with time in Addis Ababa, actor role and note. Identical for customer, seller, admin (admins also see internal notes). |
| Filters | Sheet on mobile, sidebar on desktop; applied filters shown as removable chips; result count. |
| Toasts / banners | `aria-live`; `[CONFIRM]` and `DRAFT: owner to confirm` banners use a distinct, non-error style. |

## 5. Page inventory
| Route | Purpose | Notes |
|---|---|---|
| `/` | Hero, categories, new arrivals, Best-selling Artisans, New Artisans, maker stories | SSR + revalidate |
| `/shop` | Catalogue with search, filters, sort | Filters in sheet on mobile; URL-synced |
| `/products/[slug]` | Product detail | Gallery, sticky "Add to cart" on mobile, delivery and returns summary, reviews, maker card, JSON-LD |
| `/artisans`, `/artisans/[slug]` | Directory and shop page | Maker story first (photo, bio, specialities, location), then products |
| `/leaderboard`, `/how-rankings-work` | Rankings and transparency | Period tabs (Week/Month/All time), category + region filters |
| `/cart`, `/checkout`, `/checkout/result` | Purchase | Sticky order summary; price + delivery + total visible before pay; returns/refund summary |
| `/account/*` | Orders, order detail + timeline, addresses, wishlist, reviews, profile | |
| `/become-a-seller`, `/seller/*` | Application, shop, products, orders, payouts, enquiries, performance | Simplified 2-group rail + 5-tab mobile bar; dedicated Seller Studio palette; photo guidance on new product |
| `/admin/*` | Sellers, products, orders, refunds, enquiries, payouts, reports, categories, users, homepage, content, delivery-zones, settings, audit-log | Queues first (what needs attention today) + 5-tab mobile bar |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email` | Auth | Clear, short forms |
| `/about`, `/help`, `/policies/[slug]` | Content | `DRAFT: owner to confirm` banner while drafts |

## 6. Mobile-first and low-bandwidth behaviour
- Bottom-friendly actions; sticky "Add to cart" on product pages; sticky order summary on checkout.
- Navigation collapses to an accessible menu; search and cart always reachable (cart count updates via `aria-live`).
- Filters open in a sheet on mobile. No horizontal scroll anywhere (verify at 360 px). Tap targets ≥ 44 px with ≥ 8 px spacing.
- Assume weak connections and low-end Android devices: lazy-load images with `sizes`, first image eager, small bundles (budgets in ARCHITECTURE section 9), skeletons instead of spinners, optimistic UI only where safe (wishlist, cart quantity) and rolled back on error. Show a clear offline/retry state.
- Avoid heavy animation; respect `prefers-reduced-motion`; no autoplay video.

## 7. Photography and content
- Real product images, consistent lighting, multiple angles, close-ups of materials. Seller upload guidance on `/seller/products/new`: minimum 1000 px on the short side, square or 4:5, plain background, natural light, no watermarks, up to 8 images.
- Image delivery: serve AVIF/WebP via the storage CDN with responsive widths (320, 640, 960, 1280); store the original; always set `width`/`height` to avoid layout shift; alt text required.
- Maker stories are a feature: photo, short bio, craft specialities, location (city level, never an exact workshop address unless chosen).
- Placeholders for missing images use a neutral sand block with the category icon, never a broken image.

## 8. Trust signals
Verified artisan status, transparent delivery details, verified-buyer reviews, visible "How rankings work", clear price + delivery + total before payment, clear returns/refund summary on checkout, and the order timeline. Do not invent badges, certifications or legal claims.

## 9. Microcopy tone
Warm, plain, respectful. Prices as "ETB 1,250". Dates in the Africa/Addis_Ababa zone ("25 Nov 2026, 3:10 PM EAT"). Ranking labels: "Best-selling Artisans", "Seller Performance" (never "5-star quality"). Errors say what happened and what to do next. All strings go through `t()` with keys, never concatenated sentences (word order differs in Amharic).

## 10. Accessibility (WCAG 2.2 AA target)
- Semantic HTML landmarks; everything keyboard-operable; visible 2 px focus ring (`--focus`) on every interactive element; skip-to-content link.
- Alt text on images; decorative images `alt=""`; icons have accessible names or are `aria-hidden`.
- `aria-live` for cart/status updates; form errors announced and linked with `aria-describedby`; focus moves to the first error on submit.
- Minimum target size 44 px; text can scale to 200% without loss; reduced motion respected.
- Automated checks: `eslint-plugin-jsx-a11y`, `axe` in Playwright on every key page at 360 px and 1280 px; manual screen-reader pass (TalkBack on Android) in Phase 7.

## 11. Internationalisation readiness
`t()` everywhere, ICU-style plurals, no text in images, logical CSS properties where cheap, date/number formatting through `lib/dates.ts` and `lib/money.ts`. Plan for Amharic: test layouts with a pseudo-locale that expands strings ~30% and includes Ethiopic characters.
