"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2, Lock, Plus, Smartphone, Star, Trash2, X } from "lucide-react";

import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { SellerPayoutAccountDto, SellerPayoutMethodDto } from "@/lib/auth-types";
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

function resolveInitialAccounts(initial: SellerPayoutMethodDto): SellerPayoutAccountDto[] {
  if (initial.accounts && initial.accounts.length > 0) {
    return initial.accounts;
  }
  if (initial.configured && initial.bankOrProvider && initial.maskedAccountNumber) {
    return [
      {
        id: "primary",
        label: null,
        method: initial.method ?? "BANK_TRANSFER",
        bankOrProvider: initial.bankOrProvider,
        accountName: initial.accountName ?? "",
        maskedAccountNumber: initial.maskedAccountNumber,
        isDefault: true,
      },
    ];
  }
  return [];
}

function channelIcon(method: string) {
  return method.toUpperCase().includes("BANK") ? Building2 : Smartphone;
}

export function SellerPayoutMethodForm({ initialMethod }: SellerPayoutMethodFormProps) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<SellerPayoutAccountDto[]>(() =>
    resolveInitialAccounts(initialMethod)
  );
  const [showAddForm, setShowAddForm] = useState(() => accounts.length === 0);

  const [label, setLabel] = useState("");
  const [method, setMethod] = useState<string>("BANK_TRANSFER");
  const [bankOrProvider, setBankOrProvider] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [makeDefault, setMakeDefault] = useState(() => accounts.length === 0);

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  function resetDraftForm(hasAccounts: boolean) {
    setLabel("");
    setMethod("BANK_TRANSFER");
    setBankOrProvider("");
    setAccountName("");
    setAccountNumber("");
    setMakeDefault(!hasAccounts);
  }

  async function handleAddAccount(e: React.FormEvent) {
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
      const created = await apiFetch<SellerPayoutAccountDto>("/api/v1/seller/payout-accounts", {
        method: "POST",
        body: JSON.stringify({
          label: label.trim() || null,
          method,
          bankOrProvider: bankOrProvider.trim(),
          accountName: accountName.trim(),
          accountNumber: accountNumber.trim(),
          isDefault: makeDefault || accounts.length === 0,
        }),
      });
      setAccounts((prev) => {
        const base = created.isDefault ? prev.map((a) => ({ ...a, isDefault: false })) : prev;
        return [...base, created];
      });
      resetDraftForm(true);
      setShowAddForm(false);
      setSavedNotice("New encrypted payout account added.");
      showActionToast({
        dedupeKey: "seller-payout-saved",
        title: "Payout account added",
        message: "Encrypted settlement account saved.",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to add payout account.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefault(accountId: string) {
    setBusyId(accountId);
    setError(null);
    setSavedNotice(null);
    try {
      const updated = await apiFetch<SellerPayoutAccountDto[]>(
        `/api/v1/seller/payout-accounts/${accountId}/default`,
        { method: "POST" }
      );
      setAccounts(updated);
      setSavedNotice("Default payout account updated.");
      showActionToast({
        dedupeKey: "seller-payout-saved",
        title: "Default payout updated",
        message: "Future payouts will route to this settlement account.",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to set default account.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(accountId: string) {
    setBusyId(accountId);
    setError(null);
    setSavedNotice(null);
    try {
      const updated = await apiFetch<SellerPayoutAccountDto[]>(
        `/api/v1/seller/payout-accounts/${accountId}`,
        { method: "DELETE" }
      );
      setAccounts(updated);
      if (updated.length === 0) {
        setShowAddForm(true);
        setMakeDefault(true);
      }
      setSavedNotice("Payout account removed.");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to remove payout account.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="seller-payout-method-heading" className="enku-seller-window">
      <div className="enku-seller-window__chrome">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
          <h2
            id="seller-payout-method-heading"
            className="text-base font-bold text-[var(--seller-ink)]"
          >
            {t("seller.payoutMethodHeading")}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowAddForm((prev) => !prev);
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--seller-ink)] px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
        >
          {showAddForm && accounts.length > 0 ? (
            <>
              <X className="h-3.5 w-3.5 text-[var(--seller-accent)]" aria-hidden="true" />
              <span>Close</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5 text-[var(--seller-accent)]" aria-hidden="true" />
              <span>Add account</span>
            </>
          )}
        </button>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-xs text-[var(--seller-muted-text)]">
          Add one or more bank or mobile-money accounts. Stored encrypted at rest on the server for
          manual settlement transfers.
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

        {/* Saved Payout Accounts List */}
        {accounts.length > 0 && (
          <ul className="space-y-2.5" aria-label="Saved payout accounts">
            {accounts.map((acct) => {
              const Icon = channelIcon(acct.method);
              const busy = busyId === acct.id;
              return (
                <li
                  key={acct.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 transition-colors",
                    acct.isDefault
                      ? "border-[var(--seller-ink)] bg-[var(--seller-bg)]/55"
                      : "border-[var(--seller-border)] bg-[var(--seller-surface)]"
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                        acct.isDefault
                          ? "bg-[var(--seller-ink)] text-[var(--seller-accent)]"
                          : "bg-[var(--seller-bg)] text-[var(--seller-muted)]"
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-[var(--seller-ink)]">
                          {acct.label || acct.bankOrProvider}
                        </p>
                        {acct.isDefault && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--seller-ink)]">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Default
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--seller-muted-text)]">
                        {acct.bankOrProvider} · {acct.accountName}
                      </p>
                      <p className="font-mono text-xs font-semibold text-[var(--seller-ink)]">
                        {acct.maskedAccountNumber}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!acct.isDefault && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSetDefault(acct.id)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3 text-xs font-semibold text-[var(--seller-ink)] hover:bg-[var(--seller-bg)] disabled:opacity-50"
                      >
                        <Star className="h-3 w-3 text-[var(--seller-muted)]" aria-hidden="true" />
                        <span>Set default</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove ${acct.label || acct.bankOrProvider}`}
                      onClick={() => void handleDelete(acct.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--seller-border)] text-[var(--danger)] hover:bg-[var(--danger)]/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Inline Add Payout Account Form */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleAddAccount(e)}
            className="space-y-4 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--seller-ink)]">Add a payout account</h3>
              {accounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs font-semibold text-[var(--seller-muted-text)] hover:text-[var(--seller-ink)]"
                >
                  Cancel
                </button>
              )}
            </div>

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
                          : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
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
                  htmlFor="payout-label-input"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
                >
                  Account nickname (optional)
                </label>
                <Input
                  id="payout-label-input"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Main Studio CBE"
                  className="border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)]"
                />
              </div>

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
                  className="border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)]"
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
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
                  className="border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)]"
                  required
                />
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
                  placeholder="Enter full account or phone number"
                  className="border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)]"
                  required
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--seller-ink)]">
              <input
                type="checkbox"
                checked={makeDefault || accounts.length === 0}
                disabled={accounts.length === 0}
                onChange={(e) => setMakeDefault(e.target.checked)}
                className="h-4 w-4 accent-[var(--seller-ink)]"
              />
              <span>{t("seller.setDefaultPayout")}</span>
            </label>

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                className="bg-[var(--seller-ink)] text-white hover:opacity-90"
              >
                {saving ? t("admin.savingAction") : t("seller.savePayoutAccount")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
