"use client";

import { t } from "@/lib/i18n";

import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--cream)] font-sans text-[var(--charcoal)] antialiased">
        <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-16">
          <div
            role="alert"
            className="w-full rounded-3xl border border-[var(--danger)]/30 bg-white p-8 text-center shadow-sm space-y-4"
          >
            <h1 className="font-display text-2xl font-semibold text-[var(--danger)] sm:text-3xl">
              {t("globalError.title")}
            </h1>
            <p className="text-sm text-[var(--muted)]">
              {error.message || t("globalError.body")}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={reset}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--forest)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                {t("globalError.retryBtn")}
              </button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)]/40 px-5 py-2.5 text-sm font-semibold text-[var(--charcoal)] transition-colors hover:bg-[var(--sand)]"
              >
                {t("globalError.homeCta")}
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
