"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import { t } from "@/lib/i18n";

const enquirySchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(160),
  email: z.string().trim().email("Enter a valid email address."),
  message: z.string().trim().min(10, "Please write at least 10 characters.").max(2000),
});

type EnquiryFormValues = z.infer<typeof enquirySchema>;

export function ArtisanEnquiryForm({
  artisanSlug,
  defaultName = "",
  defaultEmail = "",
}: {
  artisanSlug: string;
  defaultName?: string;
  defaultEmail?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EnquiryFormValues>({
    resolver: zodResolver(enquirySchema),
    defaultValues: {
      name: defaultName,
      email: defaultEmail,
      message: "",
    },
  });

  async function onSubmit(values: EnquiryFormValues) {
    setError(null);
    setSent(false);
    try {
      await apiFetch(`/api/v1/artisans/${encodeURIComponent(artisanSlug)}/enquiries`, {
        method: "POST",
        body: JSON.stringify(values),
      });
      setSent(true);
      showActionToast({
        dedupeKey: "enquiry-sent",
        title: "Enquiry sent",
        message: "Your message was delivered to the artisan studio.",
      });
      reset({ name: values.name, email: values.email, message: "" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to send message right now.");
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="space-y-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-6"
    >
      <div>
        <h2 className="text-xl font-bold text-[var(--charcoal)]">{t("artisan.enquiryHeading")}</h2>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("artisan.enquirySubtitle")}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {sent && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-[var(--green-strong)]/30 bg-[var(--green)]/10 p-3 text-sm font-medium text-[var(--green-strong)]"
        >
          {t("artisan.enquirySent")}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="enq-name" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("auth.nameLabel")}
          </label>
          <input
            id="enq-name"
            type="text"
            aria-invalid={Boolean(errors.name)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
            {...register("name")}
          />
          {errors.name && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.name.message}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="enq-email" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("auth.emailLabel")}
          </label>
          <input
            id="enq-email"
            type="email"
            aria-invalid={Boolean(errors.email)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
            {...register("email")}
          />
          {errors.email && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.email.message}
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="enq-message" className="block text-sm font-medium text-[var(--charcoal)]">
          {t("artisan.enquiryMessageLabel")}
        </label>
        <textarea
          id="enq-message"
          rows={3}
          aria-invalid={Boolean(errors.message)}
          className="mt-1 w-full rounded-md border border-[var(--charcoal)]/25 bg-white p-3 text-sm"
          {...register("message")}
        />
        {errors.message && (
          <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
            {errors.message.message}
          </p>
        )}
      </div>

      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? t("artisan.enquirySending") : t("artisan.enquirySendBtn")}
      </Button>
    </form>
  );
}
