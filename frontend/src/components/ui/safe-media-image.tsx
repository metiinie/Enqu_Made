"use client";

import { useEffect, useState, type ReactNode } from "react";

import { normalizeMediaUrl } from "@/lib/uploads";

interface SafeMediaImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
  fallback: ReactNode;
}

export function SafeMediaImage({
  src,
  alt,
  className,
  loading,
  fallback,
}: SafeMediaImageProps) {
  const normalizedSrc = normalizeMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalizedSrc]);

  if (!normalizedSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={normalizedSrc}
      alt={alt}
      loading={loading}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
