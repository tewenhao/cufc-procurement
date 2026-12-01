"use client";

import { useActionState } from "react";
import { createRequest } from "../actions";

type SupplierOption = { id: string; name: string; is_favourite: boolean };

export function RequestForm({
  suppliers,
  isArmourer,
}: {
  suppliers: SupplierOption[];
  isArmourer: boolean;
}) {
  const [state, action, pending] = useActionState(createRequest, undefined);

  return (
    <form action={action} className="space-y-4">
      <div className="card space-y-4">
        <label className="block">
          <span className="label">What do you need?</span>
          <input name="item" required placeholder="e.g. Foil blades, size 5" className="input mt-1" />
        </label>
        <label className="block">
          <span className="label">Details</span>
          <textarea
            name="specs"
            rows={3}
            placeholder="Specs that matter: FIE or not, size, grip, colour, brand…"
            className="input mt-1"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Quantity</span>
            <input name="quantity" type="number" min={1} defaultValue={1} required className="input mt-1" />
          </label>
          <label className="block">
            <span className="label">Budget (£, total)</span>
            <input name="budget_gbp" type="number" min={0} step="0.01" inputMode="decimal" className="input mt-1" />
          </label>
        </div>
        <label className="block">
          <span className="label">Needed by</span>
          <input name="needed_by" type="date" className="input mt-1" />
        </label>
      </div>

      {suppliers.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium">
            Supplier preferences (optional)
          </summary>
          <p className="hint mt-2">
            Starred suppliers are always searched first. Tick any you want favoured or avoided
            for this request.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <SupplierChecks title="Prefer" name="preferred" suppliers={suppliers} />
            <SupplierChecks title="Avoid" name="blocked" suppliers={suppliers} />
          </div>
        </details>
      )}

      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full sm:w-auto">
        {pending
          ? "Saving…"
          : isArmourer
            ? "Start research"
            : "Send suggestion to the armourers"}
      </button>
    </form>
  );
}

function SupplierChecks({
  title,
  name,
  suppliers,
}: {
  title: string;
  name: string;
  suppliers: SupplierOption[];
}) {
  return (
    <fieldset>
      <legend className="label mb-1">{title}</legend>
      <div className="max-h-48 space-y-1 overflow-y-auto">
        {suppliers.map((s) => (
          <label key={s.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={name} value={s.id} className="size-4" />
            {s.name}
            {s.is_favourite && <span className="text-amber-500" aria-label="starred">★</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
