"use client";

import { useState } from "react";
import { Building2, CheckCircle2, Lock, Smartphone } from "lucide-react";

import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api";
import type { SellerPayoutMethodDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface SellerPayoutMethodFormProps {
  initialMethod: SellerPayoutMethodDto;
}

const CHANNELS = [
  { value: "BANK_TRANSFER", label: "Bank Transfer", icon: Building2 },
  { value: "TELEBIRR", label: "Telebirr", icon: Smartphone },
  { value: "CBE_BIRR", label: "CBE Birr", icon: Smartphone },
] as const;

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
    <section aria-labelledby="seller-payout-method-heading" className="enku-seller-window">
      <div className="enku-seller-window__chrome">
        <div className="flex items-center gap-2.5">
          <span className="enku-seller-window__dots" aria-hidden="true">
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
          </span>
          <Lock className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
          <h2
            id="seller-payout-method-heading"
            className="text-base font-bold text-[var(--seller-ink)]"
          >
            {t("seller.payoutMethodHeading")}
          </h2>
        </div>

        {current.configured ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-info)]/22 px-3 py-0.5 text-xs font-bold text-[var(--seller-ink)]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {current.bankOrProvider} ({current.maskedAccountNumber})
          </span>
        ) : (
          <span className="rounded-full bg-[var(--seller-accent)] px-3 py-0.5 text-xs font-bold text-[var(--seller-ink)]">
            Not configured
          </span>
        )}
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-xs text-[var(--seller-muted-text)]">
          Stored encrypted at rest on the server for manual settlement transfers.
        </p>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--danger)]/10 p-3 text-xs font-medium text-[var(--danger)]"
          >
            {error}
          </p>
        )}
        {savedNotice && (
          <p
            role="status"
            className="rounded-xl bg-[var(--seller-info)]/18 p-3 text-xs font-semibold text-[var(--seller-ink)]"
          >
            {savedNotice}
          </p>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Interactive Settlement Channel Pills */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]">
              Settlement channel
            </p>
            <div className="grid grid-cols-3 gap-2">
              {CHANNELS.map((ch) => {
                const active = method === ch.value;
                const Icon = ch.icon;
                return (
                  <button
                    key={ch.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMethod(ch.value)}
                    className={cn(
                      "flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors",
                      active
                        ? "border-[var(--seller-accent)] bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                        : "border-[var(--seller-border)] bg-[var(--seller-bg)]/50 text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{ch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="payout-provider-input"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                Bank or provider name
              </label>
              <Input
                id="payout-provider-input"
                value={bankOrProvider}
                onChange={(e) => setBankOrProvider(e.target.value)}
                placeholder="e.g. Commercial Bank of Ethiopia / Telebirr"
                className="border-[var(--seller-border)] text-[var(--seller-ink)]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="payout-holder-input"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                Account holder name
              </label>
              <Input
                id="payout-holder-input"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Full legal or shop account name"
                className="border-[var(--seller-border)] text-[var(--seller-ink)]"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="payout-account-number"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              Account / wallet number
            </label>
            <Input
              id="payout-account-number"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder={current.maskedAccountNumber ?? "Enter full account number"}
              className="border-[var(--seller-border)] text-[var(--seller-ink)]"
              required
            />
          </div>

          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="bg-[var(--seller-ink)] text-white hover:opacity-90"
          >
            {saving ? t("admin.savingAction") : "Save payout details"}
          </Button>
        </form>
      </div>
    </section>
  );
}
