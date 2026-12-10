// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetchMock, pushMock, refreshMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

vi.mock("@/lib/api", () => ({
  apiFetch: apiFetchMock,
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

vi.mock("@/lib/uploads", () => ({
  uploadSignedFile: vi.fn(),
}));

import { ProductForm } from "@/features/seller/product-form";
import { SellerProductsList } from "@/features/seller/seller-products-list";

describe("5% commission display in seller product UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows live base price + 5% commission = buyer listing price preview in ProductForm", async () => {
    apiFetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/v1/categories") {
        return [{ id: "cat-1", name: "Baskets", slug: "baskets", position: 0 }];
      }
      if (url === "/api/v1/settings/public") {
        return {
          timezone: "Africa/Addis_Ababa",
          salesDisplay: "BAND",
          weekStartsOn: "MON",
          bandsMinor: [1000000],
          minCountToShowRating: 3,
          deliveryMode: "ADMIN",
          productsRequireReview: true,
          commissionBps: 500,
        };
      }
      throw new Error(`Unexpected url ${url}`);
    });

    render(<ProductForm />);

    const priceInput = await screen.findByLabelText(/Your base price \(ETB\)/i);
    fireEvent.change(priceInput, { target: { value: "1000" } });

    await waitFor(() => {
      expect(screen.getByText("Your base price (you earn)")).toBeTruthy();
      expect(screen.getByText("ETB 1,000")).toBeTruthy();
      expect(screen.getByText("Platform commission (5%)")).toBeTruthy();
      expect(screen.getByText("+ETB 50")).toBeTruthy();
      expect(screen.getByText("Buyer listing price (shown in shop)")).toBeTruthy();
      expect(screen.getByText("ETB 1,050")).toBeTruthy();
    });
  });

  it("displays listing price with base + 5% commission breakdown on SellerProductsList", async () => {
    apiFetchMock.mockResolvedValueOnce([
      {
        id: "prod-1",
        sellerId: "seller-1",
        categoryId: "cat-1",
        categoryName: "Pottery",
        title: "Kechene Clay Jebena",
        slug: "kechene-clay-jebena",
        description: "Traditional handmade coffee pot",
        materials: "Clay",
        dimensions: null,
        attributes: null,
        priceMinor: 100_000,
        basePriceMinor: 100_000,
        commissionBps: 500,
        commissionMinor: 5_000,
        listingPriceMinor: 105_000,
        currency: "ETB",
        stock: 4,
        leadTimeDays: null,
        status: "PUBLISHED",
        statusReason: null,
        publishedAt: null,
        createdAt: "2026-12-10T00:00:00Z",
        updatedAt: "2026-12-10T00:00:00Z",
        images: [],
      },
    ]);

    render(<SellerProductsList />);

    expect(await screen.findByText("ETB 1,050")).toBeTruthy();
    expect(screen.getByText(/Base: ETB 1,000 \+ 5% \(ETB 50\)/i)).toBeTruthy();
  });
});
