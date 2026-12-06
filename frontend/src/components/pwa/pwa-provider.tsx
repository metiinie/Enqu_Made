"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, Share, WifiOff, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_STORAGE_KEY = "enku_pwa_install_dismissed_until";
const DISMISS_DURATION_MS = 14 * 24 * 60 * 60 * 1000;

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const until = Number.parseInt(raw, 10);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

function recordDismissal(): void {
  try {
    window.localStorage.setItem(
      DISMISS_STORAGE_KEY,
      String(Date.now() + DISMISS_DURATION_MS)
    );
  } catch {
    // Ignore storage errors in private browsing modes
  }
}

export function PwaProvider() {
  const pathname = usePathname();
  const [isOnline, setIsOnline] = useState(true);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    setDismissed(isDismissedRecently());

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
          // Registration can fail in insecure contexts; keep app fully functional
        });
      } else {
        // In development (`next dev`), unhashed webpack chunks change between edits;
        // unregister any previously cached SW so stale /_next/static/chunks never shadow HMR.
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
          .catch(() => undefined);
        if ("caches" in window) {
          window.caches
            .keys()
            .then((keys) =>
              Promise.all(
                keys.filter((k) => k.startsWith("enku-made-")).map((k) => window.caches.delete(k))
              )
            )
            .catch(() => undefined);
        }
      }
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosHint(false);
      setDismissed(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    // Detect non-standalone iOS Safari so iPhone users also get a subtle install tip
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    if (!isStandalone && isIos && isSafari) {
      setShowIosHint(true);
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  }

  function handleDismiss() {
    recordDismissal();
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosHint(false);
  }

  // Keep admin, checkout & auth flows distraction-free
  const hideInstallBanner =
    dismissed ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register");

  const showPromptCard = !hideInstallBanner && (Boolean(deferredPrompt) || showIosHint);

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-[var(--gold)] bg-[var(--sand)] px-4 py-2 text-center text-xs font-semibold text-[var(--charcoal)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5 text-[var(--clay-strong)]" aria-hidden="true" />
            <span>{t("pwa.offlineStatusBanner")}</span>
          </span>
        </div>
      )}

      {showPromptCard && (
        <aside
          aria-label={t("pwa.installTitle")}
          className="fixed right-3 bottom-20 left-3 z-30 mx-auto max-w-md rounded-2xl border border-[var(--sand-dark)] bg-white/95 p-3.5 shadow-lg backdrop-blur-md md:right-5 md:bottom-5 md:left-auto"
        >
          <div className="flex items-start gap-3">
            <span className="surface-atelier flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)]">
              <Download className="h-4 w-4 text-[var(--clay-strong)]" aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-semibold text-[var(--charcoal)]">
                {t("pwa.installTitle")}
              </p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                {deferredPrompt ? (
                  t("pwa.installBody")
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Share className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{t("pwa.iosInstallHint")}</span>
                  </span>
                )}
              </p>

              {deferredPrompt && (
                <div className="mt-2.5 flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleInstallClick()}
                    className="rounded-full px-4"
                  >
                    {t("pwa.installCta")}
                  </Button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label={t("pwa.installDismissAria")}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--sand)] hover:text-[var(--charcoal)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}
    </>
  );
}
