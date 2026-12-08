"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { EnquLogo } from "@/components/brand/enqu-logo";
import { Button } from "@/components/ui/button";
import { type ResetPasswordFormValues, resetPasswordSchema } from "@/features/auth/schemas";
import { ApiError, apiFetch } from "@/lib/api";
import { t } from "@/lib/i18n";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: "" },
  });

  if (!token) {
    return (
      <div className="mt-6 space-y-4">
        <p role="alert" className="text-sm text-[var(--danger)]">
          {t("auth.missingResetToken")}
        </p>
        <Link
          href="/forgot-password"
          className="text-sm font-semibold text-[var(--clay-strong)] hover:underline"
        >
          {t("auth.forgotTitle")}
        </Link>
      </div>
    );
  }

  async function onSubmit(values: ResetPasswordFormValues) {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword: values.newPassword }),
      });
      setSuccessMessage(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to reset password.");
    }
  }

  return (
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
          className="rounded-md border border-[var(--green-strong)]/30 bg-[var(--green)]/10 px-4 py-3 text-sm text-[var(--green-strong)]"
        >
          {successMessage}
        </div>
      )}

      <div>
        <label
          htmlFor="reset-password"
          className="block text-sm font-medium text-[var(--charcoal)]"
        >
          {t("auth.newPasswordLabel")}
        </label>
        <input
          id="reset-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.newPassword)}
          className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
          {...register("newPassword")}
        />
        {errors.newPassword && (
          <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
            {errors.newPassword.message}
          </p>
        )}
      </div>

      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? t("auth.resetPending") : t("auth.resetSubmit")}
      </Button>

      <p className="text-center text-sm">
        <Link href="/login" className="font-semibold text-[var(--clay-strong)] hover:underline">
          {t("auth.backToLogin")}
        </Link>
      </p>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
      <div className="overflow-hidden rounded-3xl border border-[var(--sand-dark)]/85 bg-white shadow-xs">
        <div className="tibeb-rule" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-2.5">
            <EnquLogo size={36} className="h-9 w-9" />
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
              {t("brand.name")}
            </p>
          </div>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("auth.resetTitle")}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--muted)]">{t("auth.resetSubtitle")}</p>
          <Suspense fallback={<p className="mt-6 text-sm">{t("common.loading")}</p>}>
            <ResetPasswordForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
