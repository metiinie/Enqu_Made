import { ApiError, apiFetch, ensureCsrfToken, getApiBaseUrl } from "@/lib/api";

export type UploadPurpose =
  | "product_image"
  | "product-image"
  | "shop_image"
  | "shop-image"
  | "seller_document"
  | "verification-doc";

export interface SignedUploadResponse {
  uploadUrl: string;
  fileKey: string;
  publicUrl: string | null;
  fields: Record<string, unknown>;
}

export interface CompletedUpload {
  fileKey: string;
  publicUrl: string | null;
}

function resolveUploadTargetUrl(rawUrl: string): string {
  if (typeof window !== "undefined" && getApiBaseUrl() === "") {
    const marker = "/api/v1/uploads/";
    const idx = rawUrl.indexOf(marker);
    if (idx !== -1) {
      return rawUrl.slice(idx);
    }
  }
  return rawUrl;
}

export async function uploadSignedFile(
  file: File,
  purpose: UploadPurpose
): Promise<CompletedUpload> {
  const contentType = file.type || "application/octet-stream";
  const signed = await apiFetch<SignedUploadResponse>("/api/v1/uploads/sign", {
    method: "POST",
    body: JSON.stringify({
      purpose,
      contentType,
      sizeBytes: file.size,
    }),
  });

  const csrfToken = await ensureCsrfToken();
  const targetUrl = resolveUploadTargetUrl(signed.uploadUrl);
  const putResponse = await fetch(targetUrl, {
    method: "PUT",
    credentials: "include",
    headers: {
      "Content-Type": contentType,
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    },
    body: file,
  });

  if (!putResponse.ok) {
    let message = `Upload failed with status ${putResponse.status}`;
    try {
      const payload = (await putResponse.json()) as { error?: { message?: string } };
      if (payload?.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // Ignore JSON parse fallback
    }
    throw new ApiError(putResponse.status, "UPLOAD_FAILED", message);
  }

  return {
    fileKey: signed.fileKey,
    publicUrl: signed.publicUrl,
  };
}
