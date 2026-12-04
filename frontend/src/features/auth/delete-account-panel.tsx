"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";

export function DeleteAccountPanel() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return;
    setPending(true);
    setError(null);
    try {
      await apiFetch("/api/v1/account/delete", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete account.");
      setPending(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-[var(--sand-dark)] bg-white p-6">
      <h2 className="text-base font-bold text-[var(--charcoal)]">Privacy & Account Deletion</h2>
      <p className="mt-1 text-xs text-[var(--charcoal)]/75">
        Deleting your account immediately revokes sessions and anonymises your personal profile and
        saved addresses while retaining legally required order and payment records.
      </p>

      {!open ? (
        <Button
          type="button"
          variant="danger"
          size="sm"
          className="mt-4"
          onClick={() => setOpen(true)}
        >
          Delete & anonymise my account
        </Button>
      ) : (
        <form onSubmit={(e) => void handleDelete(e)} className="mt-4 max-w-md space-y-3">
          <div>
            <label
              htmlFor="delete-acct-password"
              className="block text-xs font-semibold text-[var(--charcoal)]"
            >
              Confirm your current password
            </label>
            <input
              id="delete-acct-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-[var(--sand-dark)] px-3 text-sm"
            />
          </div>
          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="danger" size="sm" disabled={pending}>
              {pending ? "Deleting..." : "Confirm permanent deletion"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
