"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { recordPurchase } from "./purchase-actions";

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

// Records who paid, how much, and the receipt. The receipt goes straight
// from the phone to storage, then the server checks it and saves the rest.
export function PurchaseForm({
  requestId,
  estimate,
  payers,
  defaultPayerId,
}: {
  requestId: string;
  estimate: number;
  payers: { id: string; name: string }[];
  defaultPayerId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);

  async function submit(formData: FormData) {
    setError(null);
    const file = formData.get("receipt");
    if (!(file instanceof File) || file.size === 0) return setError("Add a photo or PDF of the receipt.");
    if (file.size > MAX_RECEIPT_BYTES) return setError("That file is too large (10 MB maximum).");

    setStep("Uploading receipt…");
    const safeName = file.name.replace(/[^\w.-]+/g, "_").slice(-80) || "receipt";
    const path = `${requestId}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await createBrowserSupabase()
      .storage.from("receipts")
      .upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (uploadError) {
      setStep(null);
      return setError(
        /mime|type/i.test(uploadError.message)
          ? "Upload a photo (JPEG, PNG, HEIC) or a PDF."
          : "Couldn't upload the receipt. Check your connection and try again.",
      );
    }

    setStep("Saving…");
    const result = await recordPurchase(requestId, {
      amount: String(formData.get("amount") ?? ""),
      payer_id: String(formData.get("payer_id") ?? ""),
      receipt_path: path,
    });
    setStep(null);
    if (result?.error) return setError(result.error);
    router.refresh();
  }

  return (
    <form
      action={(fd) => startTransition(() => submit(fd))}
      className="space-y-3 rounded-lg border border-neutral-200 p-3"
    >
      <p className="text-sm font-medium">After you&apos;ve paid, record the purchase</p>
      <label className="block">
        <span className="label">Amount paid (£, total)</span>
        <input
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          defaultValue={estimate.toFixed(2)}
          className="input mt-1"
        />
        <span className="hint">The estimate was £{estimate.toFixed(2)}. Enter what you actually paid.</span>
      </label>
      <label className="block">
        <span className="label">Paid by</span>
        <select name="payer_id" defaultValue={defaultPayerId} className="input mt-1">
          {payers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Receipt or order confirmation</span>
        <input
          name="receipt"
          type="file"
          accept="image/*,application/pdf"
          required
          className="mt-1 block w-full text-sm"
        />
        <span className="hint">A photo, screenshot or PDF, up to 10 MB.</span>
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button disabled={pending} className="btn-primary">
        {pending ? (step ?? "Saving…") : "Save purchase"}
      </button>
    </form>
  );
}
