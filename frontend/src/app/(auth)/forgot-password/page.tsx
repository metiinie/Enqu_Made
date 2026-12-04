"use client";

import { useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { type ForgotPasswordFormValues, forgotPasswordSchema } from "@/features/auth/schemas";
import { ApiError, apiFetch } from "@/lib/api";
import { t } from "@/lib/i18n";

export default function ForgotPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordFormValues) {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify(values),
      });
      setSuccessMessage(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to process request.");
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
      <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-[var(--charcoal)]">{t("auth.forgotTitle")}</h1>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("auth.forgotSubtitle")}</p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-md border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]"
            >
              {serverError}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-md border border-[var(--green)]/30 bg-[var(--green)]/10 px-4 py-3 text-sm text-[var(--green)]"
            >
              {successMessage}
            </div>
          )}

          <div>
            <label
              htmlFor="forgot-email"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("auth.emailLabel")}
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
              {...register("email")}
            />
            {errors.email && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.email.message}
              </p>
            )}
          </div>

          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? t("auth.forgotPending") : t("auth.forgotSubmit")}
          </Button>

          <p className="text-center text-sm">
            <Link href="/login" className="font-semibold text-[var(--clay)] hover:underline">
              {t("auth.backToLogin")}
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
