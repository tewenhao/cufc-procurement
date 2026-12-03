"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import type { ActionState } from "@/lib/auth";

// A button that runs one server action and shows its result.
export function ActionButton({
  action,
  label,
  pendingLabel,
  variant = "secondary",
  confirm,
}: {
  action: () => Promise<ActionState>;
  label: string;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  confirm?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState>();
  const [confirming, setConfirming] = useState(false);
  const cls = variant === "primary" ? "btn-primary" : variant === "ghost" ? "btn-ghost" : "btn-secondary";

  const run = () =>
    startTransition(async () => {
      setResult(await action());
      setConfirming(false);
    });

  return (
    <div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{confirm}</span>
          <button type="button" disabled={pending} onClick={run} className="btn-primary px-3 py-1.5">
            {pending ? pendingLabel ?? "Working…" : "Yes"}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="btn-ghost px-3 py-1.5">
            No
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => (confirm ? setConfirming(true) : run())}
          className={cls}
        >
          {pending ? pendingLabel ?? "Working…" : label}
        </button>
      )}
      {result?.error && <p className="mt-1 text-sm text-red-700">{result.error}</p>}
    </div>
  );
}

// Decline or reject, with an optional reason.
export function NoteForm({
  action,
  label,
  placeholder,
  required = false,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  placeholder: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, undefined);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost">
        {label}
      </button>
    );
  }
  return (
    <form action={formAction} className="w-full space-y-2">
      <textarea name="note" rows={2} placeholder={placeholder} required={required} className="input" />
      <div className="flex gap-2">
        <button disabled={pending} className="btn-secondary">
          {pending ? "Saving…" : label}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost">
          Back
        </button>
      </div>
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}

// Refreshes the page every few seconds while research runs.
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
