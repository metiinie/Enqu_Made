// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetchMock = vi.fn();
const publicApiFetchMock = vi.fn();
const serverApiFetchMock = vi.fn();
const getServerSessionUserMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/become-a-seller",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
  };
});

vi.mock("@/lib/server-api", () => ({
  publicApiFetch: (...args: unknown[]) => publicApiFetchMock(...args),
  serverApiFetch: (...args: unknown[]) => serverApiFetchMock(...args),
  getServerSessionUser: (...args: unknown[]) => getServerSessionUserMock(...args),
}));

import BecomeASellerPage from "@/app/(public)/become-a-seller/page";
import AccountPage from "@/app/account/page";
import { SellerApplicationForm } from "@/features/seller/seller-application-form";
import { ApiError } from "@/lib/api";
import { resolveUploadContentType, uploadSignedFile } from "@/lib/uploads";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  document.cookie = "enku_csrf=csrf-tok-123";
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
  );
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe("Seller onboarding upload fixes and buyer account navigation", () => {
  it("normalizes MIME aliases and infers types from file extensions when browser file.type is empty", () => {
    expect(resolveUploadContentType({ name: "kebele-id.jpg", type: "" })).toBe("image/jpeg");
    expect(resolveUploadContentType({ name: "kebele-id.jpeg", type: "application/octet-stream" })).toBe(
      "image/jpeg"
    );
    expect(resolveUploadContentType({ name: "photo.png", type: "image/x-png" })).toBe("image/png");
    expect(resolveUploadContentType({ name: "license.pdf", type: "application/x-pdf" })).toBe(
      "application/pdf"
    );
    expect(resolveUploadContentType({ name: "craft.webp", type: "" })).toBe("image/webp");
    expect(resolveUploadContentType({ name: "scan.jpg", type: "image/jpg" })).toBe("image/jpeg");
  });

  it("forces local /api/v1/uploads/local/* uploads to use PUT with CSRF even if fields is non-empty, and retries 403 CSRF_FAILED", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: "CSRF_FAILED", message: "Invalid CSRF token" } }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrfToken: "fresh-csrf-456" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ fileKey: "seller-docs/u-1/doc.jpg", publicUrl: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    apiFetchMock.mockResolvedValueOnce({
      uploadUrl: "/api/v1/uploads/local/tok-local-1",
      fileKey: "seller-docs/u-1/doc.jpg",
      publicUrl: null,
      fields: { contentType: "image/jpeg", maxBytes: 10485760 },
    });

    const file = new File(["jpeg-bytes"], "kebele-id.jpg", { type: "" });
    const result = await uploadSignedFile(file, "seller_document");

    expect(result.fileKey).toBe("seller-docs/u-1/doc.jpg");
    expect(apiFetchMock).toHaveBeenCalledWith(
      "/api/v1/uploads/sign",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          purpose: "seller_document",
          contentType: "image/jpeg",
          sizeBytes: file.size,
        }),
      })
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/uploads/local/tok-local-1");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: "PUT",
      credentials: "include",
    });
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/v1/uploads/local/tok-local-1");
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({
      method: "PUT",
      credentials: "include",
    });
  });

  it("uploads seller photo, separate National ID and Business License docs, surfaces upload errors inline, and submits all onboarding columns", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ fileKey: "seller-docs/u-1/id.jpg", publicUrl: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/sellers/my-application") {
        return Promise.resolve({ application: null });
      }
      if (path === "/api/v1/categories") {
        return Promise.resolve([
          { id: "cat-pottery", name: "Pottery", slug: "pottery", parentId: null, position: 0, isActive: true, createdAt: "2026-12-01T00:00:00Z" },
        ]);
      }
      if (path === "/api/v1/uploads/sign") {
        return Promise.reject(new ApiError(500, "UPLOAD_ERROR", "Storage backend rejected file."));
      }
      if (path === "/api/v1/sellers/apply" && opts?.method === "POST") {
        return Promise.resolve({
          id: "seller-new",
          userId: "u-1",
          shopName: "Kechene Clay",
          slug: "kechene-clay",
          bio: "Hand-burnished clay coffee pots crafted in Addis Ababa.",
          city: "Addis Ababa",
          region: null,
          profileImageUrl: "/api/v1/uploads/public/sellers/u-1/portrait.jpg",
          coverImageUrl: null,
          contactPreference: null,
          ownerFullName: "Tigist Bekele",
          contactPhone: "+251911223344",
          workshopAddress: "Kechene, Woreda 04",
          nationalIdNumber: "FIN-998877",
          businessLicenseNumber: "BL-2026-441",
          yearsExperience: 12,
          status: "PENDING",
          statusReason: null,
          appliedAt: "2026-12-01T00:00:00Z",
          approvedAt: null,
          verifiedAt: null,
          categories: [{ id: "cat-pottery", name: "Pottery", slug: "pottery" }],
          documentCount: 2,
          documents: [],
        });
      }
      return Promise.resolve({});
    });

    render(<SellerApplicationForm categories={[]} />);

    // Fallback category load works even when SSR passed []
    const potteryCheckbox = await screen.findByLabelText("Pottery");
    fireEvent.click(potteryCheckbox);

    fireEvent.change(screen.getByLabelText(/Maker \/ Owner full legal name/i), {
      target: { value: "Tigist Bekele" },
    });
    fireEvent.change(screen.getByLabelText(/Shop or studio name/i), {
      target: { value: "Kechene Clay" },
    });
    fireEvent.change(screen.getByLabelText(/Workshop phone number/i), {
      target: { value: "+251911223344" },
    });
    fireEvent.change(screen.getByLabelText(/Years of craft experience/i), {
      target: { value: "12" },
    });
    fireEvent.change(screen.getByLabelText(/^City$/i), {
      target: { value: "Addis Ababa" },
    });
    fireEvent.change(screen.getByLabelText(/Workshop address/i), {
      target: { value: "Kechene, Woreda 04" },
    });
    fireEvent.change(screen.getByLabelText(/Maker story/i), {
      target: { value: "Hand-burnished clay coffee pots crafted in Addis Ababa." },
    });
    fireEvent.change(screen.getByLabelText(/National ID \/ Fayda number/i), {
      target: { value: "FIN-998877" },
    });
    fireEvent.change(screen.getByLabelText(/Business license \/ TIN number/i), {
      target: { value: "BL-2026-441" },
    });

    // Failed upload displays inline error inside National ID section and keeps it on submit
    const idFileInput = screen.getByLabelText(/Upload National ID/i);
    const badFile = new File(["img"], "id-front.jpg", { type: "" });
    fireEvent.change(idFileInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getAllByText(/Storage backend rejected file\./i).length).toBeGreaterThanOrEqual(
        1
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Submit application/i }));
    await waitFor(() => {
      expect(
        screen.getAllByText(/Upload at least one verification document \(ID or business license\)\./i)
          .length
      ).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Storage backend rejected file\./i)).toBeTruthy();
    });

    // Now simulate successful signing + upload for Seller Photo, National ID, and Business License
    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/uploads/sign") {
        const body = JSON.parse(String(opts?.body ?? "{}")) as { purpose: string };
        if (body.purpose === "seller_photo") {
          return Promise.resolve({
            uploadUrl: "/api/v1/uploads/local/tok-photo",
            fileKey: "sellers/u-1/portrait.jpg",
            publicUrl: "/api/v1/uploads/public/sellers/u-1/portrait.jpg",
            fields: {},
          });
        }
        return Promise.resolve({
          uploadUrl: "/api/v1/uploads/local/tok-ok",
          fileKey: "seller-docs/u-1/doc.jpg",
          publicUrl: null,
          fields: {},
        });
      }
      if (path === "/api/v1/sellers/apply" && opts?.method === "POST") {
        return Promise.resolve({
          id: "seller-new",
          userId: "u-1",
          shopName: "Kechene Clay",
          slug: "kechene-clay",
          bio: "Hand-burnished clay coffee pots crafted in Addis Ababa.",
          city: "Addis Ababa",
          region: null,
          profileImageUrl: "/api/v1/uploads/public/sellers/u-1/portrait.jpg",
          coverImageUrl: null,
          contactPreference: null,
          ownerFullName: "Tigist Bekele",
          contactPhone: "+251911223344",
          workshopAddress: "Kechene, Woreda 04",
          nationalIdNumber: "FIN-998877",
          businessLicenseNumber: "BL-2026-441",
          yearsExperience: 12,
          status: "PENDING",
          statusReason: null,
          appliedAt: "2026-12-01T00:00:00Z",
          approvedAt: null,
          verifiedAt: null,
          categories: [{ id: "cat-pottery", name: "Pottery", slug: "pottery" }],
          documentCount: 2,
          documents: [],
        });
      }
      return Promise.resolve({});
    });

    const photoInput = screen.getByLabelText(/Upload seller photo/i);
    fireEvent.change(photoInput, {
      target: { files: [new File(["jpegphoto"], "portrait.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => {
      expect(screen.getByAltText("Seller portrait preview")).toBeTruthy();
    });

    const goodIdFile = new File(["jpegdata"], "id-front.jpg", { type: "" });
    fireEvent.change(idFileInput, { target: { files: [goodIdFile] } });
    await waitFor(() => {
      expect(screen.getByText(/id-front\.jpg/i)).toBeTruthy();
    });

    const licenseFileInput = screen.getByLabelText(/Upload Business License/i);
    const licenseFile = new File(["pdfdata"], "trade-license.pdf", { type: "application/pdf" });
    fireEvent.change(licenseFileInput, { target: { files: [licenseFile] } });
    await waitFor(() => {
      expect(screen.getByText(/trade-license\.pdf/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Submit application/i }));

    await waitFor(() => {
      const applyCall = apiFetchMock.mock.calls.find(
        ([path, opts]) =>
          path === "/api/v1/sellers/apply" && (opts as RequestInit | undefined)?.method === "POST"
      );
      expect(applyCall).toBeDefined();
      const body = JSON.parse(String((applyCall![1] as RequestInit).body)) as {
        profileImageUrl: string | null;
        ownerFullName: string | null;
        contactPhone: string | null;
        workshopAddress: string | null;
        nationalIdNumber: string | null;
        businessLicenseNumber: string | null;
        yearsExperience: number | null;
        documents: Array<{ kind: string; fileKey: string; originalFilename?: string }>;
      };
      expect(body.profileImageUrl).toBe("/api/v1/uploads/public/sellers/u-1/portrait.jpg");
      expect(body.ownerFullName).toBe("Tigist Bekele");
      expect(body.contactPhone).toBe("+251911223344");
      expect(body.workshopAddress).toBe("Kechene, Woreda 04");
      expect(body.nationalIdNumber).toBe("FIN-998877");
      expect(body.businessLicenseNumber).toBe("BL-2026-441");
      expect(body.yearsExperience).toBe(12);
      expect(body.documents).toEqual([
        { kind: "ID", fileKey: "seller-docs/u-1/doc.jpg", originalFilename: "id-front.jpg" },
        {
          kind: "BUSINESS_LICENSE",
          fileKey: "seller-docs/u-1/doc.jpg",
          originalFilename: "trade-license.pdf",
        },
      ]);
    });
  });

  it("links guests on /become-a-seller to /register?next=%2Fbecome-a-seller and shows Become a Seller CTA on /account", async () => {
    getServerSessionUserMock.mockResolvedValueOnce(null);
    publicApiFetchMock.mockResolvedValueOnce([]);
    const guestPage = await BecomeASellerPage();
    render(guestPage);

    const createAcctLink = screen.getByRole("link", { name: /Create an account/i });
    expect(createAcctLink.getAttribute("href")).toBe("/register?next=%2Fbecome-a-seller");

    cleanup();
    getServerSessionUserMock.mockResolvedValueOnce({
      id: "u-cust",
      name: "Abebe",
      email: "abebe@example.com",
      phone: null,
      role: "CUSTOMER",
      status: "ACTIVE",
      sellerStatus: null,
      sellerSlug: null,
      createdAt: "2026-12-01T00:00:00Z",
    });
    const accountPage = await AccountPage({ searchParams: Promise.resolve({}) });
    render(accountPage);

    const sellerCta = screen.getByRole("link", { name: /Become a Seller/i });
    expect(sellerCta.getAttribute("href")).toBe("/become-a-seller");
  });
});
