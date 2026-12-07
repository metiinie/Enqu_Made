"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertTriangle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [state, setState] = useState<"verifying" | "success" | "error">(
    token ? "verifying" : "error"
  );
  const [message, setMessage] = useState<string>(
    token ? t("auth.verifyEmailVerifying") : t("auth.verifyEmailMissing")
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    async function verify() {
      try {
        await apiFetch("/api/v1/auth/verify-email", {
          method: "POST",
          body: JSON.stringify({ token }),
        });
        if (active) {
          setState("success");
          setMessage(t("auth.verifyEmailSuccess"));
        }
      } catch (err) {
        if (active) {
          setState("error");
          setMessage(err instanceof ApiError ? err.message : "Unable to verify email link.");
        }
      }
    }
    void verify();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="overflow-hidden rounded-3xl border border-[var(--sand-dark)]/85 bg-white shadow-xs">
        <div className="tibeb-rule" aria-hidden="true" />
        <div className="space-y-5 p-6 text-center sm:p-8">
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("auth.verifyEmailTitle")}
          </h1>

          {state === "verifying" && (
            <p className="text-sm text-[var(--muted)]" aria-live="polite">
              {message}
            </p>
          )}

          {state === "success" && (
            <div className="space-y-4" role="status" aria-live="polite">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--green-strong)]" aria-hidden="true" />
              <p className="text-sm text-[var(--charcoal)]">{message}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
                  {t("home.exploreShop")}
                </Link>
                <Link href="/account" className={cn(buttonVariants({ variant: "secondary" }))}>
                  {t("nav.account")}
                </Link>
              </div>
            </div>
          )}

          {state === "error" && (
            <div className="space-y-4" role="alert">
              <AlertTriangle className="mx-auto h-10 w-10 text-[var(--danger)]" aria-hidden="true" />
              <p className="text-sm text-[var(--danger)]">{message}</p>
              <Link href="/account" className={cn(buttonVariants({ variant: "secondary" }))}>
                {t("nav.account")}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-14 text-center text-sm text-[var(--muted)]">
          {t("common.loading")}
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
