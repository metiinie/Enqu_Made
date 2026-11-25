/**
 * Minimal i18n helper (English at MVP, structured for Amharic expansion later).
 */

const enMessages = {
  "brand.name": "Enku Made",
  "brand.tagline": "Ethiopian Handmade Marketplace",
  "nav.skipToContent": "Skip to main content",
  "nav.shop": "Shop",
  "nav.artisans": "Artisans",
  "nav.leaderboard": "Best-selling Artisans",
  "nav.becomeSeller": "Become a Seller",
  "nav.account": "Account",
  "nav.cart": "Cart",
  "nav.menuOpen": "Open navigation menu",
  "nav.menuClose": "Close navigation menu",
  "search.placeholder": "Search handmade crafts, textiles, pottery...",
  "search.submit": "Search",
  "home.heroEyebrow": "Authentic Ethiopian Craftsmanship",
  "home.heroTitle": "Discover meaningful handmade products straight from Ethiopian artisans.",
  "home.heroSubtitle":
    "Meet the makers behind every weave, basket, and vessel. Transparent ETB pricing, verified buyer reviews, and a fair sales leaderboard.",
  "home.exploreShop": "Explore the marketplace",
  "home.howRankingsWork": "How rankings work",
  "home.categoriesTitle": "Explore craft categories",
  "home.categoriesNote": "Curated Ethiopian crafts ready for discovery.",
  "home.trustTitle": "Built for buyer and artisan trust",
  "home.trustVerifiedTitle": "Verified Ethiopian artisans",
  "home.trustVerifiedBody":
    "Every seller shop is reviewed before publishing so you know who crafted your order.",
  "home.trustReviewsTitle": "Verified-buyer reviews only",
  "home.trustReviewsBody":
    "Reviews come strictly from delivered orders and are kept separate from sales rankings.",
  "home.trustTransparentTitle": "Transparent ETB checkout",
  "home.trustTransparentBody":
    "Item price, delivery fee, and totals are confirmed on the server before payment.",
  "category.textiles": "Clothing & Textiles",
  "category.baskets": "Baskets",
  "category.pottery": "Pottery",
  "category.jewellery": "Jewellery",
  "category.leather": "Leather Goods",
  "category.paintings": "Paintings",
  "footer.about": "About",
  "footer.help": "Help & FAQ",
  "footer.howRankingsWork": "How rankings work",
  "footer.terms": "Terms of use",
  "footer.privacy": "Privacy notice",
  "footer.returns": "Returns & refunds",
  "footer.delivery": "Delivery policy",
  "footer.sellerTerms": "Seller terms",
  "footer.reviewRules": "Review rules",
  "footer.copyright": "© {year} Enku Made. Prices in ETB · Time zone: Africa/Addis_Ababa (EAT).",
} as const;

export type MessageKey = keyof typeof enMessages;

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template: string = enMessages[key];
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (_match, token: string) => {
    const value = params[token];
    return value === undefined ? `{${token}}` : String(value);
  });
}
