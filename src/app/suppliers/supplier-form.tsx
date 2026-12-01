"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/auth";
import { REGIONS, type Supplier } from "@/lib/types";

type Props = {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  supplier?: Supplier;
  submitLabel: string;
  readOnly?: boolean;
};

export function SupplierForm({ action, supplier, submitLabel, readOnly }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);

  return (
    <form action={formAction} className="card space-y-4">
      <fieldset disabled={readOnly} className="space-y-4">
        <Field label="Name" name="name" defaultValue={supplier?.name} required />
        <Field
          label="Website"
          name="website"
          type="url"
          placeholder="https://"
          defaultValue={supplier?.website}
        />
        <Field
          label="Contact email"
          name="contact_email"
          type="email"
          defaultValue={supplier?.contact_email}
        />
        <label className="block">
          <span className="label">Region</span>
          <select name="region" defaultValue={supplier?.region ?? ""} className="input mt-1">
            <option value="">Not set</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <Field
          label="Good for"
          name="categories"
          hint="Comma-separated, e.g. blades, masks, body wires"
          defaultValue={supplier?.categories.join(", ")}
        />
        <Area label="Bulk terms" name="bulk_terms" defaultValue={supplier?.bulk_terms} />
        <Area label="Delivery notes" name="delivery_notes" defaultValue={supplier?.delivery_notes} />
        <Area label="Notes" name="notes" defaultValue={supplier?.notes} />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="is_favourite"
            defaultChecked={supplier?.is_favourite ?? false}
            className="size-4"
          />
          <span className="label">Club favourite (searched first)</span>
        </label>
      </fieldset>

      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}

      {!readOnly && (
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Saving…" : submitLabel}
        </button>
      )}
    </form>
  );
}

function Field({
  label,
  name,
  defaultValue,
  hint,
  ...rest
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  hint?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input name={name} defaultValue={defaultValue ?? ""} className="input mt-1" {...rest} />
      {hint && <span className="hint mt-1 block">{hint}</span>}
    </label>
  );
}

function Area({
  label,
  name,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <textarea name={name} defaultValue={defaultValue ?? ""} rows={2} className="input mt-1" />
    </label>
  );
}
