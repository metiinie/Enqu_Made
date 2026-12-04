"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api";
import type { SellerPayoutMethodDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

interface SellerPayoutMethodFormProps {
  initialMethod: SellerPayoutMethodDto;
}

export function SellerPayoutMethodForm({ initialMethod }: SellerPayoutMethodFormProps) {
  const [current, setCurrent] = useState<SellerPayoutMethodDto>(initialMethod);
  const [method, setMethod] = useState(initialMethod.method ?? "BANK_TRANSFER");
  const [bankOrProvider, setBankOrProvider] = useState(initialMethod.bankOrProvider ?? "");
  const [accountName, setAccountName] = useState(initialMethod.accountName ?? "");
  const [accountNumber, setAccountNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    if (bankOrProvider.trim().length < 2 || accountName.trim().length < 2) {
      setError("Enter both your bank/mobile money provider and account holder name.");
      return;
    }
    if (accountNumber.trim().length < 4) {
      setError("Enter a valid account or wallet number (at least 4 digits).");
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetch<SellerPayoutMethodDto>("/api/v1/seller/payout-method", {
        method: "PUT",
        body: JSON.stringify({
          method,
          bankOrProvider: bankOrProvider.trim(),
          accountName: accountName.trim(),
          accountNumber: accountNumber.trim(),
        }),
      });
      setCurrent(updated);
      setAccountNumber("");
      setSavedNotice("Encrypted payout details saved.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to save payout details.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="seller-payout-method-heading"
      className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            id="seller-payout-method-heading"
            className="text-lg font-bold text-[var(--charcoal)]"
          >
            {t("seller.payoutMethodHeading")}
          </h2>
          <p className="text-xs text-[var(--charcoal)]/70">
            Stored encrypted at rest on the server for manual settlement transfers.
          </p>
        </div>
        {current.configured && (
          <span className="rounded-full bg-[var(--green)]/15 px-3 py-1 text-xs font-semibold text-[var(--green-strong)]">
            Active: {current.bankOrProvider} ({current.maskedAccountNumber})
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      )}
      {savedNotice && (
        <p role="status" className="text-xs font-medium text-[var(--green-strong)]">
          {savedNotice}
        </p>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="payout-method-select"
            className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
          >
            Settlement channel
          </label>
          <select
            id="payout-method-select"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          >
            <option value="BANK_TRANSFER">Ethiopian Bank Transfer</option>
            <option value="TELEBIRR">Telebirr Wallet</option>
            <option value="CBE_BIRR">CBE Birr</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="payout-provider-input"
            className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
          >
            Bank or provider name
          </label>
          <Input
            id="payout-provider-input"
            value={bankOrProvider}
            onChange={(e) => setBankOrProvider(e.target.value)}
            placeholder="e.g. Commercial Bank of Ethiopia / Telebirr"
            required
          />
        </div>

        <div>
          <label
            htmlFor="payout-holder-input"
            className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
          >
            Account holder name
          </label>
          <Input
            id="payout-holder-input"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Full legal or shop account name"
            required
          />
        </div>

        <div>
          <label
            htmlFor="payout-account-number"
            className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
          >
            Account / wallet number
          </label>
          <Input
            id="payout-account-number"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder={current.maskedAccountNumber ?? "Enter full account number"}
            required
          />
        </div>

        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? t("admin.savingAction") : "Save payout details"}
          </Button>
        </div>
      </form>
    </section>
  );
}
