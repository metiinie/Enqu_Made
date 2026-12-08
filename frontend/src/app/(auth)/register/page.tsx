"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ShoppingBag } from "lucide-react";

import { EnquLogo } from "@/components/brand/enqu-logo";
import { Button } from "@/components/ui/button";
import { type RegisterFormValues, registerSchema } from "@/features/auth/schemas";
import { ApiError, apiFetch } from "@/lib/api";
import type { AuthUser } from "@/lib/auth-types";
import { mergeGuestCartIntoAccount } from "@/lib/guest-cart";
import { t } from "@/lib/i18n";
import { sanitizeNextPath } from "@/lib/route-access";

function RegisterForm() {
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const isCheckoutFlow = Boolean(rawNext && rawNext.startsWith("/checkout"));
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", phone: "", password: "" },
  });

  async function onSubmit(values: RegisterFormValues) {
    setServerError(null);
    try {
      await apiFetch<AuthUser>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: values.name,
          email: values.email,
          phone: values.phone ? values.phone : null,
          password: values.password,
        }),
      });
      await mergeGuestCartIntoAccount();
      const destination = sanitizeNextPath(rawNext, "/account");
      window.location.assign(destination);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to register right now.");
    }
  }

  const loginHref = rawNext ? `/login?next=${encodeURIComponent(rawNext)}` : "/login";

  return (
    <div className="mt-6 space-y-5">
      {isCheckoutFlow && (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--clay)]/30 bg-[var(--sand)]/60 p-3.5 text-xs text-[var(--charcoal)]">
          <ShoppingBag
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay-strong)]"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-medium">{t("auth.checkoutContinueBanner")}</p>
            <Link
              href="/cart"
              className="inline-block font-semibold text-[var(--clay-strong)] hover:underline"
            >
              ← {t("checkout.backToCartCta")}
            </Link>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="rounded-md border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]"
          >
            {serverError}
          </div>
        )}

        <div>
          <label htmlFor="reg-name" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("auth.nameLabel")}
          </label>
          <input
            id="reg-name"
            type="text"
            autoComplete="name"
            aria-invalid={Boolean(errors.name)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
            {...register("name")}
          />
          {errors.name && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.name.message}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("auth.emailLabel")}
          </label>
          <input
            id="reg-email"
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

        <div>
          <label htmlFor="reg-phone" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("auth.phoneLabel")}
          </label>
          <input
            id="reg-phone"
            type="tel"
            autoComplete="tel"
            placeholder="e.g. 0911223344"
            aria-invalid={Boolean(errors.phone)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
            {...register("phone")}
          />
          {errors.phone && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.phone.message}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="reg-password"
            className="block text-sm font-medium text-[var(--charcoal)]"
          >
            {t("auth.passwordLabel")}
          </label>
          <input
            id="reg-password"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
            {...register("password")}
          />
          {errors.password && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.password.message}
            </p>
          )}
        </div>

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting
            ? t("auth.registerPending")
            : isCheckoutFlow
              ? `${t("cart.registerToCheckout")} →`
              : t("auth.registerSubmit")}
        </Button>

        <p className="text-center text-sm text-[var(--charcoal)]/80">
          {t("auth.haveAccount")}{" "}
          <Link
            href={loginHref}
            className="font-semibold text-[var(--clay-strong)] hover:underline"
          >
            {t("auth.loginSubmit")}
          </Link>
        </p>
      </form>
    </div>
  );
}

export default function RegisterPage() {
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
            {t("auth.registerTitle")}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--muted)]">{t("auth.registerSubtitle")}</p>
          <Suspense fallback={<p className="mt-6 text-sm">{t("common.loading")}</p>}>
            <RegisterForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
