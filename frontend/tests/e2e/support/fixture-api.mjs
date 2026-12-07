import http from "node:http";

const svgThumb = (label, bg, accent) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750" viewBox="0 0 600 750"><rect width="600" height="750" fill="${bg}"/><circle cx="300" cy="310" r="145" fill="${accent}" opacity="0.22"/><rect x="200" y="210" width="200" height="230" rx="80" fill="${accent}" opacity="0.85"/><rect x="265" y="135" width="70" height="90" rx="22" fill="${accent}"/><text x="300" y="610" font-family="sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#1E1C1A">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const NOW_ISO = "2026-12-04T15:30:00.000Z";

const CATEGORIES = [
  {
    id: "cat-pottery",
    name: "Pottery",
    slug: "pottery",
    parentId: null,
    position: 1,
    isActive: true,
    createdAt: NOW_ISO,
  },
  {
    id: "cat-textiles",
    name: "Clothing & Textiles",
    slug: "clothing-and-textiles",
    parentId: null,
    position: 2,
    isActive: true,
    createdAt: NOW_ISO,
  },
  {
    id: "cat-baskets",
    name: "Baskets",
    slug: "baskets",
    parentId: null,
    position: 3,
    isActive: true,
    createdAt: NOW_ISO,
  },
];

const JEBENA_IMAGES = [
  {
    id: "img-1",
    url: svgThumb("Addis Jebena — Front", "#EFE8DC", "#9A4528"),
    alt: "Hand-fired Addis terracotta jebena coffee pot front view",
    position: 0,
  },
  {
    id: "img-2",
    url: svgThumb("Addis Jebena — Spout", "#FAF7F2", "#2E6F40"),
    alt: "Close-up of clay spout and neck weaving",
    position: 1,
  },
  {
    id: "img-3",
    url: svgThumb("Addis Jebena — Base", "#DFD4C3", "#B7791F"),
    alt: "Woven straw coaster ring and kiln stamp base",
    position: 2,
  },
];

const PRODUCTS = [
  {
    id: "prod-1",
    title: "Addis Terracotta Jebena",
    slug: "addis-terracotta-jebena",
    priceMinor: 145000,
    currency: "ETB",
    stock: 4,
    leadTimeDays: null,
    categoryId: "cat-pottery",
    categoryName: "Pottery",
    categorySlug: "pottery",
    sellerId: "seller-1",
    sellerShopName: "Tigist Pottery Studio",
    sellerSlug: "tigist-pottery",
    sellerCity: "Addis Ababa",
    primaryImageUrl: JEBENA_IMAGES[0].url,
    primaryImageAlt: JEBENA_IMAGES[0].alt,
    ratingAvg: 4.9,
    ratingCount: 18,
    publishedAt: NOW_ISO,
    description:
      "Hand-thrown Ethiopian black-and-red clay coffee pot fired over eucalyptus embers in Merkato.",
    materials: "Fired Ethiopian terracotta clay, natural ash polish",
    dimensions: "34 cm height x 16 cm diameter",
    attributes: null,
    images: JEBENA_IMAGES,
    deliveryMode: "SELLER",
    serviceCities: ["Addis Ababa", "Adama", "Bishoftu"],
  },
  {
    id: "prod-2",
    title: "Handwoven Dorze Netela",
    slug: "handwoven-dorze-netela",
    priceMinor: 185000,
    currency: "ETB",
    stock: 9,
    leadTimeDays: 3,
    categoryId: "cat-textiles",
    categoryName: "Clothing & Textiles",
    categorySlug: "clothing-and-textiles",
    sellerId: "seller-1",
    sellerShopName: "Tigist Pottery Studio",
    sellerSlug: "tigist-pottery",
    sellerCity: "Addis Ababa",
    primaryImageUrl: svgThumb("Handwoven Netela", "#FAF7F2", "#2E6F40"),
    primaryImageAlt: "Handwoven Dorze Netela cotton shawl",
    ratingAvg: 4.8,
    ratingCount: 11,
    publishedAt: NOW_ISO,
    description: "Hand-spun Ethiopian highland cotton shawl with traditional tibeb border.",
    materials: "100% highland hand-spun cotton",
    dimensions: "260 cm x 145 cm",
    attributes: null,
    images: [
      {
        id: "img-netela-1",
        url: svgThumb("Handwoven Netela", "#FAF7F2", "#2E6F40"),
        alt: "Handwoven Dorze Netela cotton shawl",
        position: 0,
      },
    ],
    deliveryMode: "PLATFORM",
    serviceCities: ["Addis Ababa", "Hawassa"],
  },
  {
    id: "prod-3",
    title: "Lalibela Coiled Mesob Basket",
    slug: "lalibela-coiled-mesob-basket",
    priceMinor: 230000,
    currency: "ETB",
    stock: 0,
    leadTimeDays: null,
    categoryId: "cat-baskets",
    categoryName: "Baskets",
    categorySlug: "baskets",
    sellerId: "seller-1",
    sellerShopName: "Tigist Pottery Studio",
    sellerSlug: "tigist-pottery",
    sellerCity: "Addis Ababa",
    primaryImageUrl: svgThumb("Coiled Mesob", "#EFE8DC", "#B7791F"),
    primaryImageAlt: "Coiled Ethiopian grass basket",
    ratingAvg: null,
    ratingCount: 0,
    publishedAt: NOW_ISO,
    description: "Intricately woven highland grass basket with natural earth dyes.",
    materials: "Natural teff straw & dyed palm grass",
    dimensions: "42 cm diameter x 28 cm height",
    attributes: null,
    images: [
      {
        id: "img-mesob-1",
        url: svgThumb("Coiled Mesob", "#EFE8DC", "#B7791F"),
        alt: "Coiled Ethiopian grass basket",
        position: 0,
      },
    ],
    deliveryMode: "SELLER",
    serviceCities: ["Addis Ababa"],
  },
];

const ARTISANS = [
  {
    id: "seller-1",
    shopName: "Tigist Pottery Studio",
    slug: "tigist-pottery",
    bio: "Third-generation ceramic and highland textile studio in Addis Ababa.",
    city: "Addis Ababa",
    region: "Addis Ababa",
    profileImageUrl: svgThumb("Tigist Studio", "#EFE8DC", "#9A4528"),
    coverImageUrl: null,
    approvedAt: NOW_ISO,
    verifiedAt: NOW_ISO,
    isNewArtisan: false,
    rank: 1,
    completedSalesCount: 48,
    ratingAvg: 4.9,
    ratingCount: 29,
    badges: ["TOP_SELLER", "TRUSTED_SELLER"],
    categories: CATEGORIES,
  },
];

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const map = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.enku_session;
  if (!token) return null;
  if (token === "admin-e2e") {
    return {
      id: "u-admin-1",
      name: "Selam Admin",
      email: "admin@enkumade.test",
      phone: "+251911000001",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: true,
      sellerStatus: null,
      sellerSlug: null,
      createdAt: NOW_ISO,
    };
  }
  if (token === "seller-e2e") {
    return {
      id: "u-seller-1",
      name: "Tigist Bekele",
      email: "tigist@enkumade.test",
      phone: "+251911000002",
      role: "SELLER",
      status: "ACTIVE",
      emailVerified: true,
      sellerStatus: "APPROVED",
      sellerSlug: "tigist-pottery",
      createdAt: NOW_ISO,
    };
  }
  if (token === "buyer-e2e") {
    return {
      id: "u-buyer-1",
      name: "Dawit Tesfaye",
      email: "dawit@enkumade.test",
      phone: "+251911000003",
      role: "CUSTOMER",
      status: "ACTIVE",
      emailVerified: true,
      sellerStatus: null,
      sellerSlug: null,
      createdAt: NOW_ISO,
    };
  }
  return null;
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

export function createFixtureApiServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const path = url.pathname;
    const method = (req.method || "GET").toUpperCase();
    const user = getSessionUser(req);

    if (path === "/api/v1/health") {
      return sendJson(res, 200, { status: "ok" });
    }

    if (path === "/api/v1/auth/csrf") {
      res.setHeader("Set-Cookie", "enku_csrf=e2e-csrf-token; Path=/; SameSite=Lax");
      return sendJson(res, 200, { csrfToken: "e2e-csrf-token" });
    }

    if (path === "/api/v1/auth/me") {
      if (!user) {
        return sendJson(res, 401, {
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      }
      return sendJson(res, 200, user);
    }

    if (path === "/api/v1/homepage") {
      return sendJson(res, 200, {
        banners: [],
        categories: CATEGORIES,
        featuredProducts: PRODUCTS,
        newArrivals: PRODUCTS,
        featuredArtisans: ARTISANS,
        newArtisans: ARTISANS,
        bestSellingArtisans: [
          {
            rank: 1,
            sellerId: "seller-1",
            shopName: "Tigist Pottery Studio",
            slug: "tigist-pottery",
            city: "Addis Ababa",
            profileImageUrl: ARTISANS[0].profileImageUrl,
            completedOrders: 48,
            exactNetSalesMinor: 8420000,
            netSalesMinor: 8420000,
            salesBandLabel: "84k ETB+",
            ratingAvg: 4.9,
            ratingCount: 29,
            badges: ["TOP_SELLER"],
            categories: CATEGORIES.slice(0, 2),
          },
        ],
      });
    }

    if (path === "/api/v1/categories") {
      return sendJson(res, 200, CATEGORIES);
    }

    if (path === "/api/v1/catalogue/locations") {
      return sendJson(res, 200, ["Addis Ababa", "Hawassa", "Adama"]);
    }

    if (path === "/api/v1/leaderboard/new-artisans") {
      return sendJson(res, 200, ARTISANS);
    }

    if (path === "/api/v1/seller/reviews") {
      return sendJson(res, 200, []);
    }

    if (path === "/api/v1/seller/payouts") {
      return sendJson(res, 200, []);
    }

    if (path === "/api/v1/seller/payout-method") {
      return sendJson(res, 200, {
        configured: true,
        method: "BANK_TRANSFER",
        bankOrProvider: "Commercial Bank of Ethiopia",
        accountName: "Tigist Bekele",
        maskedAccountNumber: "****1234",
        accounts: [
          {
            id: "acct-1",
            label: "Main Studio CBE",
            method: "BANK_TRANSFER",
            bankOrProvider: "Commercial Bank of Ethiopia",
            accountName: "Tigist Bekele",
            maskedAccountNumber: "****1234",
            isDefault: true,
            createdAt: NOW_ISO,
          },
        ],
      });
    }

    if (path === "/api/v1/seller/payout-accounts" && method === "GET") {
      return sendJson(res, 200, [
        {
          id: "acct-1",
          label: "Main Studio CBE",
          method: "BANK_TRANSFER",
          bankOrProvider: "Commercial Bank of Ethiopia",
          accountName: "Tigist Bekele",
          maskedAccountNumber: "****1234",
          isDefault: true,
          createdAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/seller/payout-accounts" && method === "POST") {
      const body = await readBody(req);
      const num = String(body.accountNumber || "0000");
      return sendJson(res, 201, {
        id: "acct-2",
        label: body.label || null,
        method: body.method || "TELEBIRR",
        bankOrProvider: body.bankOrProvider || "Telebirr",
        accountName: body.accountName || "Tigist Bekele",
        maskedAccountNumber: `****${num.slice(-4)}`,
        isDefault: Boolean(body.isDefault),
        createdAt: NOW_ISO,
      });
    }

    if (path === "/api/v1/account/wishlist") {
      return sendJson(res, 200, []);
    }

    if (path.startsWith("/api/v1/content/")) {
      const slug = path.replace("/api/v1/content/", "");
      return sendJson(res, 200, {
        slug,
        title: slug === "about" ? "About Enku Made" : "Help & Support",
        bodyMarkdown: "Verified Ethiopian handmade marketplace information.",
        status: "PUBLISHED",
        isDraft: false,
        updatedAt: NOW_ISO,
      });
    }

    if (path === "/api/v1/products") {
      const catSlug = url.searchParams.get("category");
      const items = catSlug ? PRODUCTS.filter((p) => p.categorySlug === catSlug) : PRODUCTS;
      return sendJson(res, 200, { items, total: items.length, limit: 24, offset: 0 });
    }

    if (path.startsWith("/api/v1/products/") && path.endsWith("/reviews")) {
      return sendJson(res, 200, {
        ratingAvg: 4.9,
        ratingCount: 18,
        items: [
          {
            id: "rev-1",
            orderItemId: "oi-1",
            productId: "prod-1",
            productTitle: "Addis Terracotta Jebena",
            productSlug: "addis-terracotta-jebena",
            sellerId: "seller-1",
            sellerShopName: "Tigist Pottery Studio",
            authorName: "Blen T.",
            productStars: 5,
            sellerStars: 5,
            body: "Beautiful finish and holds heat cleanly for buna ceremonies.",
            sellerResponse: "Thank you for supporting Addis crafts!",
            sellerRespondedAt: NOW_ISO,
            createdAt: NOW_ISO,
            updatedAt: NOW_ISO,
          },
        ],
      });
    }

    if (path.startsWith("/api/v1/products/")) {
      const slug = decodeURIComponent(path.replace("/api/v1/products/", ""));
      const found = PRODUCTS.find((p) => p.slug === slug) || PRODUCTS[0];
      return sendJson(res, 200, found);
    }

    if (path === "/api/v1/artisans") {
      return sendJson(res, 200, ARTISANS);
    }

    if (path.startsWith("/api/v1/artisans/")) {
      return sendJson(res, 200, { ...ARTISANS[0], products: PRODUCTS });
    }

    if (path === "/api/v1/leaderboard") {
      return sendJson(res, 200, {
        period: url.searchParams.get("period") || "WEEK",
        timezone: "Africa/Addis_Ababa",
        periodStartEat: "2026-11-30T00:00:00+03:00",
        periodEndEat: "2026-12-06T23:59:59+03:00",
        generatedAt: NOW_ISO,
        entries: [
          {
            rank: 1,
            sellerId: "seller-1",
            shopName: "Tigist Pottery Studio",
            slug: "tigist-pottery",
            city: "Addis Ababa",
            profileImageUrl: ARTISANS[0].profileImageUrl,
            completedOrders: 48,
            exactNetSalesMinor: 8420000,
            netSalesMinor: 8420000,
            salesBandLabel: "84k ETB+",
            ratingAvg: 4.9,
            ratingCount: 29,
            badges: ["TOP_SELLER"],
            categories: CATEGORIES.slice(0, 2),
          },
        ],
      });
    }

    if (path.startsWith("/api/v1/policies/")) {
      const slug = path.replace("/api/v1/policies/", "");
      return sendJson(res, 200, {
        slug,
        title: slug === "returns" ? "Returns & Refunds Policy" : "Enku Made Policy",
        bodyMarkdown: "DRAFT: owner to confirm.",
        status: "PUBLISHED",
        isDraft: false,
        updatedAt: NOW_ISO,
      });
    }

    // Seller endpoints
    if (path === "/api/v1/seller/shop") {
      if (!user) return sendJson(res, 401, { error: { code: "UNAUTHORIZED", message: "Auth" } });
      return sendJson(res, 200, {
        id: "seller-1",
        userId: user.id,
        shopName: "Tigist Pottery Studio",
        slug: "tigist-pottery",
        bio: "Handmade ceramics and woven textiles from Addis Ababa.",
        city: "Addis Ababa",
        region: "Addis Ababa",
        profileImageUrl: ARTISANS[0].profileImageUrl,
        coverImageUrl: null,
        contactPreference: "phone",
        status: "APPROVED",
        statusReason: null,
        appliedAt: NOW_ISO,
        approvedAt: NOW_ISO,
        verifiedAt: NOW_ISO,
        categories: CATEGORIES,
        documentCount: 2,
      });
    }

    if (path === "/api/v1/seller/dashboard") {
      return sendJson(res, 200, {
        grossDeliveredSalesMinor: 5200000,
        refundedDeliveredMinor: 250000,
        netDeliveredSalesMinor: 4950000,
        platformFeesMinor: 495000,
        estimatedNetEarningsMinor: 4455000,
        paidPayoutsMinor: 3000000,
        pendingPayoutsMinor: 455000,
        availableBalanceMinor: 1000000,
        completedOrdersCount: 31,
        pendingItemsCount: 4,
        openEnquiriesCount: 2,
        lowStockProducts: [
          {
            id: "prod-1",
            title: "Addis Terracotta Jebena",
            slug: "addis-terracotta-jebena",
            stock: 2,
            status: "PUBLISHED",
          },
          {
            id: "prod-3",
            title: "Lalibela Coiled Mesob Basket",
            slug: "lalibela-coiled-mesob-basket",
            stock: 0,
            status: "PUBLISHED",
          },
        ],
      });
    }

    if (path === "/api/v1/seller/performance") {
      return sendJson(res, 200, {
        timezone: "Africa/Addis_Ababa",
        minCountToShowRating: 3,
        scoreEnabled: true,
        badges: [{ type: "TOP_SELLER", scope: "all", awardedAt: NOW_ISO }],
        periods: [
          {
            period: "WEEK",
            periodStartEat: "2026-11-30T00:00:00+03:00",
            periodEndEat: "2026-12-06T23:59:59+03:00",
            rank: 1,
            netSalesMinor: 1450000,
            salesBandLabel: "14k+",
            completedOrders: 9,
            acceptedOrders: 9,
            fulfilledOrders: 9,
            fulfilmentRatePct: 100,
            ratingAvg: 4.9,
            ratingCount: 18,
            scoreEnabled: true,
            score: 96,
            scoreBreakdown: null,
          },
          {
            period: "MONTH",
            periodStartEat: "2026-12-01T00:00:00+03:00",
            periodEndEat: "2026-12-31T23:59:59+03:00",
            rank: 2,
            netSalesMinor: 2800000,
            salesBandLabel: "28k+",
            completedOrders: 18,
            acceptedOrders: 19,
            fulfilledOrders: 18,
            fulfilmentRatePct: 95,
            ratingAvg: 4.9,
            ratingCount: 24,
            scoreEnabled: true,
            score: 93,
            scoreBreakdown: null,
          },
          {
            period: "ALL_TIME",
            periodStartEat: "2026-01-01T00:00:00+03:00",
            periodEndEat: null,
            rank: 1,
            netSalesMinor: 4950000,
            salesBandLabel: "49k+",
            completedOrders: 31,
            acceptedOrders: 32,
            fulfilledOrders: 31,
            fulfilmentRatePct: 97,
            ratingAvg: 4.9,
            ratingCount: 29,
            scoreEnabled: true,
            score: 95,
            scoreBreakdown: null,
          },
        ],
      });
    }

    if (path === "/api/v1/seller/orders") {
      return sendJson(res, 200, [
        {
          orderId: "ord-1",
          orderNumber: "EM-2026-1042",
          orderStatus: "PAID",
          paymentStatus: "SUCCESS",
          sellerItemCount: 2,
          sellerGrossMinor: 290000,
          sellerRefundedMinor: 0,
          sellerFeeMinor: 29000,
          sellerNetMinor: 261000,
          shipmentStatus: "PREPARING",
          placedAt: NOW_ISO,
        },
      ]);
    }

    if (path.startsWith("/api/v1/seller/orders/")) {
      const orderId = path.replace("/api/v1/seller/orders/", "").split("/")[0];
      return sendJson(res, 200, {
        orderId,
        orderNumber: orderId === "ord-2" ? "EM-2026-1099" : "EM-2026-1042",
        orderStatus: orderId === "ord-2" ? "COMPLETED" : "PAID",
        paymentStatus: "SUCCESS",
        sellerGrossMinor: 290000,
        sellerRefundedMinor: 0,
        sellerFeeMinor: 29000,
        sellerNetMinor: 261000,
        shippingAddress: {
          fullName: "Dawit Tesfaye",
          phone: "+251911000003",
          city: "Addis Ababa",
          subCity: "Bole",
          line1: "Bole Medhanialem St 14",
        },
        customerNote: "Please wrap carefully for gifting.",
        placedAt: NOW_ISO,
        items: [
          {
            id: "item-1",
            productId: "prod-1",
            titleSnapshot: "Addis Terracotta Jebena",
            unitPriceMinor: 145000,
            quantity: 2,
            lineTotalMinor: 290000,
            platformFeeMinor: 29000,
            refundedMinor: 0,
            status: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
          },
        ],
        shipment: {
          id: "ship-1",
          sellerId: "seller-1",
          method: "SELLER",
          status: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
          trackingRef: "ETH-ADDIS-402",
          events: [
            {
              id: "ev-1",
              status: "PAID",
              note: "Payment verified server-side",
              createdAt: NOW_ISO,
            },
            {
              id: "ev-2",
              status: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
              note: "Packed by studio",
              createdAt: NOW_ISO,
            },
          ],
        },
        events: [
          {
            id: "oev-1",
            type: "PAYMENT_CONFIRMED",
            fromStatus: "PENDING_PAYMENT",
            toStatus: "PAID",
            actorId: null,
            actorRole: "SYSTEM",
            note: "Payment verified server-side",
            createdAt: NOW_ISO,
          },
          {
            id: "oev-2",
            type: "SHIPMENT_STATUS_UPDATED",
            fromStatus: "ACCEPTED",
            toStatus: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
            actorId: "u-seller-1",
            actorRole: "SELLER",
            note: "Packed by studio",
            createdAt: NOW_ISO,
          },
        ],
      });
    }

    if (path === "/api/v1/seller/products") {
      return sendJson(
        res,
        200,
        PRODUCTS.map((p, idx) => ({
          id: p.id,
          sellerId: p.sellerId,
          categoryId: p.categoryId,
          categoryName: p.categoryName,
          title: p.title,
          slug: p.slug,
          description: p.description,
          materials: p.materials,
          dimensions: p.dimensions,
          attributes: null,
          priceMinor: p.priceMinor,
          currency: "ETB",
          stock: p.stock,
          leadTimeDays: p.leadTimeDays,
          status: idx === 1 ? "DRAFT" : "PUBLISHED",
          statusReason: null,
          publishedAt: p.publishedAt,
          createdAt: NOW_ISO,
          updatedAt: NOW_ISO,
          images: p.images,
        }))
      );
    }

    // Admin endpoints
    if (path === "/api/v1/admin/overview") {
      return sendJson(res, 200, {
        totalUsers: 412,
        totalCategories: 8,
        activeCategories: 6,
        unconfirmedSettingsCount: 1,
        commissionConfigured: false,
        pendingSellersCount: 3,
        pendingRefundsCount: 2,
        pendingManualRefundsCount: 1,
        staleUnacceptedShipmentsCount: 0,
      });
    }

    if (path === "/api/v1/admin/reports") {
      return sendJson(res, 200, {
        grossPaidMerchandiseMinor: 12450000,
        deliveryFeesCollectedMinor: 680000,
        processedRefundsMinor: 420000,
        netDeliveredMerchandiseMinor: 11200000,
        platformFeesEarnedMinor: 1120000,
        payoutsPaidMinor: 7800000,
        ordersByStatus: {
          COMPLETED: 64,
          PAID: 18,
          PENDING_PAYMENT: 7,
          CANCELLED: 4,
        },
        approvedSellersCount: 24,
        publishedProductsCount: 118,
        topCategories: [
          {
            categoryId: "cat-pottery",
            categoryName: "Pottery",
            netSalesMinor: 4950000,
            deliveredUnits: 42,
          },
          {
            categoryId: "cat-textiles",
            categoryName: "Clothing & Textiles",
            netSalesMinor: 4100000,
            deliveredUnits: 29,
          },
          {
            categoryId: "cat-baskets",
            categoryName: "Baskets",
            netSalesMinor: 2150000,
            deliveredUnits: 15,
          },
        ],
      });
    }

    if (path === "/api/v1/admin/reports/anomalies") {
      return sendJson(res, 200, {
        generatedAt: NOW_ISO,
        items: [
          {
            kind: "SHARED_BUYER_PHONE",
            sellerId: "seller-2",
            shopName: "Axum Loom Workshop",
            detail: "2 delivered orders shared the same buyer phone this week",
          },
        ],
      });
    }

    if (path === "/api/v1/admin/payouts") {
      return sendJson(res, 200, [
        {
          id: "pay-out-1",
          sellerId: "seller-1",
          sellerShopName: "Tigist Pottery Studio",
          amountMinor: 261000,
          method: "CBE Bank Transfer",
          reference: "CBE-TX-44210",
          status: "PAID",
          periodStart: null,
          periodEnd: null,
          createdById: "u-admin-1",
          paidAt: NOW_ISO,
          createdAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/admin/enquiries") {
      const statusParam = url.searchParams.get("status") || "";
      const allEnquiries = [
        {
          id: "enq-1",
          sellerId: "seller-1",
          sellerShopName: "Tigist Pottery Studio",
          sellerSlug: "tigist-pottery",
          productId: "prod-1",
          productTitle: "Addis Terracotta Jebena",
          name: "Dawit Tesfaye",
          email: "dawit@enkumade.test",
          message: "Can this jebena be used directly over a charcoal brazier?",
          reply: "Yes, every vessel is kiln-fired and seasoned for charcoal buna.",
          status: "ANSWERED",
          createdAt: NOW_ISO,
        },
        {
          id: "enq-2",
          sellerId: "seller-2",
          sellerShopName: "Lalibela Basketry Collective",
          sellerSlug: "lalibela-basketry",
          productId: null,
          productTitle: null,
          name: "Abeba Mekonnen",
          email: "abeba@enkumade.test",
          message: "Do you weave custom wedding mesob sizes?",
          reply: null,
          status: "OPEN",
          createdAt: NOW_ISO,
        },
      ];
      const filtered = statusParam
        ? allEnquiries.filter((e) => e.status === statusParam)
        : allEnquiries;
      return sendJson(res, 200, {
        items: filtered,
        total: filtered.length,
        limit: 100,
        offset: 0,
        page: 1,
        pageSize: 100,
      });
    }

    if (path === "/api/v1/admin/sellers") {
      const statusParam = url.searchParams.get("status") || "";
      const qParam = (url.searchParams.get("q") || "").trim().toLowerCase();
      const allSellers = [
        {
          id: "seller-1",
          userId: "u-seller-1",
          applicantName: "Tigist Bekele",
          applicantEmail: "tigist@enkumade.test",
          shopName: "Tigist Pottery Studio",
          slug: "tigist-pottery",
          bio: "Third-generation ceramic and highland textile studio in Addis Ababa.",
          city: "Addis Ababa",
          region: "Addis Ababa",
          contactPreference: "+251911000002",
          status: "APPROVED",
          statusReason: null,
          appliedAt: NOW_ISO,
          approvedAt: NOW_ISO,
          verifiedAt: NOW_ISO,
          categories: CATEGORIES.slice(0, 2),
          documents: [
            {
              id: "doc-1",
              kind: "ID",
              signedUrl: "https://example.test/doc-1",
              createdAt: NOW_ISO,
            },
          ],
        },
        {
          id: "seller-2",
          userId: "u-seller-2",
          applicantName: "Dawit Abebe",
          applicantEmail: "dawit.loom@enkumade.test",
          shopName: "Lalibela Basketry Collective",
          slug: "lalibela-basketry",
          bio: "Natural highland grass baskets woven with plant dyes in Lalibela.",
          city: "Lalibela",
          region: "Amhara",
          contactPreference: "email",
          status: "PENDING",
          statusReason: null,
          appliedAt: NOW_ISO,
          approvedAt: null,
          verifiedAt: null,
          categories: [CATEGORIES[2]],
          documents: [
            {
              id: "doc-2",
              kind: "BUSINESS_LICENSE",
              signedUrl: "https://example.test/doc-2",
              createdAt: NOW_ISO,
            },
          ],
        },
      ];
      const filtered = allSellers.filter((s) => {
        if (statusParam && s.status !== statusParam) return false;
        if (
          qParam &&
          !`${s.shopName} ${s.applicantName} ${s.applicantEmail} ${s.city}`
            .toLowerCase()
            .includes(qParam)
        ) {
          return false;
        }
        return true;
      });
      return sendJson(res, 200, {
        items: filtered,
        total: filtered.length,
        limit: 100,
        offset: 0,
      });
    }

    if (path === "/api/v1/admin/orders") {
      const statusParam = url.searchParams.get("status") || "";
      const qParam = (url.searchParams.get("q") || "").trim().toLowerCase();
      const allOrders = [
        {
          id: "ord-1",
          orderNumber: "EM-2026-1042",
          customerId: "u-buyer-1",
          customerName: "Dawit Tesfaye",
          customerEmail: "dawit@enkumade.test",
          status: "PAID",
          paymentStatus: "SUCCESS",
          subtotalMinor: 290000,
          deliveryFeeMinor: 12000,
          totalMinor: 302000,
          refundedMinor: 0,
          itemCount: 2,
          placedAt: NOW_ISO,
        },
        {
          id: "ord-2",
          orderNumber: "EM-2026-1099",
          customerId: "u-buyer-1",
          customerName: "Abeba Mekonnen",
          customerEmail: "abeba@enkumade.test",
          status: "COMPLETED",
          paymentStatus: "SUCCESS",
          subtotalMinor: 185000,
          deliveryFeeMinor: 12000,
          totalMinor: 197000,
          refundedMinor: 0,
          itemCount: 1,
          placedAt: NOW_ISO,
        },
      ];
      const filtered = allOrders.filter((o) => {
        if (statusParam && o.status !== statusParam) return false;
        if (
          qParam &&
          !`${o.orderNumber} ${o.customerName} ${o.customerEmail}`
            .toLowerCase()
            .includes(qParam)
        ) {
          return false;
        }
        return true;
      });
      return sendJson(res, 200, {
        items: filtered,
        total: filtered.length,
        limit: 100,
        offset: 0,
      });
    }

    if (path.startsWith("/api/v1/admin/orders/")) {
      const orderId = path.replace("/api/v1/admin/orders/", "").split("/")[0];
      return sendJson(res, 200, {
        id: orderId,
        orderNumber: orderId === "ord-2" ? "EM-2026-1099" : "EM-2026-1042",
        customerId: "u-buyer-1",
        customerName: orderId === "ord-2" ? "Abeba Mekonnen" : "Dawit Tesfaye",
        customerEmail: orderId === "ord-2" ? "abeba@enkumade.test" : "dawit@enkumade.test",
        status: orderId === "ord-2" ? "COMPLETED" : "PAID",
        paymentStatus: "SUCCESS",
        subtotalMinor: 290000,
        deliveryFeeMinor: 12000,
        discountMinor: 0,
        totalMinor: 302000,
        currency: "ETB",
        shippingAddress: {
          fullName: "Dawit Tesfaye",
          phone: "+251911000003",
          city: "Addis Ababa",
          subCity: "Bole",
          line1: "Bole Medhanialem St 14",
          zoneName: "Addis Ababa Metro",
        },
        customerNote: "Please wrap carefully for gifting.",
        placedAt: NOW_ISO,
        items: [
          {
            id: "item-1",
            productId: "prod-1",
            sellerId: "seller-1",
            sellerShopName: "Tigist Pottery Studio",
            titleSnapshot: "Addis Terracotta Jebena",
            unitPriceMinor: 145000,
            quantity: 2,
            lineTotalMinor: 290000,
            platformFeeMinor: 29000,
            refundedMinor: 0,
            status: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
            rankExcludedAt: null,
          },
        ],
        shipments: [
          {
            id: "ship-1",
            sellerId: "seller-1",
            method: "SELLER",
            status: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
            trackingRef: "ETH-ADDIS-402",
            events: [
              {
                id: "ev-1",
                status: "PAID",
                note: "Payment verified server-side",
                createdAt: NOW_ISO,
              },
              {
                id: "ev-2",
                status: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
                note: "Packed by studio",
                createdAt: NOW_ISO,
              },
            ],
          },
        ],
        events: [
          {
            id: "oev-1",
            type: "PAYMENT_CONFIRMED",
            fromStatus: "PENDING_PAYMENT",
            toStatus: "PAID",
            actorId: null,
            actorRole: "SYSTEM",
            note: "Payment verified server-side",
            createdAt: NOW_ISO,
          },
          {
            id: "oev-2",
            type: "SHIPMENT_STATUS_UPDATED",
            fromStatus: "ACCEPTED",
            toStatus: orderId === "ord-2" ? "DELIVERED" : "PREPARING",
            actorId: "u-seller-1",
            actorRole: "SELLER",
            note: "Packed by studio",
            createdAt: NOW_ISO,
          },
        ],
        refunds: [],
      });
    }

    if (path === "/api/v1/admin/products") {
      const statusParam = url.searchParams.get("status") || "";
      const qParam = (url.searchParams.get("q") || "").trim().toLowerCase();
      const allAdminProducts = PRODUCTS.map((p, idx) => ({
        id: p.id,
        sellerId: p.sellerId,
        sellerShopName: p.sellerShopName,
        sellerSlug: p.sellerSlug,
        sellerStatus: "APPROVED",
        categoryId: p.categoryId,
        categoryName: p.categoryName,
        title: p.title,
        slug: p.slug,
        description: p.description,
        materials: p.materials,
        dimensions: p.dimensions,
        attributes: null,
        priceMinor: p.priceMinor,
        currency: "ETB",
        stock: p.stock,
        leadTimeDays: p.leadTimeDays,
        status: idx === 1 ? "PENDING_REVIEW" : "PUBLISHED",
        statusReason: null,
        publishedAt: p.publishedAt,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
        images: p.images,
      }));
      const filtered = allAdminProducts.filter((p) => {
        if (statusParam && p.status !== statusParam) return false;
        if (
          qParam &&
          !`${p.title} ${p.sellerShopName} ${p.categoryName}`.toLowerCase().includes(qParam)
        ) {
          return false;
        }
        return true;
      });
      return sendJson(res, 200, {
        items: filtered,
        total: filtered.length,
        limit: 100,
        offset: 0,
      });
    }

    if (path === "/api/v1/admin/refunds") {
      const statusParam = url.searchParams.get("status") || "";
      const allRefunds = [
        {
          id: "ref-1",
          orderId: "ord-1",
          orderNumber: "EM-2026-1042",
          orderItemId: "item-1",
          itemTitle: "Addis Terracotta Jebena",
          paymentId: "pay-1",
          amountMinor: 145000,
          reason: "Spout chipped during local courier transit.",
          status: "REQUESTED",
          decidedById: null,
          createdAt: NOW_ISO,
          processedAt: null,
        },
        {
          id: "ref-2",
          orderId: "ord-2",
          orderNumber: "EM-2026-1099",
          orderItemId: "item-2",
          itemTitle: "Handwoven Dorze Netela",
          paymentId: "pay-2",
          amountMinor: 185000,
          reason: "Duplicate checkout settled manually via CBE.",
          status: "PENDING_MANUAL",
          decidedById: "u-admin-1",
          createdAt: NOW_ISO,
          processedAt: null,
        },
      ];
      return sendJson(
        res,
        200,
        statusParam ? allRefunds.filter((r) => r.status === statusParam) : allRefunds
      );
    }

    if (path === "/api/v1/admin/reviews") {
      const statusParam = url.searchParams.get("status") || "";
      const allReviews = [
        {
          id: "rev-1",
          orderItemId: "item-1",
          productId: "prod-1",
          productTitle: "Addis Terracotta Jebena",
          productSlug: "addis-terracotta-jebena",
          sellerId: "seller-1",
          sellerShopName: "Tigist Pottery Studio",
          authorName: "Dawit Tesfaye",
          authorEmail: "dawit@enkumade.test",
          productStars: 5,
          sellerStars: 5,
          body: "Beautiful kiln finish and holds heat wonderfully for buna.",
          sellerResponse: "Thank you for supporting our Merkato workshop!",
          sellerRespondedAt: NOW_ISO,
          status: "VISIBLE",
          hiddenReason: null,
          createdAt: NOW_ISO,
          updatedAt: NOW_ISO,
        },
        {
          id: "rev-2",
          orderItemId: "item-2",
          productId: "prod-2",
          productTitle: "Handwoven Dorze Netela",
          productSlug: "handwoven-dorze-netela",
          sellerId: "seller-1",
          sellerShopName: "Tigist Pottery Studio",
          authorName: "Abeba Mekonnen",
          authorEmail: "abeba@enkumade.test",
          productStars: 4,
          sellerStars: 5,
          body: "Soft highland cotton and neat tibeb border.",
          sellerResponse: null,
          sellerRespondedAt: null,
          status: "VISIBLE",
          hiddenReason: null,
          createdAt: NOW_ISO,
          updatedAt: NOW_ISO,
        },
      ];
      const filtered = statusParam ? allReviews.filter((r) => r.status === statusParam) : allReviews;
      return sendJson(res, 200, {
        items: filtered,
        total: filtered.length,
        limit: 50,
        offset: 0,
      });
    }

    if (path === "/api/v1/admin/categories") {
      return sendJson(
        res,
        200,
        CATEGORIES.map((c, idx) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          parentId: idx === 2 ? CATEGORIES[0].id : null,
          position: idx + 1,
          isActive: true,
          createdAt: NOW_ISO,
        }))
      );
    }

    if (path === "/api/v1/admin/users") {
      return sendJson(res, 200, {
        items: [
          {
            id: "u-admin-1",
            name: "Enku Made Admin",
            email: "admin@enkumade.test",
            phone: "+251911000001",
            role: "ADMIN",
            status: "ACTIVE",
            sellerStatus: null,
            sellerShopName: null,
            createdAt: NOW_ISO,
          },
          {
            id: "u-seller-1",
            name: "Tigist Bekele",
            email: "tigist@enkumade.test",
            phone: "+251911000002",
            role: "SELLER",
            status: "ACTIVE",
            sellerStatus: "APPROVED",
            sellerShopName: "Tigist Pottery Studio",
            createdAt: NOW_ISO,
          },
          {
            id: "u-buyer-1",
            name: "Dawit Tesfaye",
            email: "dawit@enkumade.test",
            phone: "+251911000003",
            role: "CUSTOMER",
            status: "ACTIVE",
            sellerStatus: null,
            sellerShopName: null,
            createdAt: NOW_ISO,
          },
        ],
        total: 3,
        limit: 50,
        offset: 0,
      });
    }

    if (path === "/api/v1/admin/homepage") {
      return sendJson(res, 200, [
        {
          id: "hp-1",
          type: "BANNER",
          refId: null,
          payload: {
            title: "Meskel Artisans Showcase",
            subtitle: "Direct from Ethiopian family studios",
            ctaLabel: "Shop crafts",
            ctaHref: "/shop",
          },
          position: 1,
          isActive: true,
          createdAt: NOW_ISO,
        },
        {
          id: "hp-2",
          type: "PRODUCT",
          refId: "prod-1",
          payload: null,
          position: 2,
          isActive: true,
          createdAt: NOW_ISO,
        },
        {
          id: "hp-3",
          type: "ARTISAN",
          refId: "seller-1",
          payload: null,
          position: 3,
          isActive: true,
          createdAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/admin/content") {
      return sendJson(res, 200, [
        {
          slug: "returns",
          title: "Returns & Refunds Policy",
          bodyMarkdown: "# Returns\n\n- 7-day inspection window\n- Server-verified payment & refund ledger",
          status: "DRAFT",
          isDraft: true,
          updatedAt: NOW_ISO,
        },
        {
          slug: "about",
          title: "About Enku Made",
          bodyMarkdown: "## Ethiopian Craft Marketplace\n\nDirect support for independent workshops.",
          status: "PUBLISHED",
          isDraft: false,
          updatedAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/admin/settings") {
      return sendJson(res, 200, [
        {
          key: "fees.commissionBps",
          value: null,
          defaultValue: 1000,
          valueType: "int_or_null",
          options: [],
          group: "fees",
          label: "Marketplace Commission (bps)",
          description: "Platform fee basis points deducted from delivered seller merchandise.",
          requiresConfirmation: true,
          isConfirmed: false,
          updatedById: null,
          updatedAt: null,
        },
        {
          key: "ranking.scoreEnabled",
          value: true,
          defaultValue: true,
          valueType: "bool",
          options: [],
          group: "rankings",
          label: "Enable Composite Performance Score",
          description: "Display transparency performance index alongside net sales rank.",
          requiresConfirmation: false,
          isConfirmed: true,
          updatedById: "u-admin-1",
          updatedAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/admin/delivery-zones") {
      return sendJson(res, 200, [
        {
          id: "zone-1",
          name: "Addis Ababa Metro",
          cities: ["Addis Ababa", "Bishoftu", "Adama"],
          feeMinor: 15000,
          isActive: true,
          createdAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/admin/audit-logs") {
      return sendJson(res, 200, {
        items: [
          {
            id: "aud-1",
            actorId: "u-admin-1",
            actorEmail: "admin@enkumade.test",
            actorName: "Enku Made Admin",
            action: "SETTING_UPDATED",
            entityType: "SETTING",
            entityId: "ranking.scoreEnabled",
            details: { value: true },
            metadata: null,
            requestId: "req-e2e-12345678",
            createdAt: NOW_ISO,
          },
          {
            id: "aud-2",
            actorId: "u-admin-1",
            actorEmail: "admin@enkumade.test",
            actorName: "Enku Made Admin",
            action: "SELLER_APPROVED",
            entityType: "SELLER",
            entityId: "seller-1",
            details: { shopName: "Tigist Pottery Studio" },
            metadata: null,
            requestId: "req-e2e-87654321",
            createdAt: NOW_ISO,
          },
        ],
        total: 2,
        limit: 50,
        offset: 0,
      });
    }

    // Cart & Checkout endpoints
    if (path === "/api/v1/cart") {
      return sendJson(res, 200, {
        items: [
          {
            productId: "prod-1",
            title: "Addis Terracotta Jebena",
            slug: "addis-terracotta-jebena",
            sellerId: "seller-1",
            sellerShopName: "Tigist Pottery Studio",
            sellerSlug: "tigist-pottery",
            unitPriceMinor: 145000,
            quantity: 1,
            lineTotalMinor: 145000,
            availableStock: 4,
            primaryImageUrl: JEBENA_IMAGES[0].url,
            isAvailable: true,
            unavailableReason: null,
          },
        ],
        subtotalMinor: 145000,
        currency: "ETB",
        warnings: [],
      });
    }

    if (path === "/api/v1/addresses" || path === "/api/v1/account/addresses") {
      return sendJson(res, 200, [
        {
          id: "addr-1",
          label: "Home",
          fullName: "Dawit Tesfaye",
          phone: "+251911000003",
          city: "Addis Ababa",
          subCity: "Bole",
          line1: "Bole Medhanialem Street 14",
          notes: "Near Brass Hospital",
          isDefault: true,
          createdAt: NOW_ISO,
        },
      ]);
    }

    if (path === "/api/v1/delivery-zones/cities") {
      return sendJson(res, 200, [
        {
          slug: "addis-ababa",
          nameEn: "Addis Ababa",
          nameAm: "አዲስ አበባ",
          region: "Addis Ababa",
          inActiveZone: true,
          zoneName: "Addis Ababa Metro",
          feeMinor: 15000,
        },
      ]);
    }

    if (path === "/api/v1/checkout/quote" && method === "POST") {
      await readBody(req);
      return sendJson(res, 200, {
        shipments: [
          {
            sellerId: "seller-1",
            shopName: "Tigist Pottery Studio",
            feeMinor: 15000,
            method: "SELLER",
            estimate: "1-2 days",
          },
        ],
        subtotalMinor: 145000,
        shipmentCount: 1,
        feePerShipmentMinor: 15000,
        deliveryFeeMinor: 15000,
        discountMinor: 0,
        totalMinor: 160000,
        currency: "ETB",
        deliveryMode: "SELLER",
        zoneName: "Addis Ababa Metro",
        warnings: [],
      });
    }

    if (path === "/api/v1/account/orders") {
      return sendJson(res, 200, [
        {
          id: "ord-multi-1",
          orderNumber: "EM-2026-2055",
          status: "PAID",
          paymentStatus: "SUCCESS",
          subtotalMinor: 330000,
          deliveryFeeMinor: 30000,
          discountMinor: 0,
          totalMinor: 360000,
          currency: "ETB",
          itemCount: 2,
          placedAt: NOW_ISO,
          reservedUntil: null,
        },
      ]);
    }

    if (path === "/api/v1/account/orders/ord-multi-1") {
      return sendJson(res, 200, {
        id: "ord-multi-1",
        orderNumber: "EM-2026-2055",
        customerId: user ? user.id : "u-buyer-1",
        status: "PAID",
        paymentStatus: "SUCCESS",
        subtotalMinor: 330000,
        deliveryFeeMinor: 30000,
        discountMinor: 0,
        totalMinor: 360000,
        currency: "ETB",
        shippingAddress: {
          fullName: "Dawit Tesfaye",
          phone: "+251911000003",
          city: "Addis Ababa",
          subCity: "Bole",
          line1: "Bole Medhanialem Street 14",
          zoneName: "Addis Ababa Metro",
        },
        customerNote: null,
        reservedUntil: null,
        placedAt: NOW_ISO,
        txRef: "tx-e2e-multi-1",
        items: [
          {
            id: "item-m1",
            shipmentId: "ship-m1",
            productId: "prod-1",
            sellerId: "seller-1",
            sellerShopName: "Tigist Pottery Studio",
            sellerSlug: "tigist-pottery",
            titleSnapshot: "Addis Terracotta Jebena",
            unitPriceMinor: 145000,
            quantity: 1,
            lineTotalMinor: 145000,
            status: "DELIVERED",
            platformFeeMinor: 14500,
            refundedQuantity: 0,
            refundedMinor: 0,
            deliveredAt: NOW_ISO,
            hasReview: false,
          },
          {
            id: "item-m2",
            shipmentId: "ship-m2",
            productId: "prod-2",
            sellerId: "seller-2",
            sellerShopName: "Axum Loom Workshop",
            sellerSlug: "axum-loom",
            titleSnapshot: "Handwoven Dorze Netela",
            unitPriceMinor: 185000,
            quantity: 1,
            lineTotalMinor: 185000,
            status: "PENDING",
            platformFeeMinor: 18500,
            refundedQuantity: 0,
            refundedMinor: 0,
            deliveredAt: null,
            hasReview: false,
          },
        ],
        shipments: [
          {
            id: "ship-m1",
            sellerId: "seller-1",
            method: "ADMIN",
            feeMinor: 15000,
            trackingRef: "ETH-ADDIS-501",
            status: "DELIVERED",
            events: [
              {
                id: "sev-1",
                status: "DELIVERED",
                note: "Delivered to Bole",
                actorId: "u-seller-1",
                createdAt: NOW_ISO,
              },
            ],
          },
          {
            id: "ship-m2",
            sellerId: "seller-2",
            method: "ADMIN",
            feeMinor: 15000,
            trackingRef: null,
            status: "PENDING",
            events: [],
          },
        ],
        events: [
          {
            id: "oev-1",
            type: "PAYMENT_CONFIRMED",
            fromStatus: "PENDING_PAYMENT",
            toStatus: "PAID",
            actorId: null,
            actorRole: "SYSTEM",
            note: "Payment verified server-side",
            createdAt: NOW_ISO,
          },
        ],
        refunds: [],
      });
    }

    if (path === "/api/v1/account/wishlist") {
      return sendJson(res, 200, []);
    }

    if (path === "/api/v1/checkout/verify" && method === "POST") {
      const body = await readBody(req);
      return sendJson(res, 200, {
        id: "ord-101",
        orderNumber: "EM-2026-1099",
        customerId: user ? user.id : "u-buyer-1",
        status: "PAID",
        paymentStatus: "SUCCESS",
        subtotalMinor: 145000,
        deliveryFeeMinor: 15000,
        discountMinor: 0,
        totalMinor: 160000,
        currency: "ETB",
        shippingAddress: {
          city: "Addis Ababa",
          line1: "Bole Medhanialem Street 14",
          zoneName: "Addis Ababa Metro",
        },
        customerNote: null,
        reservedUntil: null,
        placedAt: NOW_ISO,
        txRef: body.txRef || "tx-e2e-paid-001",
        items: [],
        shipments: [],
      });
    }

    return sendJson(res, 404, {
      error: { code: "NOT_FOUND", message: `Unmocked fixture route: ${method} ${path}` },
    });
  });
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
  const port = Number(process.env.E2E_API_PORT || 18080);
  const server = createFixtureApiServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`Fixture API listening on http://127.0.0.1:${port}`);
  });
}
