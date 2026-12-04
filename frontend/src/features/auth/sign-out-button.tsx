"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { notifyAuthUpdated, notifyCartUpdated } from "@/lib/guest-cart";
import { t } from "@/lib/i18n";

export function SignOutButton() {
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setPending(true);
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } finally {
      notifyAuthUpdated();
      notifyCartUpdated();
      window.location.assign("/login");
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      onClick={() => void handleSignOut()}
    >
      {pending ? t("nav.signingOut") : t("nav.signOut")}
    </Button>
  );
}
