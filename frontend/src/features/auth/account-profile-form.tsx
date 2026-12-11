"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { AuthUser } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

interface AccountProfileFormProps {
  initialName: string;
  initialPhone: string;
}

export function AccountProfileForm({ initialName, initialPhone }: AccountProfileFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (name.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch<AuthUser>("/api/v1/account/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() ? phone.trim() : "",
        }),
      });
      setSaved(true);
      showActionToast({
        dedupeKey: "profile-saved",
        title: "Profile updated",
        message: "Your account details were saved.",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to update profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mt-6 space-y-4 border-t border-[var(--sand)] pt-6"
    >
      <h2 className="text-base font-bold text-[var(--charcoal)]">Profile Details</h2>

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-xs font-medium text-[var(--green-strong)]">
          Profile updated.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="account-name-input"
            className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
          >
            {t("auth.nameLabel")}
          </label>
          <Input
            id="account-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div>
          <label
            htmlFor="account-phone-input"
            className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
          >
            {t("auth.phoneLabel")}
          </label>
          <Input
            id="account-phone-input"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+251911000000"
          />
        </div>
      </div>

      <Button type="submit" size="sm" variant="secondary" disabled={saving}>
        {saving ? t("admin.savingAction") : t("account.saveProfileBtn")}
      </Button>
    </form>
  );
}
