"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ShoppingBag } from "lucide-react";

import { EnquLogo } from "@/components/brand/enqu-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { type LoginFormValues, loginSchema } from "@/features/auth/schemas";
import { useCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { ApiError, apiFetch } from "@/lib/api";
import type { AuthUser } from "@/lib/auth-types";
import { mergeGuestCartIntoAccount } from "@/lib/guest-cart";
import { t } from "@/lib/i18n";
import { defaultHomeForRole, sanitizeNextPath } from "@/lib/route-access";
import { cn } from "@/lib/utils";

function LoginForm() {
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const isCheckoutFlow = Boolean(rawNext && rawNext.startsWith("/checkout"));

  const { ready, isAuthenticated, user: activeUser } = useCartSnapshot();
  const [serverError, setServerError] = useState<string | null>(null);
  const [continuingSession, setContinuingSession] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function handleContinueExistingSession() {
    if (!activeUser) return;
    setContinuingSession(true);
    try {
      await mergeGuestCartIntoAccount();
    } finally {
      const fallback = defaultHomeForRole(activeUser.role);
      const destination = sanitizeNextPath(rawNext, fallback);
      window.location.assign(destination);
    }
  }

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      const user = await apiFetch<AuthUser>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      });
      await mergeGuestCartIntoAccount();
      const fallback = defaultHomeForRole(user.role);
      const destination = sanitizeNextPath(rawNext, fallback);
      window.location.assign(destination);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to sign in right now.");
    }
  }

  const registerHref = rawNext ? `/register?next=${encodeURIComponent(rawNext)}` : "/register";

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

      {ready && isAuthenticated && activeUser && (
        <div className="rounded-xl border border-[var(--green)]/40 bg-[var(--green)]/10 p-4 space-y-3">
          <p className="text-sm font-semibold text-[var(--charcoal)]">
            {t("auth.alreadySignedInTitle", { name: activeUser.name })} ({activeUser.email})
          </p>
          <Button
            type="button"
            disabled={continuingSession}
            onClick={() => void handleContinueExistingSession()}
            className="w-full"
          >
            {isCheckoutFlow
              ? `${t("auth.continueToCheckoutBtn")} →`
              : t("auth.continueToAccountBtn")}
          </Button>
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
          <label htmlFor="login-email" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("auth.emailLabel")}
          </label>
          <input
            id="login-email"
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
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("auth.passwordLabel")}
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-[var(--clay-strong)] hover:underline"
            >
              {t("auth.forgotLink")}
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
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
            ? t("auth.loginPending")
            : isCheckoutFlow
              ? `${t("cart.signInToCheckout")} →`
              : t("auth.loginSubmit")}
        </Button>

        <div className="space-y-2 border-t border-[var(--sand)] pt-3 text-center text-sm text-[var(--charcoal)]/80">
          <p>{t("auth.noAccount")}</p>
          <Link
            href={registerHref}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "w-full")}
          >
            {isCheckoutFlow ? t("cart.registerToCheckout") : t("auth.createAccountLink")}
          </Link>
        </div>
      </form>
    </div>
  );
}

export default function LoginPage() {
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
            {t("auth.loginTitle")}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--muted)]">{t("auth.loginSubtitle")}</p>
          <Suspense fallback={<p className="mt-6 text-sm">{t("common.loading")}</p>}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
