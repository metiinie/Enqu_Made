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

  const formEntries = Object.entries(signed.fields ?? {});
  const targetUrl = resolveUploadTargetUrl(signed.uploadUrl);
  let uploadResponse: Response;

  if (formEntries.length > 0) {
    const formData = new FormData();
    for (const [key, value] of formEntries) {
      formData.append(key, String(value));
    }
    formData.append("file", file);
    uploadResponse = await fetch(targetUrl, {
      method: "POST",
      body: formData,
    });
  } else {
    const csrfToken = await ensureCsrfToken();
    uploadResponse = await fetch(targetUrl, {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": contentType,
        ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
      },
      body: file,
    });
  }

  if (!uploadResponse.ok) {
    let message = `Upload failed with status ${uploadResponse.status}`;
    try {
      const payload = (await uploadResponse.json()) as {
        error?: { message?: string };
      };
      if (payload?.error?.message) {
        message = payload.error.message;
      }
    } catch {
      // Ignore JSON parse fallback
    }
    throw new ApiError(uploadResponse.status, "UPLOAD_FAILED", message);
  }

  let resolvedPublicUrl = signed.publicUrl;
  if (formEntries.length > 0) {
    try {
      const uploadJson = (await uploadResponse.json()) as { secure_url?: string };
      if (uploadJson.secure_url && signed.publicUrl !== null) {
        resolvedPublicUrl = uploadJson.secure_url;
      }
    } catch {
      // Fall back to backend-computed publicUrl
    }
  }

  return {
    fileKey: signed.fileKey,
    publicUrl: resolvedPublicUrl,
  };
}
