import {
  ApiError,
  apiFetch,
  ensureCsrfToken,
  extractResponseError,
  getApiBaseUrl,
} from "@/lib/api";

export type UploadPurpose =
  | "product_image"
  | "product-image"
  | "shop_image"
  | "shop-image"
  | "seller_photo"
  | "seller-photo"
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

const MIME_ALIAS_MAP: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
  "application/x-pdf": "application/pdf",
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

export function resolveUploadContentType(file: Pick<File, "type" | "name">): string {
  const rawType = (file.type ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const normalized = MIME_ALIAS_MAP[rawType] ?? rawType;
  if (normalized && normalized !== "application/octet-stream") {
    return normalized;
  }
  const ext = (file.name ?? "").split(".").pop()?.trim().toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? (normalized || "application/octet-stream");
}

export function normalizeMediaUrl(rawUrl: string | null | undefined): string | null {
  const cleaned = (rawUrl ?? "").trim();
  if (!cleaned) return null;
  const uploadMarker = "/api/v1/uploads/";
  const idx = cleaned.indexOf(uploadMarker);
  if (idx !== -1) {
    return cleaned.slice(idx);
  }
  return cleaned;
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

function isLocalUploadEndpoint(targetUrl: string): boolean {
  return targetUrl.includes("/api/v1/uploads/local/");
}

export async function uploadSignedFile(
  file: File,
  purpose: UploadPurpose
): Promise<CompletedUpload> {
  if (file.size <= 0) {
    throw new ApiError(422, "EMPTY_FILE", "Selected file is empty. Please choose a valid file.");
  }

  const contentType = resolveUploadContentType(file);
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
  const useMultipartPost = !isLocalUploadEndpoint(targetUrl) && formEntries.length > 0;
  let uploadResponse: Response;

  async function sendLocalPut(forceCsrfRefresh: boolean): Promise<Response> {
    const csrfToken = await ensureCsrfToken(forceCsrfRefresh);
    return fetch(targetUrl, {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": contentType,
        ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
      },
      body: file,
    });
  }

  try {
    if (useMultipartPost) {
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
      uploadResponse = await sendLocalPut(false);
    }
  } catch {
    throw new ApiError(
      503,
      "UPLOAD_NETWORK_ERROR",
      "Unable to reach the upload server. Please check your connection and try again."
    );
  }

  if (!useMultipartPost && uploadResponse.status === 403) {
    const errText = await uploadResponse.text().catch(() => "");
    const parsed = extractResponseError(errText, uploadResponse.status);
    if (parsed.code === "CSRF_FAILED") {
      try {
        uploadResponse = await sendLocalPut(true);
      } catch {
        throw new ApiError(
          503,
          "UPLOAD_NETWORK_ERROR",
          "Unable to reach the upload server. Please check your connection and try again."
        );
      }
    } else {
      throw new ApiError(uploadResponse.status, "UPLOAD_FAILED", parsed.message);
    }
  }

  if (!uploadResponse.ok) {
    if (uploadResponse.status === 413) {
      throw new ApiError(
        413,
        "UPLOAD_TOO_LARGE",
        "File is too large for the upload limit. Try a smaller file."
      );
    }
    const rawText = await uploadResponse.text().catch(() => "");
    const parsed = extractResponseError(rawText, uploadResponse.status);
    const message =
      parsed.message === `Request failed with status ${uploadResponse.status}`
        ? `Upload failed with status ${uploadResponse.status}`
        : parsed.message;
    throw new ApiError(uploadResponse.status, "UPLOAD_FAILED", message);
  }

  let resolvedPublicUrl = signed.publicUrl;
  if (useMultipartPost) {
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
    publicUrl: normalizeMediaUrl(resolvedPublicUrl),
  };
}
